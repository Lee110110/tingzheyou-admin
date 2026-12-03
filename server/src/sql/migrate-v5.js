/**
 * 增量迁移 v5：SKU 新增「卡介绍」字段（description TEXT NULL，C 端展示用）。
 * 幂等：列已存在则跳过；存量 SKU 无介绍文案，行为不变。
 * 用法：node src/sql/migrate-v5.js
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

  if (!(await colExists(conn, 'product_sku', 'description'))) {
    await conn.query(
      `ALTER TABLE product_sku ADD COLUMN description TEXT NULL COMMENT '卡介绍（SKU 维度介绍文案，C 端展示用）' AFTER name`
    );
    console.log('[migrate-v5] product_sku.description 已添加');
  } else {
    console.log('[migrate-v5] product_sku.description 已存在，跳过');
  }

  await conn.end();
}

main().catch(e => {
  console.error('[migrate-v5] 失败：', e.message);
  process.exit(1);
});
