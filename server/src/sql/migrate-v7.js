/**
 * 增量迁移 v7：推荐位与内容位新增「适用城市」定向（region_codes JSON NULL）。
 * C 端判定口径（混合式）：展示条目 = region_codes 为空（全国通用）或包含用户地级市 code；
 * 勾选省份存省 code + 全部下级市 code（C 端按城市 code 命中，省 code 为冗余存储）。
 * 用法：node src/sql/migrate-v7.js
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

  const comment = '适用城市：行政区划 code 数组（地级市，勾省=含全省下级市），NULL/空=全国通用；C 端判定：用户城市命中 或 全国通用';
  if (!(await colExists(conn, 'recommendation', 'region_codes'))) {
    await conn.query(
      `ALTER TABLE recommendation ADD COLUMN region_codes JSON NULL COMMENT '${comment}' AFTER weight`
    );
    console.log('[migrate-v7] recommendation.region_codes 已添加');
  } else {
    console.log('[migrate-v7] recommendation.region_codes 已存在，跳过');
  }
  if (!(await colExists(conn, 'content_slot', 'region_codes'))) {
    await conn.query(
      `ALTER TABLE content_slot ADD COLUMN region_codes JSON NULL COMMENT '${comment}' AFTER weight`
    );
    console.log('[migrate-v7] content_slot.region_codes 已添加');
  } else {
    console.log('[migrate-v7] content_slot.region_codes 已存在，跳过');
  }

  await conn.end();
}

main().catch(e => {
  console.error('[migrate-v7] 失败：', e.message);
  process.exit(1);
});
