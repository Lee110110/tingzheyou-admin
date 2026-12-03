const router = require('express').Router();
const { query, queryOne } = require('../config/db');
const { wrap, ok, parsePage, like, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');

router.use(authRequired, permRequired('recommend'));

const LIST_SQL = `
  SELECT r.*, s.name AS spot_name, s.image AS spot_image, s.description AS spot_description,
         a.id AS area_id, a.name AS area_name, a.status AS area_status
  FROM recommendation r
  JOIN scenic_spot s ON s.id = r.spot_id
  JOIN scenic_area a ON a.id = s.scenic_area_id`;

router.get('/list', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const where = ['r.is_deleted = 0'];
  const params = [];
  if (req.query.keyword) { where.push('r.title LIKE ?'); params.push(like(req.query.keyword)); }
  // 模拟查看城市（混合式口径与 C 端一致）：显示 城市专属 + 全国通用
  if (req.query.cityCode) {
    where.push('(r.region_codes IS NULL OR JSON_LENGTH(r.region_codes) = 0 OR JSON_CONTAINS(r.region_codes, ?))');
    params.push(JSON.stringify(String(req.query.cityCode)));
  }
  if (req.query.scope === 'NATIONAL') {
    where.push('(r.region_codes IS NULL OR JSON_LENGTH(r.region_codes) = 0)');
  } else if (req.query.scope === 'TARGETED') {
    where.push('(r.region_codes IS NOT NULL AND JSON_LENGTH(r.region_codes) > 0)');
  }
  const whereSql = where.join(' AND ');
  const total = (await queryOne(`SELECT COUNT(*) AS c FROM recommendation r WHERE ${whereSql}`, params)).c;
  const list = await query(
    `${LIST_SQL} WHERE ${whereSql} ORDER BY r.weight DESC, r.id DESC LIMIT ? OFFSET ?`,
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

router.post('/', wrap(async (req, res) => {
  const body = req.body || {};
  const spotId = toInt(body.spotId);
  if (!spotId) throw new HttpError('请选择景点');
  const spot = (await query(
    `SELECT s.*, a.name AS area_name FROM scenic_spot s JOIN scenic_area a ON a.id = s.scenic_area_id
     WHERE s.id = ? AND s.is_deleted = 0 AND a.is_deleted = 0`,
    [spotId]
  ))[0];
  if (!spot) throw new HttpError('景点不存在或已删除');
  // 标题/摘要/封面为空时，从景点信息回填（此后手动修改不被景点更新覆盖）
  const title = String(body.title || '').trim() || spot.name;
  const summary = String(body.summary || '').trim() || (spot.description || '');
  const cover = String(body.cover || '').trim() || spot.image || '';
  const weight = toInt(body.weight, 0);
  const regionCodes = await pickRegionCodes(body.regionCodes);
  const result = await query(
    'INSERT INTO recommendation (spot_id, title, summary, cover, weight, region_codes) VALUES (?,?,?,?,?,?)',
    [spotId, title, summary, cover, weight, JSON.stringify(regionCodes)]
  );
  const created = await queryOne('SELECT * FROM recommendation WHERE id = ?', [result.insertId]);
  await opLog.record({ req, module: 'recommend', action: '新增推荐位', target: title, after: created });
  ok(res, created);
}));

router.put('/:id', wrap(async (req, res) => {
  const before = await queryOne('SELECT * FROM recommendation WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!before) throw new HttpError('推荐位不存在', 404);
  const body = req.body || {};
  const title = String(body.title || '').trim();
  const summary = String(body.summary || '').trim();
  const cover = String(body.cover || '').trim();
  const weight = toInt(body.weight, before.weight);
  if (!title) throw new HttpError('请输入标题');
  // 适用城市：字段缺失（如权重快捷保存）保持原值；传数组则校验后覆盖
  let regionCodesVal = before.region_codes ? JSON.stringify(before.region_codes) : JSON.stringify([]);
  if (body.regionCodes !== undefined && body.regionCodes !== null) {
    regionCodesVal = JSON.stringify(await pickRegionCodes(body.regionCodes));
  }
  await query(
    'UPDATE recommendation SET title = ?, summary = ?, cover = ?, weight = ?, region_codes = ? WHERE id = ?',
    [title, summary, cover, weight, regionCodesVal, req.params.id]
  );
  const after = await queryOne('SELECT * FROM recommendation WHERE id = ?', [req.params.id]);
  await opLog.record({ req, module: 'recommend', action: '编辑推荐位', target: title, before, after });
  ok(res, after);
}));

router.delete('/:id', wrap(async (req, res) => {
  const rec = await queryOne('SELECT * FROM recommendation WHERE id = ? AND is_deleted = 0', [req.params.id]);
  if (!rec) throw new HttpError('推荐位不存在', 404);
  await query('UPDATE recommendation SET is_deleted = 1 WHERE id = ?', [req.params.id]);
  await opLog.record({ req, module: 'recommend', action: '删除推荐位', target: rec.title, before: rec, after: { isDeleted: 1 } });
  ok(res);
}));

module.exports = router;
