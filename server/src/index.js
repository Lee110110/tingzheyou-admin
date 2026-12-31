require('dotenv').config();
const app = require('./app');
const { closeExpiredOrders, expireMemberships } = require('./services/orderOps');
const virtualItemSync = require('./services/virtualItemSync');
const commissionSync = require('./services/commissionSync');

const PORT = Number(process.env.PORT || 3001);

app.listen(PORT, () => {
  console.log(`[houtai] server listening on http://localhost:${PORT}`);
});

// 定时任务：每分钟关闭支付超时的待支付订单、将过期会员置为已过期、校验虚拟商品售价与定价方案生效价是否漂移
setInterval(() => {
  closeExpiredOrders().catch(e => console.error('[timer] closeExpiredOrders', e.message));
  expireMemberships().catch(e => console.error('[timer] expireMemberships', e.message));
  virtualItemSync.syncAllPricesFromPricing().catch(e => console.error('[timer] syncAllPricesFromPricing', e.message));
  commissionSync.maybeSync().catch(e => console.error('[timer] commissionSync', e.message));
}, 60 * 1000);

// 虚拟商品同步轮询（平台 API 待验证，当前为本地模拟：每 5 秒检查一次同步中的记录）
setInterval(() => {
  virtualItemSync.processPendingItems().catch(e => console.error('[timer] processPendingItems', e.message));
}, 5 * 1000);
