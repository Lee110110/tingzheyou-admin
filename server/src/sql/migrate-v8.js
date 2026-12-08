/**
 * 增量迁移 v8：推荐位与内容位新增「适用平台」定向（platforms JSON NULL）。
 * C 端判定口径：展示条目 = platforms 为空（全部平台）或包含用户端平台
 * （MINI_PROGRAM/IOS/ANDROID/HARMONY/H5）；与适用城市同构，混合式过滤。
 * 用法：node src/sql/migrate-v8.js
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

  const comment = '适用平台：MINI_PROGRAM/IOS/ANDROID/HARMONY/H5 数组，NULL/空=全部平台；C 端判定：用户平台命中 或 全部平台';
  if (!(await colExists(conn, 'recommendation', 'platforms'))) {
    await conn.query(
      `ALTER TABLE recommendation ADD COLUMN platforms JSON NULL COMMENT '${comment}' AFTER region_codes`
    );
    console.log('[migrate-v8] recommendation.platforms 已添加');
  } else {
    console.log('[migrate-v8] recommendation.platforms 已存在，跳过');
  }
  if (!(await colExists(conn, 'content_slot', 'platforms'))) {
    await conn.query(
      `ALTER TABLE content_slot ADD COLUMN platforms JSON NULL COMMENT '${comment}' AFTER region_codes`
    );
    console.log('[migrate-v8] content_slot.platforms 已添加');
  } else {
    console.log('[migrate-v8] content_slot.platforms 已存在，跳过');
  }

  await conn.end();
}

main().catch(e => {
  console.error('[migrate-v8] 失败：', e.message);
  process.exit(1);
});
