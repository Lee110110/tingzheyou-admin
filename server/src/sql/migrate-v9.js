/**
 * 增量迁移 v9（2026-12-10）：用户表新增最近登录 IP 与 IP 所在城市。
 * 幂等：列已存在则跳过；存量用户为 NULL，行为不变。
 * 数据来源：C 端登录时写入（IP 取登录请求，城市由 C 端解析后一并写入，见需求文档 6.7）。
 * 用法：node src/sql/migrate-v9.js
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

  if (!(await colExists(conn, 'user', 'last_login_ip'))) {
    await conn.query(
      `ALTER TABLE user ADD COLUMN last_login_ip VARCHAR(45) NULL COMMENT '最近登录 IP（C 端登录时写入）' AFTER last_login_at`
    );
    console.log('[migrate-v9] user 增加 last_login_ip');
  } else {
    console.log('[migrate-v9] user.last_login_ip 已存在，跳过');
  }

  if (!(await colExists(conn, 'user', 'last_login_city'))) {
    await conn.query(
      `ALTER TABLE user ADD COLUMN last_login_city VARCHAR(50) NULL COMMENT '最近登录 IP 所在城市（C 端解析后写入）' AFTER last_login_ip`
    );
    console.log('[migrate-v9] user 增加 last_login_city');
  } else {
    console.log('[migrate-v9] user.last_login_city 已存在，跳过');
  }

  if (!(await indexExists(conn, 'user', 'idx_last_login_ip'))) {
    await conn.query(`ALTER TABLE user ADD INDEX idx_last_login_ip (last_login_ip)`);
    console.log('[migrate-v9] user 增加 idx_last_login_ip（IP 前缀查询加速）');
  } else {
    console.log('[migrate-v9] idx_last_login_ip 已存在，跳过');
  }

  await conn.end();
  console.log('[migrate-v9] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v9] 失败：', e.message);
  process.exit(1);
});
