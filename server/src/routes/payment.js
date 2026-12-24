const router = require('express').Router();
const { query, queryOne } = require('../config/db');
const { wrap, ok, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');

router.use(authRequired, permRequired('payment'));

// 支付设置：合法支付入口矩阵（终端 × 支付渠道 × 分流）的启停配置
router.get('/configs', wrap(async (req, res) => {
  const list = await query('SELECT * FROM pay_channel_config ORDER BY sort, id');
  ok(res, list);
}));

router.put('/configs/:id', wrap(async (req, res) => {
  const before = await queryOne('SELECT * FROM pay_channel_config WHERE id = ?', [toInt(req.params.id)]);
  if (!before) throw new HttpError('支付配置不存在', 404);
  if (before.phase !== 'ACTIVE') {
    throw new HttpError('该支付入口为预留入口，尚未接入，暂不可配置');
  }
  const body = req.body || {};
  const platformStatus = body.platformStatus === undefined ? before.platform_status : (body.platformStatus ? 1 : 0);
  const businessEnabled = body.businessEnabled === undefined ? before.business_enabled : (body.businessEnabled ? 1 : 0);
  // 平台未开通时不允许启用业务
  if (platformStatus === 0 && businessEnabled === 1) {
    throw new HttpError('平台尚未开通，不能启用该支付入口');
  }
  await query(
    'UPDATE pay_channel_config SET platform_status = ?, business_enabled = ?, updated_by = ? WHERE id = ?',
    [platformStatus, businessEnabled, req.adminUser.username, before.id]
  );
  const after = await queryOne('SELECT * FROM pay_channel_config WHERE id = ?', [before.id]);
  await opLog.record({
    req, module: 'payment', action: '修改支付设置',
    target: `${before.terminal}/${before.pay_channel}/${before.pay_route}`,
    before, after,
  });
  ok(res, after);
}));

module.exports = router;
