const router = require('express').Router();
const path = require('path');
const multer = require('multer');
const ExcelJS = require('exceljs');
const { query, queryOne, withTransaction } = require('../config/db');
const { wrap, ok, parsePage, HttpError, toInt } = require('../utils/helpers');
const { authRequired, permRequired } = require('../middleware/auth');
const opLog = require('../services/opLog');
const { PAY_CHANNELS } = require('../utils/constants');

router.use(authRequired, permRequired('settle'));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// ---------- 账单文件解析（CSV / XLSX） ----------

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else inQuote = false;
      } else cur += ch;
    } else if (ch === '"') {
      inQuote = true;
    } else if (ch === ',') {
      out.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map(s => s.trim());
}

function parseCsv(buffer) {
  let text = buffer.toString('utf8');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
  return parseTable(lines.map(parseCsvLine));
}

async function parseXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new HttpError('账单文件为空');
  const rows = [];
  ws.eachRow(row => {
    const colCount = Math.max(ws.columnCount || 0, row.cellCount || 0, 4);
    const vals = [];
    for (let i = 1; i <= colCount; i++) {
      const cell = row.getCell(i);
      vals.push(cell && cell.text != null ? String(cell.text).trim() : '');
    }
    if (vals.some(v => v !== '')) rows.push(vals);
  });
  return parseTable(rows);
}

function matchHeader(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (t.includes('交易单号') || t.includes('交易号') || t.toLowerCase().includes('trade')) return 'tradeNo';
  if (t.includes('手续费')) return 'fee';
  if (t.includes('实收')) return 'net';
  if (t.includes('成交金额') || t.includes('订单金额') || t === '金额') return 'amount';
  return null;
}

function parseMoney(v) {
  const s = String(v == null ? '' : v).replace(/[,，¥￥\s]/g, '');
  if (s === '') return NaN;
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

function parseTable(rawRows) {
  if (!rawRows.length) throw new HttpError('账单文件为空');
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawRows.length, 5); i++) {
    const joined = rawRows[i].map(c => String(c || '')).join(',');
    if (joined.includes('交易单号') || joined.toLowerCase().includes('trade')) { headerIdx = i; break; }
  }
  if (headerIdx < 0) throw new HttpError('账单文件格式不正确：未找到表头（平台交易单号 / 成交金额 / 手续费 / 实收金额）');
  const cols = {};
  rawRows[headerIdx].forEach((h, i) => {
    const key = matchHeader(h);
    if (key && cols[key] === undefined) cols[key] = i;
  });
  const missingCols = ['tradeNo', 'amount', 'fee', 'net'].filter(k => cols[k] === undefined);
  if (missingCols.length) throw new HttpError('账单文件格式不正确：缺少表头列（平台交易单号 / 成交金额 / 手续费 / 实收金额）');

  const result = [];
  for (let i = headerIdx + 1; i < rawRows.length; i++) {
    const r = rawRows[i];
    if (!r.some(c => String(c || '').trim() !== '')) continue;
    const tradeNo = String(r[cols.tradeNo] ?? '').trim();
    if (!tradeNo) throw new HttpError(`第 ${i + 1} 行缺少平台交易单号`);
    const amount = parseMoney(r[cols.amount]);
    const fee = parseMoney(r[cols.fee]);
    const net = parseMoney(r[cols.net]);
    if (!Number.isFinite(amount) || amount < 0) throw new HttpError(`第 ${i + 1} 行「成交金额」格式错误`);
    if (!Number.isFinite(fee) || fee < 0) throw new HttpError(`第 ${i + 1} 行「手续费」格式错误`);
    if (!Number.isFinite(net)) throw new HttpError(`第 ${i + 1} 行「实收金额」格式错误`);
    result.push({ tradeNo: tradeNo.slice(0, 100), amount, fee, net });
  }
  if (!result.length) throw new HttpError('账单文件没有有效数据行');
  return result;
}

// ---------- 接口 ----------

