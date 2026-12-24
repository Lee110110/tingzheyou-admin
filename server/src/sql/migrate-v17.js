/**
 * 增量迁移 v17（2026-12-24）：景区/景点多语言内容（en / ru）。
 * - 新建 area_translations：景区翻译（scenic_area_id + locale 唯一；name、description）
 * - 新建 spot_translations：景点翻译（scenic_spot_id + locale 唯一；name、description、narration、audio）
 * 中文内容继续保存在主表（源数据）；同一景区/景点跨语言共用同一个 id，翻译是挂在主记录下的内容变体。
 * 幂等：表已存在则跳过。
 * 用法：node src/sql/migrate-v17.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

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

  await conn.query(`
    CREATE TABLE IF NOT EXISTS area_translations (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      scenic_area_id INT UNSIGNED NOT NULL,
      locale VARCHAR(10) NOT NULL COMMENT '语言：en / ru（字典可扩展；中文为主表源数据）',
      name VARCHAR(100) NOT NULL DEFAULT '' COMMENT '景区名称（该语言）',
      description TEXT NULL COMMENT '景区描述（该语言）',
      updated_by VARCHAR(50) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_area_locale (scenic_area_id, locale)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景区多语言内容'
  `);
  console.log('[migrate-v17] area_translations 表已就绪');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS spot_translations (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      scenic_spot_id INT UNSIGNED NOT NULL,
      locale VARCHAR(10) NOT NULL COMMENT '语言：en / ru（字典可扩展；中文为主表源数据）',
      name VARCHAR(100) NOT NULL DEFAULT '' COMMENT '景点名称（该语言）',
      description TEXT NULL COMMENT '景点描述（该语言）',
      narration TEXT NULL COMMENT '讲解词（该语言）',
      audio VARCHAR(500) NOT NULL DEFAULT '' COMMENT '讲解音频（该语言）',
      updated_by VARCHAR(50) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_spot_locale (scenic_spot_id, locale)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='景点多语言内容'
  `);
  console.log('[migrate-v17] spot_translations 表已就绪');

  await conn.end();
  console.log('[migrate-v17] 迁移完成。');
}

main().catch(e => {
  console.error('[migrate-v17] 失败：', e.message);
  process.exit(1);
});