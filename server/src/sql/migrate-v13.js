/**
 * 增量迁移 v13（2026-12-23）：对账结算大数据量支持（补索引）。
 * - orders 增加 idx_trade_no（按平台交易单号匹配订单）、idx_channel_paid（渠道+支付时间，有单无账查询）
 * - settle_bill_line 增加 idx_batch_trade（批次内按交易单号匹配）、idx_batch_diff（批次内按匹配结果筛选）
 * 幂等：索引已存在则跳过。
 * 用法：node src/sql/migrate-v13.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

async function indexExists(conn, table, indexName) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM information_schema.statistics
     WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
    [process.env.DB_NAME || 'tingzheyou_admin', table, indexName]
  );
  return rows[0].c > 0;
}

async function addIndex(conn, table, indexName, alterSql) {
  if (!(await indexExists(conn, table, indexName))) {
    await conn.query(alterSql);
    console.log(`[migrate-v13] ${table} 增加 ${indexName}`);
  } else {
    console.log(`[migrate-v13] ${table}.${indexName} 已存在，跳过`);
  }
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'tingzheyou_admin',
    charset: 'utf8mb4',
    multipleStatements: true,
  });

  await addIndex(conn, 'orders', 'idx_trade_no', 'ALTER TABLE orders ADD INDEX idx_trade_no (platform_trade_no)');
  await addIndex(conn, 'orders', 'idx_channel_paid', 'ALTER TABLE orders ADD INDEX idx_channel_paid (pay_channel, paid_at)');
  await addIndex(conn, 'settle_bill_line', 'idx_batch_trade', 'ALTER TABLE settle_bill_line ADD INDEX idx_batch_trade (batch_id, trade_no)');
  await addIndex(conn, 'settle_bill_line', 'idx_batch_diff', 'ALTER TABLE settle_bill_line ADD INDEX idx_batch_diff (batch_id, diff_type)');

  await conn.end();
  console.log('[migrate-v13] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v13] 失败：', e.message);
  process.exit(1);
});