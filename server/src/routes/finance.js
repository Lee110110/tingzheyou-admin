// 收支概览（仅管理员 finance 权限）
// 口径：订单实收 − 渠道手续费（对账账单）− 分佣支出（分佣后台快照）= 净收入（应付 / 已付双口径）
// 红线：本模块不计算佣金，分佣数据只读消费 order_commission_snapshot（由 commissionSync 从 guide-hub 拉取）
const router = require('express').Router();
const dayjs = require('dayjs');
const { query, queryOne } = require('../config/db');
const { wrap, ok, parsePage, like, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');
const commissionSync = require('../services/commissionSync');
const guideHub = require('../services/guideHub');
const { sendExcel } = require('../utils/excel');
const { PAY_CHANNEL_LABELS, COMMISSION_STATUS_LABELS } = require('../utils/constants');

router.use(authRequired, permRequired('finance'));

const PAID_SQL = "o.pay_status IN ('PAID','PART_REFUNDED','REFUNDED')";

function parseRange(q) {
  const to = q.to ? dayjs(q.to).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD');
  const from = q.from ? dayjs(q.from).format('YYYY-MM-DD') : dayjs(to).subtract(29, 'day').format('YYYY-MM-DD');
  if (!dayjs(from).isValid() || !dayjs(to).isValid()) throw new HttpError('日期格式不正确');
  if (from > to) throw new HttpError('开始日期不能晚于结束日期');
  const days = dayjs(to).diff(dayjs(from), 'day') + 1;
  if (days > 366) throw new HttpError('时间区间不能超过 366 天');
  return { from, to };
}

function parseDetail(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

/** 汇总指标（复用给 overview 与 export） */
async function computeOverview(from, to) {
  const start = `${from} 00:00:00`;
  const end = `${to} 23:59:59`;

  const ord = await queryOne(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(o.pay_amount), 0) AS amount
     FROM orders o WHERE o.paid_at BETWEEN ? AND ? AND ${PAID_SQL}`,
    [start, end]
  );
  const refund = await queryOne(
    `SELECT COALESCE(SUM(r.amount), 0) AS amount
     FROM order_refund r JOIN orders o ON o.id = r.order_id
     WHERE o.paid_at BETWEEN ? AND ?`,
    [start, end]
  );
  const fee = await queryOne(
    `SELECT COALESCE(SUM(l.fee), 0) AS amount, COUNT(DISTINCT l.order_id) AS cnt
     FROM settle_bill_line l JOIN orders o ON o.id = l.order_id
     WHERE o.paid_at BETWEEN ? AND ?`,
    [start, end]
  );
  const snaps = await query(
    `SELECT s.status, s.commission_total, s.commission_paid, s.detail
     FROM order_commission_snapshot s JOIN orders o ON o.id = s.order_id
     WHERE o.paid_at BETWEEN ? AND ?`,
    [start, end]
  );
  let commissionPayable = 0;
  let commissionPaid = 0;
  const breakdown = {};
  for (const s of snaps) {
    commissionPayable += Number(s.commission_total) || 0;
    commissionPaid += Number(s.commission_paid) || 0;
    for (const item of parseDetail(s.detail)) {
      const st = item.status || 'PENDING';
      if (st === 'REVOKED') continue; // 已撤销佣金不计入分佣支出拆分
      if (!breakdown[st]) breakdown[st] = { count: 0, amount: 0 };
      breakdown[st].count += 1;
      breakdown[st].amount += Number(item.amountFen) || 0;
    }
  }
  const unsynced = await queryOne(
    `SELECT COUNT(*) AS c FROM orders o
     LEFT JOIN order_commission_snapshot s ON s.order_id = o.id
     WHERE o.paid_at BETWEEN ? AND ? AND ${PAID_SQL} AND s.order_id IS NULL`,
    [start, end]
  );
  const lastSynced = await queryOne('SELECT MAX(synced_at) AS t FROM order_commission_snapshot');

  const payAmount = Number(ord.amount) || 0;
  const channelFee = Number(fee.amount) || 0;
  return {
    range: { from, to },
    orderCount: Number(ord.cnt) || 0,
    payAmount,
    payOrderCount: Number(ord.cnt) || 0,
    refundAmount: Number(refund.amount) || 0,
    channelFee,
    channelFeeOrderCount: Number(fee.cnt) || 0,
    commissionPayable,
    commissionPaid,
    commissionBreakdown: breakdown,
    netPayable: payAmount - channelFee - commissionPayable,
    netPaid: payAmount - channelFee - commissionPaid,
    unsyncedOrders: Number(unsynced.c) || 0,
    lastSyncedAt: lastSynced ? lastSynced.t : null,
    guideHubConfigured: guideHub.isEnabled(),
  };
}

// 汇总指标
router.get('/overview', wrap(async (req, res) => {
  const { from, to } = parseRange(req.query);
  ok(res, await computeOverview(from, to));
}));

// 每日趋势
router.get('/overview/trend', wrap(async (req, res) => {
  const { from, to } = parseRange(req.query);
  const start = `${from} 00:00:00`;
  const end = `${to} 23:59:59`;
  const ordRows = await query(
    `SELECT DATE(o.paid_at) AS d, COALESCE(SUM(o.pay_amount), 0) AS amount
     FROM orders o WHERE o.paid_at BETWEEN ? AND ? AND ${PAID_SQL} GROUP BY DATE(o.paid_at)`,
    [start, end]
  );
  const refundRows = await query(
    `SELECT DATE(o.paid_at) AS d, COALESCE(SUM(r.amount), 0) AS amount
     FROM order_refund r JOIN orders o ON o.id = r.order_id
     WHERE o.paid_at BETWEEN ? AND ? GROUP BY DATE(o.paid_at)`,
    [start, end]
  );
  const feeRows = await query(
    `SELECT DATE(o.paid_at) AS d, COALESCE(SUM(l.fee), 0) AS amount
     FROM settle_bill_line l JOIN orders o ON o.id = l.order_id
     WHERE o.paid_at BETWEEN ? AND ? GROUP BY DATE(o.paid_at)`,
    [start, end]
  );
  const commRows = await query(
    `SELECT DATE(o.paid_at) AS d, COALESCE(SUM(s.commission_total), 0) AS payable,
            COALESCE(SUM(s.commission_paid), 0) AS paid
     FROM order_commission_snapshot s JOIN orders o ON o.id = s.order_id
     WHERE o.paid_at BETWEEN ? AND ? GROUP BY DATE(o.paid_at)`,
    [start, end]
  );
  const toMap = (rows, keyMap) => {
    const m = new Map();
    for (const r of rows) m.set(String(r.d), keyMap(r));
    return m;
  };
  const payMap = toMap(ordRows, r => Number(r.amount) || 0);
  const refundMap = toMap(refundRows, r => Number(r.amount) || 0);
  const feeMap = toMap(feeRows, r => Number(r.amount) || 0);
  const commMap = toMap(commRows, r => ({ payable: Number(r.payable) || 0, paid: Number(r.paid) || 0 }));

  const list = [];
  for (let d = dayjs(from); !d.isAfter(dayjs(to), 'day'); d = d.add(1, 'day')) {
    const key = d.format('YYYY-MM-DD');
    const payAmount = payMap.get(key) || 0;
    const refundAmount = refundMap.get(key) || 0;
    const channelFee = feeMap.get(key) || 0;
    const cm = commMap.get(key) || { payable: 0, paid: 0 };
    list.push({
      date: key,
      payAmount,
      refundAmount,
      channelFee,
      commissionPayable: cm.payable,
      commissionPaid: cm.paid,
      netPayable: payAmount - channelFee - cm.payable,
      netPaid: payAmount - channelFee - cm.paid,
    });
  }
  ok(res, list);
}));

// 订单维度明细查询构造
function buildOrderQuery(q) {
  const { from, to } = parseRange(q);
  const where = [`o.paid_at BETWEEN ? AND ?`, PAID_SQL];
  const params = [`${from} 00:00:00`, `${to} 23:59:59`];
  if (q.payChannel) { where.push('o.pay_channel = ?'); params.push(q.payChannel); }
  if (q.orderNo) { where.push('o.order_no LIKE ?'); params.push(like(q.orderNo)); }
  if (q.commissionStatus) {
    if (q.commissionStatus === 'NONE') {
      where.push("(s.status IS NULL OR s.status = 'NONE')");
    } else {
      where.push('s.status = ?');
      params.push(q.commissionStatus);
    }
  }
  return { from, to, whereSql: where.join(' AND '), params };
}

const ORDER_SELECT_SQL = `
  SELECT o.id, o.order_no, o.user_id, u.nickname AS user_nickname, u.phone AS user_phone,
         o.sku_name, o.product_id, p.name AS product_name, sa.name AS scenic_area_name,
         o.pay_channel, o.pay_amount, o.pay_status, o.paid_at,
         s.status AS commission_status, s.commission_total, s.commission_paid, s.detail AS commission_detail,
         s.synced_at, s.sync_error,
         (SELECT COALESCE(SUM(l.fee), 0) FROM settle_bill_line l WHERE l.order_id = o.id) AS channel_fee
  FROM orders o
  LEFT JOIN user u ON u.id = o.user_id
  LEFT JOIN product p ON p.id = o.product_id
  LEFT JOIN scenic_area sa ON sa.id = p.scenic_area_id
  LEFT JOIN order_commission_snapshot s ON s.order_id = o.id`;

function mapOrderRow(r) {
  const channelFee = Number(r.channel_fee) || 0;
  const commissionTotal = Number(r.commission_total) || 0;
  const commissionPaid = Number(r.commission_paid) || 0;
  return {
    id: r.id,
    order_no: r.order_no,
    user_id: r.user_id,
    user_nickname: r.user_nickname || '',
    user_phone: r.user_phone || '',
    sku_name: r.sku_name,
    product_name: r.product_name || '',
    scenic_area_name: r.scenic_area_name || '',
    pay_channel: r.pay_channel,
    pay_amount: r.pay_amount,
    pay_status: r.pay_status,
    paid_at: r.paid_at,
    channel_fee: channelFee,
    commission_status: r.commission_status || 'NONE',
    commission_total: commissionTotal,
    commission_paid: commissionPaid,
    commission_detail: parseDetail(r.commission_detail),
    synced_at: r.synced_at,
    sync_error: r.sync_error || '',
    net_payable: r.pay_amount - channelFee - commissionTotal,
    net_paid: r.pay_amount - channelFee - commissionPaid,
  };
}

// 订单维度明细分页
router.get('/overview/orders', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const { whereSql, params } = buildOrderQuery(req.query);
  const total = (await queryOne(
    `SELECT COUNT(*) AS c FROM orders o LEFT JOIN order_commission_snapshot s ON s.order_id = o.id WHERE ${whereSql}`,
    params
  )).c;
  const rows = await query(
    `${ORDER_SELECT_SQL} WHERE ${whereSql} ORDER BY o.paid_at DESC, o.id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  ok(res, { list: rows.map(mapOrderRow), total, page, pageSize });
}));

