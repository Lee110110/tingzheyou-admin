const path = require('path');
const express = require('express');
const cors = require('cors');
const { authRequired } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/error');

const authRoutes = require('./routes/auth');
const regionRoutes = require('./routes/region');
const uploadRoutes = require('./routes/upload');
const scenicRoutes = require('./routes/scenic');
const productRoutes = require('./routes/product');
const pricingRoutes = require('./routes/pricing');
const redeemRoutes = require('./routes/redeem');
const orderRoutes = require('./routes/order');
const userRoutes = require('./routes/user');
const recommendRoutes = require('./routes/recommend');
const contentRoutes = require('./routes/content');
const logRoutes = require('./routes/log');
const systemRoutes = require('./routes/system');
const paymentRoutes = require('./routes/payment');
const virtualItemRoutes = require('./routes/virtualItem');
const settleRoutes = require('./routes/settle');
const financeRoutes = require('./routes/finance');
const integrationRoutes = require('./routes/integration');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
// 请求日志（开发排查用）：方法 路径 状态码 耗时
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`[req] ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
});
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

const api = express.Router();
api.use('/auth', authRoutes);
api.use('/integration', integrationRoutes); // 内部转发接口：X-Api-Key 鉴权，不走后台登录态
api.use(authRequired); // 其余接口均需登录
api.use('/region', regionRoutes);
api.use('/upload', uploadRoutes);
api.use('/scenic', scenicRoutes);
api.use('/product', productRoutes);
api.use('/pricing', pricingRoutes);
api.use('/redeem', redeemRoutes);
api.use('/order', orderRoutes);
api.use('/user', userRoutes);
api.use('/recommend', recommendRoutes);
api.use('/content', contentRoutes);
api.use('/log', logRoutes);
api.use('/system', systemRoutes);
api.use('/payment', paymentRoutes);
api.use('/virtual-item', virtualItemRoutes);
api.use('/settle', settleRoutes);
api.use('/finance', financeRoutes);
app.use('/api/v1', api);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