// 对账批次列表
router.get('/list', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const where = ['1=1'];
  const params = [];
  if (req.query.payChannel) { where.push('pay_channel = ?'); params.push(req.query.payChannel); }
  if (req.query.status) { where.push('status = ?'); params.push(req.query.status); }
  if (req.query.month) { where.push("DATE_FORMAT(bill_date, '%Y-%m') = ?"); params.push(req.query.month); }
  const whereSql = where.join(' AND ');
  const total = (await queryOne(`SELECT COUNT(*) AS c FROM settle_batch WHERE ${whereSql}`, params)).c;
  const list = await query(
    `SELECT * FROM settle_batch WHERE ${whereSql} ORDER BY bill_date DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  ok(res, { list, total, page, pageSize });
}));

// 汇总（按月 × 渠道）
router.get('/summary', wrap(async (req, res) => {
  const where = ['1=1'];
  const params = [];
  if (req.query.month) { where.push("DATE_FORMAT(bill_date, '%Y-%m') = ?"); params.push(req.query.month); }
  const list = await query(
    `SELECT DATE_FORMAT(bill_date, '%Y-%m') AS month, pay_channel,
            COUNT(*) AS batch_count, SUM(total_lines) AS total_lines,
            SUM(total_amount) AS total_amount, SUM(total_fee) AS total_fee, SUM(total_net) AS total_net,
            SUM(diff_count) AS diff_count, SUM(missing_count) AS missing_count
     FROM settle_batch WHERE ${where.join(' AND ')}
     GROUP BY DATE_FORMAT(bill_date, '%Y-%m'), pay_channel
     ORDER BY month DESC, pay_channel`,
    params
  );
  ok(res, list);
}));

// 导入账单文件（multipart: file + payChannel + billDate；CSV / XLSX）
router.post('/import', upload.single('file'), wrap(async (req, res) => {
  const payChannel = String(req.body.payChannel || '').trim();
  const billDate = String(req.body.billDate || '').trim();
  if (!PAY_CHANNELS.includes(payChannel)) throw new HttpError('请选择正确的支付渠道');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(billDate)) throw new HttpError('请选择账单日期');
  if (!req.file) throw new HttpError('请上传账单文件');

  const fileName = (req.file.originalname || '').slice(0, 200);
  const ext = path.extname(fileName).toLowerCase();
  let lines;
  if (ext === '.csv' || ext === '.txt') lines = parseCsv(req.file.buffer);
  else if (ext === '.xlsx') lines = await parseXlsx(req.file.buffer);
  else throw new HttpError('仅支持导入 CSV 或 XLSX 账单文件');

  const exists = await queryOne('SELECT id FROM settle_batch WHERE pay_channel = ? AND bill_date = ?', [payChannel, billDate]);
  if (exists) throw new HttpError(`该渠道该账期账单已导入（批次 #${exists.id}），如需重新导入请先删除原批次`);

  let totalAmount = 0; let totalFee = 0; let totalNet = 0;
  lines.forEach(l => { totalAmount += l.amount; totalFee += l.fee; totalNet += l.net; });

  // 大数据量：按平台交易单号分批 IN 查询订单（每批 500 个，避免逐行查库）
  const tradeNos = [...new Set(lines.map(l => l.tradeNo))];
  const orderMap = new Map();
  for (let i = 0; i < tradeNos.length; i += 500) {
    const rows = await query(
      'SELECT id, pay_amount, platform_trade_no FROM orders WHERE platform_trade_no IN (?) ORDER BY id',
      [tradeNos.slice(i, i + 500)]
    );
    for (const r of rows) {
      if (!orderMap.has(r.platform_trade_no)) orderMap.set(r.platform_trade_no, r);
    }
  }

  // 在内存中完成匹配（同一交易单号有多单时取 id 最小的一单）
  let matchedCount = 0;
  let diffCount = 0;
  const billRows = lines.map(l => {
    const order = orderMap.get(l.tradeNo);
    let diffType = 'NO_ORDER';
    let orderId = null;
    let orderPayAmount = null;
    if (order) {
      orderId = order.id;
      orderPayAmount = order.pay_amount;
      diffType = order.pay_amount === l.amount ? 'MATCH' : 'AMOUNT_DIFF';
    }
    if (diffType === 'MATCH') matchedCount += 1; else diffCount += 1;
    return [l.tradeNo, l.amount, l.fee, l.net, diffType, orderId, orderPayAmount];
  });

  const batchId = await withTransaction(async conn => {
    const [ins] = await conn.query(
      `INSERT INTO settle_batch (pay_channel, bill_date, file_name, total_lines, total_amount, total_fee, total_net, created_by)
       VALUES (?,?,?,?,?,?,?,?)`,
      [payChannel, billDate, fileName, lines.length, totalAmount, totalFee, totalNet, req.adminUser.username]
    );
    const bid = ins.insertId;
    // 批量插入账单行（每批 500 行）
    for (let i = 0; i < billRows.length; i += 500) {
      const chunk = billRows.slice(i, i + 500).map(r => [bid, ...r]);
      await conn.query(
        `INSERT INTO settle_bill_line (batch_id, trade_no, amount, fee, net_amount, diff_type, order_id, order_pay_amount)
         VALUES ?`,
        [chunk]
      );
    }
    // 有单无账：该渠道该账期已支付且有平台交易单号的系统订单，未出现在账单里
    const [missRows] = await conn.query(
      `SELECT COUNT(*) AS c FROM orders o
       WHERE o.pay_channel = ? AND o.paid_at >= ? AND o.paid_at <= ?
         AND o.platform_trade_no IS NOT NULL AND o.platform_trade_no <> ''
         AND NOT EXISTS (SELECT 1 FROM settle_bill_line l WHERE l.batch_id = ? AND l.trade_no = o.platform_trade_no)`,
      [payChannel, `${billDate} 00:00:00`, `${billDate} 23:59:59`, bid]
    );
    const missingCount = missRows[0].c;
    const status = (diffCount > 0 || missingCount > 0) ? 'DIFF' : 'CLEAN';
    await conn.query(
      'UPDATE settle_batch SET matched_count = ?, diff_count = ?, missing_count = ?, status = ? WHERE id = ?',
      [matchedCount, diffCount, missingCount, status, bid]
    );
    return bid;
  });

  const batch = await queryOne('SELECT * FROM settle_batch WHERE id = ?', [batchId]);
  await opLog.record({
    req, module: 'settle', action: '导入对账账单',
    target: `${payChannel} ${billDate}`, after: batch,
  });
  ok(res, batch);
}));

