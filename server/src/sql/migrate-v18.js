/**
 * 增量迁移 v18（2026-12-24）：景区翻译补齐展示字段（en / ru）。
 * area_translations 增加：country（国家）、province_name（省）、city_name（市）、open_time（开门时间）、
 *                          address（景区地点）、broadcast_audio（播报内容音频）
 * 语言无关字段（景区级别 / 封面图 / 围栏）不翻译。
 * 幂等：列已存在则跳过。
 * 用法：node src/sql/migrate-v18.js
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

  const cols = [
    ['country', `VARCHAR(100) NOT NULL DEFAULT '' COMMENT '国家（该语言）' AFTER name`],
    ['province_name', `VARCHAR(100) NOT NULL DEFAULT '' COMMENT '省（该语言）' AFTER country`],
    ['city_name', `VARCHAR(100) NOT NULL DEFAULT '' COMMENT '市（该语言）' AFTER province_name`],
    ['open_time', `VARCHAR(100) NOT NULL DEFAULT '' COMMENT '开门时间（该语言）' AFTER city_name`],
    ['address', `VARCHAR(200) NOT NULL DEFAULT '' COMMENT '景区地点（该语言）' AFTER open_time`],
    ['broadcast_audio', `VARCHAR(500) NOT NULL DEFAULT '' COMMENT '播报内容音频（该语言）' AFTER description`],
  ];

  for (const [col, def] of cols) {
    if (!(await colExists(conn, 'area_translations', col))) {
      await conn.query(`ALTER TABLE area_translations ADD COLUMN ${col} ${def}`);
      console.log(`[migrate-v18] area_translations 增加 ${col}`);
    } else {
      console.log(`[migrate-v18] area_translations.${col} 已存在，跳过`);
    }
  }

  await conn.end();
  console.log('[migrate-v18] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v18] 失败：', e.message);
  process.exit(1);
});