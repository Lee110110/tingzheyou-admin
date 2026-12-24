/**
 * 增量迁移 v15（2026-12-24）：支付设置改为「合法支付入口矩阵」。
 * - pay_channel_config.pay_method 重命名为 pay_route（分流方式；非分流入口为 ALL）
 * - 新增 phase（接入阶段：ACTIVE 本期已接入 / RESERVED 预留未接入）
 * - 预置全部合法支付入口（终端 × 支付渠道 × 分流）：小程序虚拟支付两项 ACTIVE，其余终端 RESERVED
 * 幂等：表/列/索引已存在或已改名则跳过；种子按唯一键 upsert（仅更新字典字段，不动平台开通状态与业务启停）。
 * 用法：node src/sql/migrate-v15.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');
const { PAY_ENTRIES } = require('../utils/constants');

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS c FROM information_schema.tables
     WHERE table_schema = ? AND table_name = ?`,
    [process.env.DB_NAME || 'tingzheyou_admin', table]
  );
  return rows[0].c > 0;
}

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

  // 0. 表不存在时直接建最新结构（兜底：首次直接跑 v15）
  if (!(await tableExists(conn, 'pay_channel_config'))) {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS pay_channel_config (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        pay_channel VARCHAR(30) NOT NULL COMMENT '支付渠道：WECHAT_PAY/WECHAT_VIRTUAL/APPLE_IAP/ALIPAY/GOOGLE_PLAY/HUAWEI_IAP',
        pay_route VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '分流方式：仅小程序虚拟支付用于区分设备（WECHAT/APPLE_IAP）；其余入口为 ALL',
        terminal VARCHAR(20) NOT NULL COMMENT '适用终端：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5',
        terminal_desc VARCHAR(100) NOT NULL DEFAULT '' COMMENT '适用设备展示文案（如：安卓及其他支持终端 / iOS）',
        phase VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '接入阶段：ACTIVE已接入 / RESERVED预留未接入',
        platform_status TINYINT NOT NULL DEFAULT 0 COMMENT '平台开通状态：1已开通 0未开通（运营手动标记）',
        business_enabled TINYINT NOT NULL DEFAULT 0 COMMENT '业务启停：1启用 0停用（关闭后停止新下单，已支付订单继续履约退款）',
        sort INT NOT NULL DEFAULT 0,
        updated_by VARCHAR(50) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uk_channel_route_terminal (pay_channel, pay_route, terminal)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='支付入口配置（终端 × 支付渠道 × 分流）'
    `);
    console.log('[migrate-v15] pay_channel_config 表已就绪（最新结构）');
  }

  // 1. pay_method → pay_route
  if (await colExists(conn, 'pay_channel_config', 'pay_method')) {
    if (!(await colExists(conn, 'pay_channel_config', 'pay_route'))) {
      await conn.query(
        `ALTER TABLE pay_channel_config CHANGE COLUMN pay_method pay_route VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '分流方式：仅小程序虚拟支付用于区分设备（WECHAT/APPLE_IAP）；其余入口为 ALL'`
      );
      console.log('[migrate-v15] pay_channel_config.pay_method 重命名为 pay_route');
    }
  } else if (!(await colExists(conn, 'pay_channel_config', 'pay_route'))) {
    await conn.query(
      `ALTER TABLE pay_channel_config ADD COLUMN pay_route VARCHAR(30) NOT NULL DEFAULT 'ALL' COMMENT '分流方式：仅小程序虚拟支付用于区分设备（WECHAT/APPLE_IAP）；其余入口为 ALL' AFTER pay_channel`
    );
    console.log('[migrate-v15] pay_channel_config 增加 pay_route');
  } else {
    console.log('[migrate-v15] pay_channel_config.pay_route 已存在，跳过');
  }

  // 2. 唯一索引重命名
  if ((await indexExists(conn, 'pay_channel_config', 'uk_channel_method_terminal')) &&
      !(await indexExists(conn, 'pay_channel_config', 'uk_channel_route_terminal'))) {
    await conn.query('ALTER TABLE pay_channel_config RENAME INDEX uk_channel_method_terminal TO uk_channel_route_terminal');
    console.log('[migrate-v15] 唯一索引重命名为 uk_channel_route_terminal');
  } else {
    console.log('[migrate-v15] 唯一索引无需调整');
  }

  // 3. phase 列
  if (!(await colExists(conn, 'pay_channel_config', 'phase'))) {
    await conn.query(
      `ALTER TABLE pay_channel_config ADD COLUMN phase VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '接入阶段：ACTIVE已接入 / RESERVED预留未接入' AFTER terminal_desc`
    );
    console.log('[migrate-v15] pay_channel_config 增加 phase');
  } else {
    console.log('[migrate-v15] pay_channel_config.phase 已存在，跳过');
  }

  // 4. 预置全部合法支付入口（字典为准；不动平台开通状态 / 业务启停）
  for (const e of PAY_ENTRIES) {
    await conn.query(
      `INSERT INTO pay_channel_config (pay_channel, pay_route, terminal, terminal_desc, phase, platform_status, business_enabled, sort)
       VALUES (?,?,?,?,?,0,0,?)
       ON DUPLICATE KEY UPDATE terminal_desc=VALUES(terminal_desc), phase=VALUES(phase), sort=VALUES(sort)`,
      [e.pay_channel, e.pay_route, e.terminal, e.terminal_desc, e.phase, e.sort]
    );
  }
  console.log(`[migrate-v15] 合法支付入口已预置（共 ${PAY_ENTRIES.length} 条）`);

  await conn.end();
  console.log('[migrate-v15] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v15] 失败：', e.message);
  process.exit(1);
});