// 批次详情
router.get('/:id', wrap(async (req, res) => {
  const batch = await queryOne('SELECT * FROM settle_batch WHERE id = ?', [toInt(req.params.id)]);
  if (!batch) throw new HttpError('对账批次不存在', 404);
  ok(res, batch);
}));

// 账单明细（分页，可按匹配结果筛选）
router.get('/:id/lines', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const batchId = toInt(req.params.id);
  const batch = await queryOne('SELECT id FROM settle_batch WHERE id = ?', [batchId]);
  if (!batch) throw new HttpError('对账批次不存在', 404);
  const where = ['l.batch_id = ?'];
  const params = [batchId];
  if (req.query.diffType) { where.push('l.diff_type = ?'); params.push(req.query.diffType); }
  const whereSql = where.join(' AND ');
  const total = (await queryOne(`SELECT COUNT(*) AS c FROM settle_bill_line l WHERE ${whereSql}`, params)).c;
  const list = await query(
    `SELECT l.*, o.order_no, o.sku_name, o.pay_channel AS order_pay_channel
     FROM settle_bill_line l LEFT JOIN orders o ON o.id = l.order_id
     WHERE ${whereSql} ORDER BY l.id LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  ok(res, { list, total, page, pageSize });
}));

// 有单无账：该渠道该账期系统已支付订单（有平台交易单号）但账单无记录（分页）
router.get('/:id/missing', wrap(async (req, res) => {
  const { page, pageSize, offset } = parsePage(req.query);
  const batch = await queryOne('SELECT * FROM settle_batch WHERE id = ?', [toInt(req.params.id)]);
  if (!batch) throw new HttpError('对账批次不存在', 404);
  const base = `FROM orders o
     WHERE o.pay_channel = ? AND o.paid_at >= ? AND o.paid_at <= ?
       AND o.platform_trade_no IS NOT NULL AND o.platform_trade_no <> ''
       AND NOT EXISTS (SELECT 1 FROM settle_bill_line l WHERE l.batch_id = ? AND l.trade_no = o.platform_trade_no)`;
  const params = [batch.pay_channel, `${batch.bill_date} 00:00:00`, `${batch.bill_date} 23:59:59`, batch.id];
  const total = (await queryOne(`SELECT COUNT(*) AS c ${base}`, params)).c;
  const list = await query(
    `SELECT o.id, o.order_no, o.pay_channel, o.pay_amount, o.pay_status, o.paid_at, o.platform_trade_no, o.sku_name
     ${base} ORDER BY o.paid_at DESC, o.id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  ok(res, { list, total, page, pageSize });
}));

// 删除批次（可重新导入）
router.delete('/:id', wrap(async (req, res) => {
  const batch = await queryOne('SELECT * FROM settle_batch WHERE id = ?', [toInt(req.params.id)]);
  if (!batch) throw new HttpError('对账批次不存在', 404);
  await withTransaction(async conn => {
    await conn.query('DELETE FROM settle_bill_line WHERE batch_id = ?', [batch.id]);
    await conn.query('DELETE FROM settle_batch WHERE id = ?', [batch.id]);
  });
  await opLog.record({
    req, module: 'settle', action: '删除对账批次',
    target: `${batch.pay_channel} ${batch.bill_date}`, before: batch,
  });
  ok(res);
}));

module.exports = router;