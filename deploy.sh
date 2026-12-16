#!/usr/bin/env bash
# 一键部署到 Cloudflare
#
# 用法 A（已登录）：  npx wrangler login  然后  bash deploy.sh
# 用法 B（用令牌）：  CF_API_TOKEN=xxx CF_ACCOUNT_ID=yyy bash deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

# 令牌是可选：没有就用 wrangler login 的登录态
if [ -n "${CF_API_TOKEN:-}" ]; then export CLOUDFLARE_API_TOKEN="$CF_API_TOKEN"; fi
if [ -n "${CF_ACCOUNT_ID:-}" ]; then export CLOUDFLARE_ACCOUNT_ID="$CF_ACCOUNT_ID"; fi
export CI=true

echo "== 1/5 校验身份 =="
if ! npx wrangler whoami 2>&1 | tee /tmp/whoami.txt | grep -qE "Account|account"; then
  echo "!! 还没有登录 Cloudflare。请先执行： npx wrangler login"
  echo "   或者设置环境变量： CF_API_TOKEN=... CF_ACCOUNT_ID=... bash deploy.sh"
  exit 1
fi
tail -5 /tmp/whoami.txt

echo "== 2/5 准备 D1 数据库 =="
DB_ID=""
if LIST=$(npx wrangler d1 list --json 2>/dev/null); then
  DB_ID=$(printf '%s' "$LIST" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s);const arr=Array.isArray(a)?a:(a.result||[]);const f=arr.find(x=>x.name==="baishi_db");process.stdout.write(f?(f.uuid||f.id||""):"")}catch(e){}})')
fi
if [ -z "$DB_ID" ]; then
  echo "  创建新库 baishi_db ..."
  OUT=$(npx wrangler d1 create baishi_db 2>&1 || true)
  echo "$OUT" | tail -8
  DB_ID=$(echo "$OUT" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
fi
if [ -z "$DB_ID" ]; then
  echo "!! 无法取得 D1 database_id（检查令牌是否具备 D1 编辑权限）"
  exit 1
fi
echo "  database_id = $DB_ID"
node -e '
const fs=require("fs");const p="wrangler.toml";let s=fs.readFileSync(p,"utf8");
s=s.replace(/database_id\s*=\s*"[^"]*"/,`database_id = "${process.argv[1]}"`);
fs.writeFileSync(p,s);
' "$DB_ID"

echo "== 3/5 准备 R2 存储桶 =="
npx wrangler r2 bucket create baishi-files 2>&1 | tail -3 || true

echo "== 4/5 建表 + 写入管理员（admin/admin） =="
npx wrangler d1 execute baishi_db --remote --file=./schema.sql 2>&1 | tail -4

echo "== 5/5 发布 Worker =="
npx wrangler deploy 2>&1 | tail -22

echo ""
echo "==== 部署完成 ===="
echo "用上面的 workers.dev 地址打开系统，管理员登录：admin / admin"
echo "进去先「生成推荐码」，再点登录页的「我有推荐码，申请开通」建立第一个案件。"
