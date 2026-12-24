/**
 * 增量迁移 v16（2026-12-24）：景区新增「国家」字段（必填）。
 * - scenic_area 增加 country VARCHAR(100) NOT NULL DEFAULT ''
 * - 存量景区回填「中国」（现有省市区划均为中国行政区划）
 * 幂等：列已存在则跳过回填。
 * 用法：node src/sql/migrate-v16.js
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

  if (!(await colExists(conn, 'scenic_area', 'country'))) {
    await conn.query(
      `ALTER TABLE scenic_area ADD COLUMN country VARCHAR(100) NOT NULL DEFAULT '' COMMENT '国家' AFTER city_code`
    );
    await conn.query(`UPDATE scenic_area SET country = '中国' WHERE country = ''`);
    console.log('[migrate-v16] scenic_area 增加 country，存量景区回填「中国」');
  } else {
    console.log('[migrate-v16] scenic_area.country 已存在，跳过');
  }

  await conn.end();
  console.log('[migrate-v16] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v16] 失败：', e.message);
  process.exit(1);
});