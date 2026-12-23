/**
 * 增量迁移 v12（2026-12-23）：对账结算（手动导入账单）。
 * - 新建 settle_batch：对账批次（渠道 × 账期，含汇总数 + 对账结果）
 * - 新建 settle_bill_line：账单行（平台交易单号/成交金额/手续费/实收 + 匹配结果）
 * 幂等：表已存在则跳过。
 * 用法：node src/sql/migrate-v12.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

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

  await conn.query(`
    CREATE TABLE IF NOT EXISTS settle_batch (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      pay_channel VARCHAR(30) NOT NULL COMMENT '支付渠道（按订单实际支付渠道对账）',
      bill_date DATE NOT NULL COMMENT '账期日期',
      file_name VARCHAR(200) NOT NULL DEFAULT '' COMMENT '导入文件名',
      total_lines INT NOT NULL DEFAULT 0 COMMENT '账单笔数',
      total_amount INT NOT NULL DEFAULT 0 COMMENT '账单成交总额（分）',
      total_fee INT NOT NULL DEFAULT 0 COMMENT '手续费合计（分）',
      total_net INT NOT NULL DEFAULT 0 COMMENT '实收合计（分）',
      matched_count INT NOT NULL DEFAULT 0 COMMENT '平账笔数',
      diff_count INT NOT NULL DEFAULT 0 COMMENT '差异笔数（金额不一致 + 有账无单）',
      missing_count INT NOT NULL DEFAULT 0 COMMENT '有单无账笔数（系统已支付订单但账单无记录）',
      status VARCHAR(20) NOT NULL DEFAULT 'CLEAN' COMMENT 'CLEAN已对账 / DIFF有差异',
      created_by VARCHAR(50) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_channel_date (pay_channel, bill_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='对账批次（渠道 × 账期）'
  `);
  console.log('[migrate-v12] settle_batch 表已就绪');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS settle_bill_line (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      batch_id INT UNSIGNED NOT NULL,
      trade_no VARCHAR(100) NOT NULL COMMENT '平台交易单号',
      amount INT NOT NULL DEFAULT 0 COMMENT '成交金额（分）',
      fee INT NOT NULL DEFAULT 0 COMMENT '手续费（分）',
      net_amount INT NOT NULL DEFAULT 0 COMMENT '实收金额（分）',
      diff_type VARCHAR(20) NOT NULL DEFAULT 'MATCH' COMMENT 'MATCH平账 / AMOUNT_DIFF金额不一致 / NO_ORDER有账无单',
      order_id BIGINT UNSIGNED NULL COMMENT '匹配到的系统订单ID',
      order_pay_amount INT NULL COMMENT '匹配到的系统订单实付金额（分）',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_batch (batch_id),
      KEY idx_trade_no (trade_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='对账账单行'
  `);
  console.log('[migrate-v12] settle_bill_line 表已就绪');

  await conn.end();
  console.log('[migrate-v12] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v12] 失败：', e.message);
  process.exit(1);
});