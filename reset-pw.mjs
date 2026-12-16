/**
 * 重置某个账号的密码为「账号本身」（管理员找回密码用）
 * 用法：
 *   node reset-pw.mjs JZ-BMNAF-01
 *   npx wrangler d1 execute baishi_db --remote --file=./reset.sql
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

const username = process.argv[2];
if (!username) {
  console.error('用法: node reset-pw.mjs <账号>');
  process.exit(1);
}
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.pbkdf2Sync(username, Buffer.from(salt, 'hex'), 10000, 32, 'sha256').toString('hex');
const sql = `UPDATE users SET salt='${salt}', pw_hash='${hash}', status='active' WHERE username='${username}';\n`;
fs.writeFileSync(new URL('./reset.sql', import.meta.url), sql);
console.log(`已生成 reset.sql：账号 ${username} 的密码已重置为 ${username}`);
console.log('执行：npx wrangler d1 execute baishi_db --remote --file=./reset.sql');
