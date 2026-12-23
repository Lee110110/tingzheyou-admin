/**
 * 增量迁移 v14（2026-12-23）：定价方案增加「支付渠道」维度（pay_channel）。
 * - price_plan 增加 pay_channel：ALL=全部支付渠道（默认，存量方案保持原行为）/ WECHAT_PAY / WECHAT_VIRTUAL / APPLE_IAP / ALIPAY / GOOGLE_PLAY / HUAWEI_IAP
 * - 命中规则新增支付渠道匹配条件；虚拟商品同步按 ACTIVE 渠道分别解析各自命中价
 * 幂等：列已存在则跳过。
 * 用法：node src/sql/migrate-v14.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

async function colExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM information_schema.columns
     WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [process.env.DB_NAME || 'tingzheyou_admin', table, column]
  );
  return rows[0].c > 0;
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

  if (!(await colExists(conn, 'price_plan', 'pay_channel'))) {
    await conn.query(
      `ALTER TABLE price_plan ADD COLUMN pay_channel VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '适用支付渠道：ALL/WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP（仅作价格匹配条件）' AFTER channel`
    );
    console.log('[migrate-v14] price_plan 增加 pay_channel（默认 ALL，存量方案行为不变）');
  } else {
    console.log('[migrate-v14] price_plan.pay_channel 已存在，跳过');
  }

  await conn.end();
  console.log('[migrate-v14] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v14] 失败：', e.message);
  process.exit(1);
});