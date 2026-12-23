const router = require('express').Router();
const { query, queryOne, withTransaction } = require('../config/db');
const { wrap, ok, parsePage, like, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');
const { VIRTUAL_ITEM_CHANNELS } = require('../utils/constants');

router.use(authRequired, permRequired('product'));

// 商品仅承载基础对外展示信息；卡类型/有效期/库存/权益范围/归属渠道等履约配置在 SKU 维度

function pickProduct(body = {}) {
  return {
    name: String(body.name || '').trim(),
    subtitle: body.subtitle || '',
    detail_images: Array.isArray(body.detailImages) ? body.detailImages : [],
    purchase_notice: body.purchaseNotice || '',
    agreement: body.agreement || '',
    status: ['ON', 'OFF', 'HALTED'].includes(body.status) ? body.status : 'OFF',
  };
}

// 所属景区：空 = 通用卡；传入时校验景区存在且未删除
async function pickScenicAreaId(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const id = toInt(raw);
  const area = await queryOne('SELECT id FROM scenic_area WHERE id = ? AND is_deleted = 0', [id]);
  if (!area) throw new HttpError('所属景区不存在或已删除');
  return id;
}

// SKU 名称按规格生成（时长卡 0 = 永久，1 为历史规格）
function skuName(cardType, specValue) {
  if (cardType === 'DURATION') {
    return { 1: '月卡', 3: '季卡', 6: '半年卡', 12: '年卡', 0: '永久卡' }[specValue] || `${specValue}个月卡`;
  }
  return `${specValue}次卡`;
}

// 单个 SKU 的履约配置（含校验）。时长卡 0 = 永久；次卡按次数 + 时间窗。
function pickSku(s = {}) {
  const cardType = s.cardType === 'COUNT' ? 'COUNT' : 'DURATION';
  const rawSpec = cardType === 'DURATION' ? s.durationMonths : s.useCount;
  if (rawSpec === null || rawSpec === undefined || rawSpec === '') throw new HttpError('请选择 SKU 的有效期 / 次数');
  const specValue = toInt(rawSpec);
  const isPermanent = cardType === 'DURATION' && specValue === 0;
  if (!isPermanent && specValue <= 0) throw new HttpError('SKU 有效期 / 次数不合法');

  const effectiveMode = s.effectiveMode === 'SPECIFIED' ? 'SPECIFIED' : 'IMMEDIATE';
  if (effectiveMode === 'SPECIFIED' && !s.effectiveAt) throw new HttpError('请选择 SKU 指定生效时间');

  const scopeType = s.scopeType === 'SCENIC' ? 'SCENIC' : 'LEVEL';
  const scopeLevels = Array.isArray(s.scopeLevels) ? s.scopeLevels : [];
  const scopeScenicIds = Array.isArray(s.scopeScenicIds)
    ? Array.from(new Set(s.scopeScenicIds.map(Number).filter(Boolean))) : [];
  if (scopeType === 'LEVEL' && !scopeLevels.length) throw new HttpError('请勾选 SKU 可用景区级别');
  if (scopeType === 'SCENIC' && !scopeScenicIds.length) throw new HttpError('请选择 SKU 指定可用景区');

  // 价格统一在定价方案里配置；SKU 侧价格字段仅历史数据保留，默认 0
  const base = toInt(s.basePrice, 0);
  const original = toInt(s.originalPrice, 0);
  if (base < 0 || original < 0) throw new HttpError('SKU 价格必须为不小于 0 的整数（单位：分）');
  if (base > original) throw new HttpError('SKU 基础售价不能高于原价');

  return {
    id: s.id || null,
    card_type: cardType,
    specValue,
    name: skuName(cardType, specValue),
    description: String(s.description || ''), // 卡介绍（SKU 维度介绍文案，选填）
    valid_type: ['D30', 'D365', 'PERMANENT'].includes(s.validType) ? s.validType : 'D365',
    effective_mode: effectiveMode,
    effective_at: effectiveMode === 'SPECIFIED' ? String(s.effectiveAt).slice(0, 19).replace('T', ' ') : null,
    auto_invalid: s.autoInvalid === false || s.autoInvalid === 0 ? 0 : 1,
    regions: Array.isArray(s.regions) && s.regions.length ? s.regions : ['NATIONWIDE'],
    scope_type: scopeType,
    scope_levels: scopeLevels,
    scope_scenic_ids: scopeScenicIds,
    platforms: Array.isArray(s.platforms) && s.platforms.length ? s.platforms : ['MINI_PROGRAM'],
    discount: s.discount == null || s.discount === '' ? null : Math.max(1, Math.min(99, toInt(s.discount))),
    base_price: base,
    original_price: original,
    stock: s.stock == null || s.stock === '' ? null : Math.max(0, toInt(s.stock)),
  };
}

function validateSkus(skus) {
  if (!Array.isArray(skus) || !skus.length) throw new HttpError('请至少配置一个 SKU');
  const seen = new Set();
  for (const s of skus) {
    const sku = pickSku(s);
    // 同商品下允许差异化范围的同规格 SKU（如北京季卡 / 上海季卡），但完全相同配置不允许
    const scopeKey = sku.scope_type === 'SCENIC'
      ? `SCENIC:${[...sku.scope_scenic_ids].sort().join(',')}`
      : `LEVEL:${[...sku.scope_levels].sort().join(',')}`;
    const regionKey = sku.regions.includes('NATIONWIDE') ? 'NATIONWIDE' : [...sku.regions].sort().join(',');
    const key = [sku.card_type, sku.specValue, scopeKey, regionKey].join('|');
    if (seen.has(key)) throw new HttpError('SKU 配置重复：同卡类型、规格、使用范围的 SKU 只能配置一条');
    seen.add(key);
  }
}

async function skuReferenced(skuId) {
  const orderRef = await queryOne('SELECT id FROM orders WHERE sku_id = ? LIMIT 1', [skuId]);
  if (orderRef) return '订单';
  const planRef = await queryOne('SELECT id FROM price_plan_sku WHERE sku_id = ? LIMIT 1', [skuId]);
  if (planRef) return '定价方案';
  const batchRef = await queryOne('SELECT id FROM redeem_batch WHERE sku_id = ? LIMIT 1', [skuId]);
  if (batchRef) return '兑换码批次';
  return null;
}

async function saveSkus(conn, productId, skus) {
  const keepIds = skus.filter(s => s.id).map(s => Number(s.id));
  // 删除：未保留的旧 SKU，被引用则报错
  const oldSkus = await conn.query('SELECT * FROM product_sku WHERE product_id = ? AND is_deleted = 0', [productId]).then(r => r[0]);
  for (const old of oldSkus) {
    if (!keepIds.includes(old.id)) {
      const ref = await skuReferenced(old.id);
      if (ref) throw new HttpError(`SKU「${old.name}」已被${ref}引用，不能删除`);
      await conn.query('UPDATE product_sku SET is_deleted = 1 WHERE id = ?', [old.id]);
    }
  }
  for (const s of skus) {
    const sku = pickSku(s);
    const params = [sku.card_type, sku.name, sku.description,
      sku.card_type === 'DURATION' ? sku.specValue : null,
      sku.card_type === 'COUNT' ? sku.specValue : null,
      sku.valid_type, sku.effective_mode, sku.effective_at, sku.auto_invalid,
      JSON.stringify(sku.regions), sku.scope_type, JSON.stringify(sku.scope_levels), JSON.stringify(sku.scope_scenic_ids),
      JSON.stringify(sku.platforms), sku.discount, sku.base_price, sku.original_price, sku.stock];
    if (sku.id) {
      await conn.query(
        `UPDATE product_sku SET card_type=?, name=?, description=?, duration_months=?, use_count=?, valid_type=?,
           effective_mode=?, effective_at=?, auto_invalid=?, regions=?, scope_type=?, scope_levels=?,
           scope_scenic_ids=?, platforms=?, discount=?, base_price=?, original_price=?, stock=?
         WHERE id=? AND product_id=?`,
        [...params, sku.id, productId]
      );
    } else {
      const [result] = await conn.query(
        `INSERT INTO product_sku (product_id, card_type, name, description, duration_months, use_count, valid_type,
           effective_mode, effective_at, auto_invalid, regions, scope_type, scope_levels, scope_scenic_ids,
           platforms, discount, base_price, original_price, stock)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [productId, ...params]
      );
      // 新建 SKU 自动生成虚拟商品配置行：每个已接入（ACTIVE）渠道各一行（待定价）
      for (const ch of VIRTUAL_ITEM_CHANNELS.filter(c => c.status === 'ACTIVE')) {
        await conn.query(
          `INSERT IGNORE INTO sku_pay_item (sku_id, pay_channel, platform_product_id, price, currency, enabled, sync_status)
           VALUES (?, ?, NULL, 0, 'CNY', 1, 'UNSET')`,
          [result.insertId, ch.pay_channel]
        );
      }
    }
  }
}

router.get('/list', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const where = ['p.is_deleted = 0'];
  const params = [];
  if (req.query.keyword) { where.push('p.name LIKE ?'); params.push(like(req.query.keyword)); }
  if (req.query.status) { where.push('p.status = ?'); params.push(req.query.status); }
  if (req.query.scenicAreaId) { where.push('p.scenic_area_id = ?'); params.push(toInt(req.query.scenicAreaId)); }
  if (req.query.provinceCode) {
    where.push('p.scenic_area_id IN (SELECT id FROM scenic_area WHERE province_code = ? AND is_deleted = 0)');
    params.push(req.query.provinceCode);
  }
  if (req.query.cityCode) {
    where.push('p.scenic_area_id IN (SELECT id FROM scenic_area WHERE city_code = ? AND is_deleted = 0)');
    params.push(req.query.cityCode);
  }
  // 卡类型按 SKU 聚合判断（同一商品可同时含时长卡/次卡 SKU）
  if (req.query.cardType) {
    where.push('EXISTS(SELECT 1 FROM product_sku s WHERE s.product_id = p.id AND s.is_deleted = 0 AND s.card_type = ?)');
    params.push(req.query.cardType);
  }
  const whereSql = where.join(' AND ');
  const total = (await queryOne(`SELECT COUNT(*) AS c FROM product p WHERE ${whereSql}`, params)).c;
  const list = await query(
    `SELECT p.*, sa.name AS scenic_area_name,
       (SELECT COUNT(*) FROM product_sku s WHERE s.product_id = p.id AND s.is_deleted = 0) AS sku_count,
       (SELECT GROUP_CONCAT(DISTINCT s.card_type) FROM product_sku s WHERE s.product_id = p.id AND s.is_deleted = 0) AS card_types,
       (SELECT COUNT(*) FROM product_sku s WHERE s.product_id = p.id AND s.is_deleted = 0 AND s.stock IS NOT NULL) AS limited_sku_count,
       (SELECT COALESCE(SUM(s.stock), 0) FROM product_sku s WHERE s.product_id = p.id AND s.is_deleted = 0 AND s.stock IS NOT NULL) AS total_stock,
       (SELECT COUNT(*) FROM product_sku s WHERE s.product_id = p.id AND s.is_deleted = 0 AND s.stock IS NOT NULL AND s.stock > 0) AS in_stock_skus
     FROM product p
     LEFT JOIN scenic_area sa ON sa.id = p.scenic_area_id
     WHERE ${whereSql} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  ok(res, { list, total, page, pageSize });
}));

// 商品下拉（定价选择商品用）
router.get('/all', wrap(async (req, res) => {
  const list = await query(
    'SELECT id, name, status FROM product WHERE is_deleted = 0 AND name LIKE ? ORDER BY id DESC LIMIT 50',
    [like(req.query.keyword)]
  );
  ok(res, list);
}));

// 跨商品 SKU 检索（定价方案「按条件圈选」用）。必须注册在 /:id 之前，否则会被 /:id 吞掉
// keyword：商品 / SKU / 景区名称；level：5A/4A/OTHER（景区管理的景区级别）；cardType：DURATION/COUNT
router.get('/sku/search', wrap(async (req, res) => {
  const where = ['s.is_deleted = 0', 'p.is_deleted = 0'];
  const params = [];
  if (req.query.keyword) {
    where.push('(p.name LIKE ? OR s.name LIKE ? OR a.name LIKE ?)');
    const kw = like(req.query.keyword);
    params.push(kw, kw, kw);
  }
  if (req.query.level) { where.push('a.level = ?'); params.push(req.query.level); }
  if (req.query.cardType) { where.push('s.card_type = ?'); params.push(req.query.cardType); }
  const whereSql = where.join(' AND ');
  const total = (await queryOne(
    `SELECT COUNT(*) AS c
     FROM product_sku s
     JOIN product p ON p.id = s.product_id AND p.is_deleted = 0
     LEFT JOIN scenic_area a ON a.id = p.scenic_area_id
     WHERE ${whereSql}`,
    params
  )).c;
  // 单次圈选上限 500 行，超出由前端提示细化筛选条件
  const LIMIT = 500;
  const rows = await query(
    `SELECT s.id AS sku_id, s.name AS sku_name, s.card_type, s.platforms, s.base_price, s.original_price,
       p.id AS product_id, p.name AS product_name, a.level, a.name AS scenic_area_name
     FROM product_sku s
     JOIN product p ON p.id = s.product_id AND p.is_deleted = 0
     LEFT JOIN scenic_area a ON a.id = p.scenic_area_id
     WHERE ${whereSql}
     ORDER BY p.id DESC, s.id DESC
     LIMIT ${LIMIT}`,
    params
  );
  ok(res, {
    list: rows.map(r => ({
      skuId: r.sku_id, skuName: r.sku_name, cardType: r.card_type,
      platforms: r.platforms, basePrice: r.base_price, originalPrice: r.original_price,
      productId: r.product_id, productName: r.product_name,
      level: r.level, scenicAreaName: r.scenic_area_name,
    })),
    total,
    truncated: total > LIMIT,
  });
}));

router.get('/:id', wrap(async (req, res) => {
  const product = await queryOne(
    `SELECT p.*, (SELECT sa.name FROM scenic_area sa WHERE sa.id = p.scenic_area_id) AS scenic_area_name,
       (SELECT sa.level FROM scenic_area sa WHERE sa.id = p.scenic_area_id) AS scenic_level
     FROM product p WHERE p.id = ? AND p.is_deleted = 0`,
    [req.params.id]
  );
  if (!product) throw new HttpError('商品不存在', 404);
  const skus = await query('SELECT * FROM product_sku WHERE product_id = ? AND is_deleted = 0 ORDER BY id', [req.params.id]);
  ok(res, { ...product, skus });
}));

router.post('/', wrap(async (req, res) => {
  const data = pickProduct(req.body);
  if (!data.name) throw new HttpError('请输入商品名称');
  const scenicAreaId = await pickScenicAreaId(req.body.scenicAreaId);
  validateSkus(req.body.skus);
  const productId = await withTransaction(async conn => {
    const [result] = await conn.query(
      'INSERT INTO product (name, subtitle, scenic_area_id, detail_images, purchase_notice, agreement, status) VALUES (?,?,?,?,?,?,?)',
      [data.name, data.subtitle, scenicAreaId, JSON.stringify(data.detail_images), data.purchase_notice, data.agreement, data.status]
    );
    const id = result.insertId;
    await saveSkus(conn, id, req.body.skus);
    return id;
  });
  const created = await queryOne('SELECT * FROM product WHERE id = ?', [productId]);
  const skus = await query('SELECT * FROM product_sku WHERE product_id = ? AND is_deleted = 0 ORDER BY id', [productId]);
  await opLog.record({ req, module: 'product', action: '创建商品', target: created.name, after: { ...created, skus } });
  ok(res, created);
}));

// ---------- 批量创建：以现有商品为模板，为多个景区各生成一个专属商品 ----------
// body: { templateId, scenicAreaIds[], nameTemplate(含{景区名}占位符), skuIds?(勾选要复制的 SKU，不传=全部),
//        copy{subtitle,images,notice,agreement}, autoOn }
// 规则：模板 SKU 的 SCENIC 权益范围平移到目标景区、LEVEL 范围原样保留、价格置 0（价格在定价方案里配）；
//       幂等：目标景区已存在同名未删除商品则跳过；单个景区失败不影响其余（逐景区独立事务）
function jsonArr(v) {
  if (Array.isArray(v)) return v;
  try { return JSON.parse(v) || []; } catch (e) { return []; }
}

router.post('/batch', wrap(async (req, res) => {
  const body = req.body || {};
  const templateId = toInt(body.templateId);
  const nameTemplate = String(body.nameTemplate || '').trim();
  if (!templateId) throw new HttpError('请选择模板商品');
  if (!nameTemplate.includes('{景区名}')) throw new HttpError('名称模板必须包含 {景区名} 占位符');
  const areaIds = [...new Set((Array.isArray(body.scenicAreaIds) ? body.scenicAreaIds : []).map(toInt).filter(Boolean))];
  if (!areaIds.length) throw new HttpError('请选择目标景区');

  const template = await queryOne('SELECT * FROM product WHERE id = ? AND is_deleted = 0', [templateId]);
  if (!template) throw new HttpError('模板商品不存在或已删除', 404);
  const templateSkus = await query(
    'SELECT * FROM product_sku WHERE product_id = ? AND is_deleted = 0 ORDER BY id', [templateId]
  );
  if (!templateSkus.length) throw new HttpError('模板商品没有 SKU，无法作为模板');

  // SKU 选择：skuIds 不传 = 复制全部；传了则只复制勾选的（空数组 = 未勾选，报错）
  const skuIds = Array.isArray(body.skuIds)
    ? [...new Set(body.skuIds.map(toInt).filter(Boolean))] : null;
  const pickedSkus = skuIds === null
    ? templateSkus
    : templateSkus.filter(s => skuIds.includes(s.id));
  if (!pickedSkus.length) throw new HttpError('请勾选要复制的 SKU');

  const copy = body.copy || {};
  const status = body.autoOn ? 'ON' : 'OFF';

  // 目标景区校验（不存在的整体剔除到 failed）
  const areas = await query('SELECT id, name FROM scenic_area WHERE id IN (?) AND is_deleted = 0', [areaIds]);
  const areaById = new Map(areas.map(a => [a.id, a]));
  const created = [];
  const skipped = [];
  const failed = [];
  const validIds = [];
  for (const aid of areaIds) {
    if (!areaById.has(aid)) failed.push({ scenicAreaId: aid, scenicAreaName: `#${aid}`, reason: '景区不存在或已删除' });
    else validIds.push(aid);
  }

  // 模板 SKU（DB 行）→ 表单结构，复用 pickSku 校验 / saveSkus 落库
  const toSkuForm = (t, targetAreaId) => ({
    cardType: t.card_type,
    durationMonths: t.duration_months,
    useCount: t.use_count,
    validType: t.valid_type,
    effectiveMode: t.effective_mode,
    effectiveAt: t.effective_at,
    autoInvalid: t.auto_invalid === 1,
    regions: jsonArr(t.regions),
    scopeType: t.scope_type,
    scopeLevels: jsonArr(t.scope_levels),
    scopeScenicIds: t.scope_type === 'SCENIC' ? [targetAreaId] : jsonArr(t.scope_scenic_ids),
    platforms: jsonArr(t.platforms),
    discount: t.discount,
    basePrice: 0,
    originalPrice: 0,
    stock: t.stock,
    // 卡介绍：默认随 SKU 一并复制，取消勾选「复制内容-卡介绍」则置空
    description: copy.description !== false ? (t.description || '') : '',
  });

  for (const aid of validIds) {
    const area = areaById.get(aid);
    const name = nameTemplate.split('{景区名}').join(area.name);
    // 幂等：该景区已存在同名未删除商品则跳过
    const dup = await queryOne(
      'SELECT id FROM product WHERE scenic_area_id = ? AND name = ? AND is_deleted = 0', [aid, name]
    );
    if (dup) {
      skipped.push({ scenicAreaId: aid, scenicAreaName: area.name, name, reason: '该景区已存在同名商品' });
      continue;
    }
    try {
      const skus = pickedSkus.map(t => toSkuForm(t, aid));
      // 平移后可能同配置冲突（如模板多个 SCENIC SKU 收敛到同一景区后重复），失败只影响该景区
      validateSkus(skus);
      const newId = await withTransaction(async conn => {
        const [r] = await conn.query(
          'INSERT INTO product (name, subtitle, scenic_area_id, detail_images, purchase_notice, agreement, status) VALUES (?,?,?,?,?,?,?)',
          [name,
            copy.subtitle !== false ? (template.subtitle || '') : '',
            aid,
            copy.images !== false ? JSON.stringify(jsonArr(template.detail_images)) : '[]',
            copy.notice !== false ? (template.purchase_notice || '') : '',
            copy.agreement !== false ? (template.agreement || '') : '',
            status]
        );
        await saveSkus(conn, r.insertId, skus);
        return r.insertId;
      });
      created.push({ id: newId, name, scenicAreaName: area.name });
    } catch (e) {
      failed.push({ scenicAreaId: aid, scenicAreaName: area.name, name, reason: e.message });
    }
  }

  await opLog.record({
    req, module: 'product', action: '批量创建商品',
    target: `模板「${template.name}」→ 成功 ${created.length} / 跳过 ${skipped.length} / 失败 ${failed.length}`,
    after: { nameTemplate, skuCount: pickedSkus.length, status, created, skipped, failed },
  });
  ok(res, { created, skipped, failed });
}));

router.put('/:id', wrap(async (req, res) => {
  const before = await queryOne('SELECT * FROM product WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!before) throw new HttpError('商品不存在', 404);
  const data = pickProduct(req.body);
  if (!data.name) throw new HttpError('请输入商品名称');
  const scenicAreaId = await pickScenicAreaId(req.body.scenicAreaId);
  validateSkus(req.body.skus);
  await withTransaction(async conn => {
    await conn.query(
      'UPDATE product SET name=?, subtitle=?, scenic_area_id=?, detail_images=?, purchase_notice=?, agreement=?, status=? WHERE id=?',
      [data.name, data.subtitle, scenicAreaId, JSON.stringify(data.detail_images), data.purchase_notice, data.agreement, data.status, req.params.id]
    );
    await saveSkus(conn, Number(req.params.id), req.body.skus);
  });
  const after = await queryOne('SELECT * FROM product WHERE id = ?', [req.params.id]);
  const skus = await query('SELECT * FROM product_sku WHERE product_id = ? AND is_deleted = 0 ORDER BY id', [req.params.id]);
  await opLog.record({ req, module: 'product', action: '编辑商品', target: after.name, before, after: { ...after, skus } });
  ok(res, after);
}));

// 删除校验：有订单 / 定价方案 / 兑换码绑定时不能删，只能停售
router.delete('/:id', wrap(async (req, res) => {
  const product = await queryOne('SELECT * FROM product WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!product) throw new HttpError('商品不存在', 404);
  const orderRef = await queryOne(
    'SELECT o.id FROM orders o WHERE o.product_id = ? LIMIT 1', [req.params.id]
  );
  if (orderRef) throw new HttpError('该商品已有订单，不能删除，只能停售');
  const planRef = await queryOne(
    'SELECT ps.id FROM price_plan_sku ps JOIN product_sku s ON s.id = ps.sku_id WHERE s.product_id = ? LIMIT 1', [req.params.id]
  );
  if (planRef) throw new HttpError('该商品已被定价方案绑定，不能删除，只能停售');
  const batchRef = await queryOne(
    'SELECT b.id FROM redeem_batch b JOIN product_sku s ON s.id = b.sku_id WHERE s.product_id = ? LIMIT 1', [req.params.id]
  );
  if (batchRef) throw new HttpError('该商品已被兑换码批次绑定，不能删除，只能停售');
  await query('UPDATE product SET is_deleted = 1 WHERE id = ?', [req.params.id]);
  await query('UPDATE product_sku SET is_deleted = 1 WHERE product_id = ? AND is_deleted = 0', [req.params.id]);
  await opLog.record({ req, module: 'product', action: '删除商品', target: product.name, before: product, after: { isDeleted: 1 } });
  ok(res);
}));

router.put('/:id/status', wrap(async (req, res) => {
  const before = await queryOne('SELECT * FROM product WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!before) throw new HttpError('商品不存在', 404);
  const status = req.body && req.body.status;
  if (!['ON', 'OFF', 'HALTED'].includes(status)) throw new HttpError('状态不合法');
  await query('UPDATE product SET status = ? WHERE id = ?', [status, req.params.id]);
  await opLog.record({
    req, module: 'product', action: { ON: '商品上架', OFF: '商品下架', HALTED: '商品停售' }[status],
    target: before.name, before: { status: before.status }, after: { status },
  });
  ok(res, { status });
}));

module.exports = router;
