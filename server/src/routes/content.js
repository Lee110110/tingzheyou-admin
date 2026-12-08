const router = require('express').Router();
const { query, queryOne } = require('../config/db');
const { wrap, ok, parsePage, like, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');
const { CONTENT_TYPES, LINK_TYPES, USER_CHANNELS } = require('../utils/constants');

router.use(authRequired, permRequired('content'));

function pickSlot(body) {
  const b = body || {};
  const type = CONTENT_TYPES.includes(b.type) ? b.type : null;
  const linkType = LINK_TYPES.includes(b.linkType) ? b.linkType : 'H5';
  return {
    type,
    title: String(b.title || '').trim(),
    image: b.image || '',
    link_type: linkType,
    link_url: String(b.linkUrl || '').trim(),
    weight: toInt(b.weight, 0),
  };
}

// 列表：按 type / 关键词 / 适用城市（模拟查看） / 适用平台（模拟查看） / 范围筛选
router.get('/list', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const where = ['is_deleted = 0'];
  const params = [];
  if (req.query.type) { where.push('type = ?'); params.push(req.query.type); }
  if (req.query.keyword) { where.push('title LIKE ?'); params.push(like(req.query.keyword)); }
  // 模拟查看城市（混合式口径与 C 端一致）：显示 城市专属 + 全国通用
  if (req.query.cityCode) {
    where.push('(region_codes IS NULL OR JSON_LENGTH(region_codes) = 0 OR JSON_CONTAINS(region_codes, ?))');
    params.push(JSON.stringify(String(req.query.cityCode)));
  }
  // 模拟查看平台（混合式口径与 C 端一致）：显示 平台专属 + 全部平台
  if (req.query.platform) {
    where.push('(platforms IS NULL OR JSON_LENGTH(platforms) = 0 OR JSON_CONTAINS(platforms, ?))');
    params.push(JSON.stringify(String(req.query.platform)));
  }
  if (req.query.scope === 'NATIONAL') {
    where.push('(region_codes IS NULL OR JSON_LENGTH(region_codes) = 0)');
  } else if (req.query.scope === 'TARGETED') {
    where.push('(region_codes IS NOT NULL AND JSON_LENGTH(region_codes) > 0)');
  }
  const whereSql = where.join(' AND ');
  const total = (await queryOne(`SELECT COUNT(*) AS c FROM content_slot WHERE ${whereSql}`, params)).c;
  const list = await query(
    `SELECT * FROM content_slot WHERE ${whereSql} ORDER BY weight DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  ok(res, { list, total, page, pageSize });
}));

// 适用城市：行政区划 code 数组（勾省=省 code+全部下级市 code，C 端按用户城市 code 命中）；空=全国通用
async function pickRegionCodes(raw) {
  const codes = [...new Set((Array.isArray(raw) ? raw : []).map(String).filter(Boolean))];
  if (!codes.length) return [];
  const rows = await query('SELECT code FROM region WHERE code IN (?)', [codes]);
  const valid = new Set(rows.map(r => r.code));
  const invalid = codes.filter(c => !valid.has(c));
  if (invalid.length) throw new HttpError(`行政区划代码不合法：${invalid.join('、')}`);
  return codes;
}

// 适用平台：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5 数组；空=全部平台
function pickPlatforms(raw) {
  const platforms = [...new Set((Array.isArray(raw) ? raw : []).map(String).filter(Boolean))];
  const invalid = platforms.filter(p => !USER_CHANNELS.includes(p));
  if (invalid.length) throw new HttpError(`平台不合法：${invalid.join('、')}`);
  return platforms;
}

router.post('/', wrap(async (req, res) => {
  const data = pickSlot(req.body);
  if (!data.type) throw new HttpError('请选择内容位类型');
  if (!data.title) throw new HttpError('请输入标题');
  if (!data.image) throw new HttpError('请上传图片');
  if (!data.link_url) throw new HttpError('请输入对应链接');
  const regionCodes = await pickRegionCodes(req.body.regionCodes);
  const platforms = pickPlatforms(req.body.platforms);
  const result = await query(
    'INSERT INTO content_slot (type, title, image, link_type, link_url, weight, region_codes, platforms) VALUES (?,?,?,?,?,?,?,?)',
    [data.type, data.title, data.image, data.link_type, data.link_url, data.weight, JSON.stringify(regionCodes), JSON.stringify(platforms)]
  );
  const created = await queryOne('SELECT * FROM content_slot WHERE id = ?', [result.insertId]);
  await opLog.record({ req, module: 'content', action: `新增${data.type === 'AD' ? '广告' : '轮播图'}`, target: created.title, after: created });
  ok(res, created);
}));

router.put('/:id', wrap(async (req, res) => {
  const before = await queryOne('SELECT * FROM content_slot WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!before) throw new HttpError('内容位不存在', 404);
  const data = pickSlot(req.body);
  if (!data.title) throw new HttpError('请输入标题');
  if (!data.image) throw new HttpError('请上传图片');
  if (!data.link_url) throw new HttpError('请输入对应链接');
  // 适用城市 / 适用平台：字段缺失保持原值；传数组则校验后覆盖
  let regionCodesVal = before.region_codes ? JSON.stringify(before.region_codes) : JSON.stringify([]);
  if (req.body.regionCodes !== undefined && req.body.regionCodes !== null) {
    regionCodesVal = JSON.stringify(await pickRegionCodes(req.body.regionCodes));
  }
  let platformsVal = before.platforms ? JSON.stringify(before.platforms) : JSON.stringify([]);
  if (req.body.platforms !== undefined && req.body.platforms !== null) {
    platformsVal = JSON.stringify(pickPlatforms(req.body.platforms));
  }
  await query(
    'UPDATE content_slot SET type=?, title=?, image=?, link_type=?, link_url=?, weight=?, region_codes=?, platforms=? WHERE id=?',
    [data.type || before.type, data.title, data.image, data.link_type, data.link_url, data.weight, regionCodesVal, platformsVal, req.params.id]
  );
  const after = await queryOne('SELECT * FROM content_slot WHERE id = ?', [req.params.id]);
  await opLog.record({ req, module: 'content', action: `编辑${after.type === 'AD' ? '广告' : '轮播图'}`, target: after.title, before, after });
  ok(res, after);
}));

router.delete('/:id', wrap(async (req, res) => {
  const slot = await queryOne('SELECT * FROM content_slot WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!slot) throw new HttpError('内容位不存在', 404);
  await query('UPDATE content_slot SET is_deleted = 1 WHERE id = ?', [req.params.id]);
  await opLog.record({ req, module: 'content', action: `删除${slot.type === 'AD' ? '广告' : '轮播图'}`, target: slot.title, before: slot, after: { isDeleted: 1 } });
  ok(res);
}));

module.exports = router;
