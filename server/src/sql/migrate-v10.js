/**
 * 增量迁移 v10（2026-12-23）：支付渠道配置 + 订单支付渠道字段（支付改造 Phase 1）。
 * - 新建 pay_channel_config（支付渠道 × 支付方式 × 适用终端 配置表），预置本期两个小程序虚拟支付入口
 * - orders 新增：pay_channel（支付渠道）、platform_product_id（平台商品ID快照）、platform_trade_no（平台交易单号）
 * - 存量订单：非兑换码订单回填 pay_channel = WECHAT_PAY；兑换码订单保持 NULL
 * 幂等：表/列/索引已存在则跳过；配置种子用 INSERT IGNORE。
 * 用法：node src/sql/migrate-v10.js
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

async function indexExists(conn, table, indexName) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM information_schema.statistics
     WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
    [process.env.DB_NAME || 'tingzheyou_admin', table, indexName]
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

  // 1. 支付渠道配置表
  await conn.query(`
    CREATE TABLE IF NOT EXISTS pay_channel_config (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      pay_channel VARCHAR(30) NOT NULL COMMENT '支付渠道：WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP',
      pay_method VARCHAR(30) NOT NULL COMMENT '实际支付方式：WECHAT/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP',
      terminal VARCHAR(20) NOT NULL COMMENT '适用终端：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5',
      terminal_desc VARCHAR(100) NOT NULL DEFAULT '' COMMENT '适用终端展示文案（如：安卓及其他支持终端 / iOS）',
      platform_status TINYINT NOT NULL DEFAULT 0 COMMENT '平台开通状态：1已开通 0未开通（运营手动标记）',
      business_enabled TINYINT NOT NULL DEFAULT 0 COMMENT '业务启停：1启用 0停用（关闭后停止新下单，已支付订单继续履约退款）',
      sort INT NOT NULL DEFAULT 0,
      updated_by VARCHAR(50) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_channel_method_terminal (pay_channel, pay_method, terminal)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='支付渠道配置（支付渠道 × 支付方式 × 适用终端）'
  `);
  console.log('[migrate-v10] pay_channel_config 表已就绪');

  // v15 之后 pay_method 已重命名为 pay_route：兼容重复执行
  const routeCol = (await colExists(conn, 'pay_channel_config', 'pay_route')) ? 'pay_route' : 'pay_method';
  await conn.query(`
    INSERT IGNORE INTO pay_channel_config (pay_channel, ${routeCol}, terminal, terminal_desc, platform_status, business_enabled, sort)
    VALUES
      ('WECHAT_VIRTUAL', 'WECHAT', 'MINI_PROGRAM', '安卓及其他支持终端', 0, 0, 1),
      ('WECHAT_VIRTUAL', 'APPLE_IAP', 'MINI_PROGRAM', 'iOS', 0, 0, 2)
  `);
  console.log('[migrate-v10] pay_channel_config 预置配置已写入（INSERT IGNORE 幂等）');

  // 2. orders 新增字段
  if (!(await colExists(conn, 'orders', 'pay_channel'))) {
    await conn.query(
      `ALTER TABLE orders ADD COLUMN pay_channel VARCHAR(30) NULL COMMENT '支付渠道：WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP（历史非兑换码订单为 WECHAT_PAY）' AFTER channel`
    );
    // 存量订单回填：非兑换码订单视为普通微信支付
    await conn.query(
      `UPDATE orders SET pay_channel = 'WECHAT_PAY' WHERE pay_channel IS NULL AND (pay_method IS NULL OR pay_method <> 'REDEEM_CODE')`
    );
    console.log('[migrate-v10] orders 增加 pay_channel，存量非兑换码订单已回填 WECHAT_PAY');
  } else {
    console.log('[migrate-v10] orders.pay_channel 已存在，跳过');
  }

  if (!(await colExists(conn, 'orders', 'platform_product_id'))) {
    await conn.query(
      `ALTER TABLE orders ADD COLUMN platform_product_id VARCHAR(100) NULL COMMENT '平台商品ID快照（如微信虚拟支付道具ID）' AFTER pay_method`
    );
    console.log('[migrate-v10] orders 增加 platform_product_id');
  } else {
    console.log('[migrate-v10] orders.platform_product_id 已存在，跳过');
  }

  if (!(await colExists(conn, 'orders', 'platform_trade_no'))) {
    await conn.query(
      `ALTER TABLE orders ADD COLUMN platform_trade_no VARCHAR(100) NULL COMMENT '平台交易单号（对账/退款凭据）' AFTER platform_product_id`
    );
    console.log('[migrate-v10] orders 增加 platform_trade_no');
  } else {
    console.log('[migrate-v10] orders.platform_trade_no 已存在，跳过');
  }

  if (!(await indexExists(conn, 'orders', 'idx_pay_channel'))) {
    await conn.query(`ALTER TABLE orders ADD INDEX idx_pay_channel (pay_channel)`);
    console.log('[migrate-v10] orders 增加 idx_pay_channel');
  } else {
    console.log('[migrate-v10] orders.idx_pay_channel 已存在，跳过');
  }

  await conn.end();
  console.log('[migrate-v10] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v10] 失败：', e.message);
  process.exit(1);
});
