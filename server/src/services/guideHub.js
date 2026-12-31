// 分佣后台（guide-hub）服务端对服务端客户端：统一 X-Api-Key 鉴权。
// 配置：GUIDE_HUB_URL（如 http://localhost:7100）、GUIDE_HUB_API_KEY（与 guide-hub 的 INTEGRATION_API_KEY 一致）
const { HttpError } = require('../utils/helpers');

const baseUrl = () => String(process.env.GUIDE_HUB_URL || '').replace(/\/$/, '');
const apiKey = () => String(process.env.GUIDE_HUB_API_KEY || '');

function isEnabled() {
  return !!(baseUrl() && apiKey());
}

async function request(method, path, { query: q, body } = {}) {
  if (!isEnabled()) {
    throw new HttpError('分佣后台未配置（请配置环境变量 GUIDE_HUB_URL 与 GUIDE_HUB_API_KEY）');
  }
  let url = `${baseUrl()}/api/integration${path}`;
  if (q) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  let resp;
  try {
    resp = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey() },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) {
    const msg = e && e.name === 'TimeoutError' ? '请求超时' : (e && e.message) || '网络错误';
    throw new HttpError(`分佣后台请求失败：${msg}`);
  }
  let data;
  try {
    data = await resp.json();
  } catch (e) {
    throw new HttpError(`分佣后台返回异常（HTTP ${resp.status}）`);
  }
  if (!resp.ok || data.code !== 0) {
    throw new HttpError(data.message || data.msg || `分佣后台返回错误（HTTP ${resp.status}）`);
  }
  return data.data;
}

/** 单笔订单佣金（GET /api/integration/commissions?orderNo=） */
function getOrderCommission(orderNo) {
  return request('GET', '/commissions', { query: { orderNo } });
}

/** 区间 / 指定订单号集合 佣金汇总（GET /api/integration/commissions/summary） */
function getCommissionSummary(params) {
  return request('GET', '/commissions/summary', { query: params });
}

/** 转发支付成功事件（POST /api/integration/order-paid） */
function forwardOrderPaid(payload) {
  return request('POST', '/order-paid', { body: payload });
}

/** 转发退款事件（POST /api/integration/order-refund） */
function forwardOrderRefund(payload) {
  return request('POST', '/order-refund', { body: payload });
}

module.exports = { isEnabled, getOrderCommission, getCommissionSummary, forwardOrderPaid, forwardOrderRefund };
