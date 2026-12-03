/**
 * 增量迁移 v6：景区新增「限时免费听」开关（free_listen TINYINT，默认 0）。
 * 覆盖式设计：1=本景区全部景点免费听（C 端判定覆盖景点级试听开关），0=按景点自身配置；
 * 不改写景点 is_audition，关闭后无损还原。
 * 用法：node src/sql/migrate-v6.js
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

  if (!(await colExists(conn, 'scenic_area', 'free_listen'))) {
    await conn.query(
      `ALTER TABLE scenic_area ADD COLUMN free_listen TINYINT NOT NULL DEFAULT 0 COMMENT '限时免费听：1=本景区全部景点免费听（C 端判定覆盖景点级试听开关），0=按景点自身配置' AFTER status`
    );
    console.log('[migrate-v6] scenic_area.free_listen 已添加');
  } else {
    console.log('[migrate-v6] scenic_area.free_listen 已存在，跳过');
  }

  await conn.end();
}

main().catch(e => {
  console.error('[migrate-v6] 失败：', e.message);
  process.exit(1);
});
