/**
 * 增量迁移 v19（2026-12-24）：景区翻译「所在省市」改为与中文一致的下拉选择（存省/市 code）。
 * - area_translations 增加 province_code、city_code
 * - 移除 v18 的文本字段 province_name、city_name（未投入使用）
 * 幂等：列已存在/已移除则跳过。
 * 用法：node src/sql/migrate-v19.js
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

  if (!(await colExists(conn, 'area_translations', 'province_code'))) {
    await conn.query(
      `ALTER TABLE area_translations ADD COLUMN province_code VARCHAR(20) NOT NULL DEFAULT '' COMMENT '省 code（与主表省市一致，下拉选择）' AFTER country`
    );
    console.log('[migrate-v19] area_translations 增加 province_code');
  } else {
    console.log('[migrate-v19] area_translations.province_code 已存在，跳过');
  }

  if (!(await colExists(conn, 'area_translations', 'city_code'))) {
    await conn.query(
      `ALTER TABLE area_translations ADD COLUMN city_code VARCHAR(20) NOT NULL DEFAULT '' COMMENT '市 code（与主表省市一致，下拉选择）' AFTER province_code`
    );
    console.log('[migrate-v19] area_translations 增加 city_code');
  } else {
    console.log('[migrate-v19] area_translations.city_code 已存在，跳过');
  }

  for (const col of ['province_name', 'city_name']) {
    if (await colExists(conn, 'area_translations', col)) {
      await conn.query(`ALTER TABLE area_translations DROP COLUMN ${col}`);
      console.log(`[migrate-v19] area_translations 移除 ${col}（改用 province_code / city_code）`);
    } else {
      console.log(`[migrate-v19] area_translations.${col} 不存在，跳过`);
    }
  }

  await conn.end();
  console.log('[migrate-v19] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v19] 失败：', e.message);
  process.exit(1);
});