// 佣金快照同步：从分佣后台（guide-hub）拉取订单佣金结果，写入本地只读缓存表 order_commission_snapshot。
// 运营后台不计算佣金；快照可随时全量重建，佣金真实状态以 guide-hub 为准。
const dayjs = require('dayjs');
const { query } = require('../config/db');
const { HttpError } = require('../utils/helpers');
const guideHub = require('./guideHub');

const CHUNK = 100;

/** 分佣者编号脱敏：仅保留首尾少量字符，避免 PII 进入运营后台 */
function maskUserId(id) {
  const s = String(id || '');
  if (!s) return '';
  if (s.length <= 4) return `${s[0] || ''}***`;
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}

function mapDetail(items) {
  return (items || []).map(i => ({
    commissionNo: i.commissionNo,
    level: i.level,
    beneficiary: maskUserId(i.beneficiaryUserId),
    role: i.beneficiaryRole || '',
    baseFen: i.baseFen,
    levelBps: i.levelBps,
    amountFen: i.amountFen,
    status: i.status,
    frozenReason: i.frozenReason || '',
  }));
}

function normalizeView(view) {
  const status = view && view.status ? view.status : 'NONE';
  const total = Number(view && view.commissionTotalFen) || 0;
  const paid = Number(view && view.commissionPaidFen) || 0;
  const detail = mapDetail(view && view.items);
  return { status, total, paid, detail };
}

/** 批量 upsert 快照（按块构造多行 INSERT ... ON DUPLICATE KEY UPDATE） */
async function upsertSnapshots(orders, viewsByNo) {
  const rows = [];
  const byStatus = {};
  for (const o of orders) {
    const v = normalizeView(viewsByNo.get(o.order_no));
    rows.push([o.id, o.order_no, v.status, v.total, v.paid, JSON.stringify(v.detail)]);
    byStatus[v.status] = (byStatus[v.status] || 0) + 1;
  }
  const placeholders = rows.map(() => "(?,?,?,?,?,?,NOW(),'')").join(',');
  await query(
    `INSERT INTO order_commission_snapshot
       (order_id, order_no, status, commission_total, commission_paid, detail, synced_at, sync_error)
     VALUES ${placeholders}
     ON DUPLICATE KEY UPDATE
       order_no=VALUES(order_no), status=VALUES(status), commission_total=VALUES(commission_total),
       commission_paid=VALUES(commission_paid), detail=VALUES(detail), synced_at=NOW(), sync_error=''`,
    rows.flat()
  );
  return byStatus;
}

/** 按订单号集合（≤CHUNK）拉取佣金结果，翻页取全（guide-hub 仅返回其库内存在的订单，缺失 = 无归属 NONE） */
async function fetchViews(orderNos) {
  const byNo = new Map();
  let page = 1;
  const pageSize = 200;
  for (;;) {
    const data = await guideHub.getCommissionSummary({ orderNos: orderNos.join(','), page, pageSize });
    const list = (data && data.list) || [];
    for (const v of list) byNo.set(v.orderNo, v);
    const total = (data && data.total) || 0;
    if (list.length < pageSize || page * pageSize >= total || page >= 50) break;
    page++;
  }
  return byNo;
}

async function syncOrders(orders) {
  const views = await fetchViews(orders.map(o => o.order_no));
  const byStatus = await upsertSnapshots(orders, views);
  return { synced: orders.length, byStatus };
}

/** 收集待同步订单：full=全部已支付订单；incremental=近 30 日 + 无快照 + 未终结/失败快照 */
async function collectOrders({ mode, orderIds }) {
  if (orderIds && orderIds.length) {
    return query(
      "SELECT id, order_no FROM orders WHERE id IN (?) AND paid_at IS NOT NULL",
      [orderIds]
    );
  }
  if (mode === 'full') {
    return query(
      "SELECT id, order_no FROM orders WHERE pay_status IN ('PAID','PART_REFUNDED','REFUNDED') AND paid_at IS NOT NULL"
    );
  }
  return query(
    `SELECT DISTINCT o.id, o.order_no FROM orders o
     LEFT JOIN order_commission_snapshot s ON s.order_id = o.id
     WHERE o.pay_status IN ('PAID','PART_REFUNDED','REFUNDED') AND o.paid_at IS NOT NULL
       AND (o.paid_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
            OR s.order_id IS NULL
            OR s.status NOT IN ('SETTLED','REVOKED')
            OR s.sync_error <> '')`
  );
}

/**
 * 同步分佣快照。
 * @param {{ mode?: 'incremental'|'full', orderId?: number|null }} opts
 */
async function syncCommissions({ mode = 'incremental', orderId = null } = {}) {
  if (!guideHub.isEnabled()) {
    throw new HttpError('分佣后台未配置（请配置环境变量 GUIDE_HUB_URL 与 GUIDE_HUB_API_KEY）');
  }
  const orders = await collectOrders({ mode, orderIds: orderId ? [Number(orderId)] : null });
  if (!orders.length) return { synced: 0, byStatus: {} };
  const agg = { synced: 0, byStatus: {} };
  for (let i = 0; i < orders.length; i += CHUNK) {
    const part = await syncOrders(orders.slice(i, i + CHUNK));
    agg.synced += part.synced;
    for (const [k, v] of Object.entries(part.byStatus)) {
      agg.byStatus[k] = (agg.byStatus[k] || 0) + v;
    }
  }
  return agg;
}

let lastIncrementalAt = 0;
let lastFullDate = '';

/** 定时任务入口：每日 02:00 后全量一次，其余时间每 10 分钟增量一次 */
async function maybeSync() {
  if (!guideHub.isEnabled()) return null;
  const now = Date.now();
  const today = dayjs().format('YYYY-MM-DD');
  if (dayjs().hour() >= 2 && lastFullDate !== today) {
    lastFullDate = today;
    return syncCommissions({ mode: 'full' });
  }
  if (now - lastIncrementalAt < 9 * 60 * 1000) return null;
  lastIncrementalAt = now;
  return syncCommissions({ mode: 'incremental' });
}

module.exports = { syncCommissions, maybeSync, maskUserId };
