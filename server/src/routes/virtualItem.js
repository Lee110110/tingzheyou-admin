const router = require('express').Router();
const { query, queryOne } = require('../config/db');
const { wrap, ok, parsePage, like, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');
const syncService = require('../services/virtualItemSync');
const { VIRTUAL_ITEM_CHANNELS } = require('../utils/constants');

router.use(authRequired, permRequired('virtual_item'));

// 虚拟商品渠道（多支付平台预留）：
//   ACTIVE   = 已接入同步流程（当前仅 WECHAT_VIRTUAL）
//   RESERVED = 预留渠道（结构/页面已就绪，未接入同步，列表可查看、配置与同步接口拒绝）
const DEFAULT_CHANNEL = 'WECHAT_VIRTUAL';

function channelMeta(channel) {
  return VIRTUAL_ITEM_CHANNELS.find(c => c.pay_channel === channel) || null;
}

function normalizeChannel(raw) {
  const ch = raw || DEFAULT_CHANNEL;
  if (!channelMeta(ch)) throw new HttpError('不支持的虚拟商品渠道');
  return ch;
}

function assertActiveChannel(channel) {
  const meta = channelMeta(channel);
  if (!meta || meta.status !== 'ACTIVE') {
    throw new HttpError(`${meta ? meta.label : channel}为预留渠道，尚未接入同步服务`);
  }
}

async function findSku(skuId) {
  return queryOne(
    `SELECT s.id, s.name, s.product_id, p.name AS product_name
     FROM product_sku s JOIN product p ON p.id = s.product_id
     WHERE s.id = ? AND s.is_deleted = 0 AND p.is_deleted = 0`,
    [skuId]
  );
}

// 列表：以 SKU 为行，左连接指定渠道（默认微信虚拟支付）的虚拟商品映射
router.get('/list', wrap(async (req, res) => {
  const channel = normalizeChannel(req.query.channel);
  const { page, pageSize, offset } = parsePage(req.query);
  const where = ['s.is_deleted = 0', 'p.is_deleted = 0'];
  const params = [];
  if (req.query.keyword) {
    where.push('(p.name LIKE ? OR s.name LIKE ? OR v.platform_product_id LIKE ?)');
    params.push(like(req.query.keyword), like(req.query.keyword), like(req.query.keyword));
  }
  if (req.query.syncStatus === 'NONE') {
    where.push('v.id IS NULL');
  } else if (req.query.syncStatus) {
    where.push('v.sync_status = ?');
    params.push(req.query.syncStatus);
  }
  const from = `
    FROM product_sku s
    JOIN product p ON p.id = s.product_id
    LEFT JOIN scenic_area sa ON sa.id = p.scenic_area_id
    LEFT JOIN sku_pay_item v ON v.sku_id = s.id AND v.pay_channel = ?
    WHERE ${where.join(' AND ')}`;
  const total = (await queryOne(`SELECT COUNT(*) AS c ${from}`, [channel, ...params])).c;
  const list = await query(
    `SELECT s.id AS sku_id, s.name AS sku_name, s.card_type, s.use_count, s.duration_months,
            p.id AS product_id, p.name AS product_name, p.scenic_area_id, sa.name AS scenic_area_name,
            v.id AS item_id, v.pay_channel, v.platform_product_id, v.price, v.currency, v.enabled,
            v.sync_status, v.pending_product_id, v.pending_price, v.sync_error, v.sync_started_at,
            v.updated_by, v.updated_at
     ${from} ORDER BY p.id DESC, s.id ASC LIMIT ? OFFSET ?`,
    [channel, ...params, pageSize, offset]
  );
  ok(res, { list, total, page, pageSize });
}));

// 调价切换历史（旧道具ID映射；可按渠道过滤）
router.get('/:skuId/history', wrap(async (req, res) => {
  const skuId = toInt(req.params.skuId);
  const where = ['sku_id = ?'];
  const params = [skuId];
  if (req.query.channel) {
    where.push('pay_channel = ?');
    params.push(normalizeChannel(req.query.channel));
  }
  const list = await query(
    `SELECT * FROM sku_pay_item_history WHERE ${where.join(' AND ')} ORDER BY id DESC`,
    params
  );
  ok(res, list);
}));

// 保存虚拟商品配置（上下架）；售价由定价方案（小程序 + 全部用户口径）自动带入/更新
router.put('/:skuId', wrap(async (req, res) => {
  const skuId = toInt(req.params.skuId);
  const sku = await findSku(skuId);
  if (!sku) throw new HttpError('SKU 不存在或已删除', 404);

  const body = req.body || {};
  const username = req.adminUser.username;
  const channel = normalizeChannel(body.payChannel);
  assertActiveChannel(channel);
  const before = await queryOne(
    'SELECT * FROM sku_pay_item WHERE sku_id = ? AND pay_channel = ?',
    [skuId, channel]
  );
  const enabled = body.enabled === undefined ? (before ? before.enabled : 1) : (body.enabled ? 1 : 0);

  if (!before) {
    // 未生成配置行的历史 SKU：补建配置行（待定价，待定价方案生效后自动带入售价并同步）
    await query(
      `INSERT INTO sku_pay_item (sku_id, pay_channel, platform_product_id, price, currency, enabled, sync_status, updated_by)
       VALUES (?,?,NULL,0,'CNY',?,'UNSET',?)`,
      [skuId, channel, enabled, username]
    );
  } else if (enabled !== before.enabled) {
    await query('UPDATE sku_pay_item SET enabled=?, updated_by=? WHERE id=?', [enabled, username, before.id]);
  }
  // 售价由定价方案自动带入/更新：若当前已有命中价则同步补齐（价格一致时无变化）
  const changed = await syncService.syncPricesFromPricing([skuId], username);
  const after = await queryOne('SELECT * FROM sku_pay_item WHERE sku_id = ? AND pay_channel = ?', [skuId, channel]);
  await opLog.record({
    req, module: 'virtual_item',
    action: changed ? '保存虚拟商品（按定价方案同步）' : '修改虚拟商品上下架',
    target: `${sku.product_name} / ${sku.name} / ${channel}`,
    before, after,
  });
  ok(res, after);
}));

// 重新同步（同步失败时重试，或对已生效记录强制重新发起同步）
router.post('/:skuId/resync', wrap(async (req, res) => {
  const skuId = toInt(req.params.skuId);
  const sku = await findSku(skuId);
  if (!sku) throw new HttpError('SKU 不存在或已删除', 404);
  const channel = normalizeChannel((req.body && req.body.payChannel) || req.query.channel);
  assertActiveChannel(channel);
  const before = await queryOne(
    'SELECT * FROM sku_pay_item WHERE sku_id = ? AND pay_channel = ?',
    [skuId, channel]
  );
  if (!before) throw new HttpError('该 SKU 尚未配置虚拟商品', 404);
  if (before.sync_status === 'PENDING') throw new HttpError('正在同步中，请稍候');
  const targetPrice = before.pending_price != null ? before.pending_price : before.price;
  if (!targetPrice) throw new HttpError('尚未定价：请先在定价管理配置并启用生效方案');
  await query(
    `UPDATE sku_pay_item SET sync_status='PENDING', sync_error=NULL, sync_started_at=NOW(),
       pending_price=?, pending_product_id=COALESCE(pending_product_id, ?), updated_by=? WHERE id=?`,
    [targetPrice, syncService.genItemId(channel), req.adminUser.username, before.id]
  );
  const after = await queryOne('SELECT * FROM sku_pay_item WHERE id = ?', [before.id]);
  await opLog.record({
    req, module: 'virtual_item', action: '重新同步虚拟商品',
    target: `${sku.product_name} / ${sku.name} / ${channel}`, before, after,
  });
  ok(res, after);
}));

module.exports = router;