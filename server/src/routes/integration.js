// 内部分佣事件转发接口：供听着游支付回调链路调用（服务端对服务端，X-Api-Key）。
// 运营后台收到支付成功 / 退款事件后转发给分佣后台（guide-hub），并在成功后就近刷新该单的佣金快照。
const router = require('express').Router();
const { wrap, ok, HttpError } = require('../utils/helpers');
const { queryOne } = require('../config/db');
const guideHub = require('../services/guideHub');
const commissionSync = require('../services/commissionSync');

const internalKey = () => String(process.env.INTERNAL_API_KEY || 'dev-internal-key');

router.use((req, res, next) => {
  const key = req.headers['x-api-key'];
  if (!key || key !== internalKey()) {
    return res.status(401).json({ code: 40100, msg: 'invalid api key' });
  }
  next();
});

async function refreshSnapshotByOrderNo(orderNo) {
  if (!orderNo) return;
  try {
    const order = await queryOne(
      'SELECT id FROM orders WHERE order_no = ? AND paid_at IS NOT NULL',
      [orderNo]
    );
    if (order) await commissionSync.syncCommissions({ orderId: order.id });
  } catch (e) {
    console.error('[integration] 刷新佣金快照失败', orderNo, e.message);
  }
}

// 支付成功事件 → 分佣后台计算佣金（orderNo/userId/orderType/transactionId/goodsName/scenicName/paidFen/channel）
router.post('/order-paid', wrap(async (req, res) => {
  const body = req.body || {};
  if (!body.orderNo) throw new HttpError('缺少 orderNo');
  const data = await guideHub.forwardOrderPaid(body);
  refreshSnapshotByOrderNo(String(body.orderNo));
  ok(res, data);
}));

// 退款成功事件 → 分佣后台冻结 / 撤销 / 回退佣金
router.post('/order-refund', wrap(async (req, res) => {
  const body = req.body || {};
  if (!body.orderNo) throw new HttpError('缺少 orderNo');
  const data = await guideHub.forwardOrderRefund(body);
  refreshSnapshotByOrderNo(String(body.orderNo));
  ok(res, data);
}));

module.exports = router;