// 导出收支明细（当前筛选条件）
router.get('/overview/export', wrap(async (req, res) => {
  const { whereSql, params } = buildOrderQuery(req.query);
  const rows = await query(
    `${ORDER_SELECT_SQL} WHERE ${whereSql} ORDER BY o.paid_at DESC, o.id DESC LIMIT 10000`,
    params
  );
  const list = rows.map(mapOrderRow);
  await sendExcel(res, `收支明细-${dayjs().format('YYYYMMDD-HHmmss')}.xlsx`,
    ['订单号', '用户ID', '用户昵称', '手机号', '商品(SKU)', '景区', '支付渠道', '实付(元)', '渠道手续费(元)', '分佣金额(元)', '已分账(元)', '佣金状态', '净收入(应付口径·元)', '支付时间'],
    list.map(r => [
      r.order_no, r.user_id, r.user_nickname, r.user_phone, r.sku_name, r.scenic_area_name,
      r.pay_channel ? (PAY_CHANNEL_LABELS[r.pay_channel] || r.pay_channel) : '',
      (r.pay_amount / 100).toFixed(2), (r.channel_fee / 100).toFixed(2),
      (r.commission_total / 100).toFixed(2), (r.commission_paid / 100).toFixed(2),
      COMMISSION_STATUS_LABELS[r.commission_status] || r.commission_status,
      (r.net_payable / 100).toFixed(2), r.paid_at || '',
    ])
  );
  await opLog.record({ req, module: 'finance', action: '导出收支明细', target: `rows=${list.length}` });
}));

// 手动同步分佣快照（单笔 / 增量 / 全量）
router.post('/commission/sync', wrap(async (req, res) => {
  const body = req.body || {};
  const orderId = body.orderId ? toInt(body.orderId) : null;
  const mode = body.mode === 'full' ? 'full' : 'incremental';
  const result = await commissionSync.syncCommissions({ mode, orderId });
  await opLog.record({
    req,
    module: 'finance',
    action: '手动同步分佣数据',
    target: orderId ? `order#${orderId}` : (mode === 'full' ? '全量' : '增量'),
    after: result,
  });
  ok(res, result);
}));

module.exports = router;
