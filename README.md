# 白事账务系统 v0.2

给农村/县城办白事用的记账系统：**一次白事 = 一个案件**，案件之间数据完全隔离，一家一个账本。
Cloudflare Workers + D1（数据库）+ R2（发票照片），纯 HTML/JS 前端，不需要构建工具、不需要框架。

> **v0.2 变更**：适配「GitHub → Cloudflare Workers 自动部署」；管理员密码哈希直接写进 `schema.sql`（建表就有 `admin/admin`）；新增「修改自己的密码」和「管理员重置某案件密码」。

---

## 一、功能

| 模块 | 内容 |
|---|---|
| 账号 | 系统管理员 `admin/admin`；每个案件自动生成 `JZ-案件码-01`（记账人）与 `JS-案件码-01`（家属），**密码 = 账号**，不强制改，可自己改 |
| 开通 | 管理员生成推荐码（7/30/90/365 天有效、一次性）→ 对方凭码开通 → 生成两个账号 → 弹出账号卡，可截图/复制 |
| 权限 | 记账人可增改；家属**只读**，但有三个动作权：确认核算、审批大额、确认删除；管理员看不到任何金额 |
| 家属多设备 | 会话按设备独立，手机、平板、电脑可以同时登录同一个家属账号 |
| 支出表 | 日期、分类、物品、单位、**数量**、单价、总价（自动算）、采购人、支付方式（现金/微信/赊账）、备注、发票照片（手机拍照，前端压缩后存 R2） |
| 收入表 | 日期、个人/单位团体、姓名、礼金（100–1000 快捷金额）、支付方式、回礼红包个数、备注；**团体礼按「一笔礼 + N 位成员」两层存**，Excel 里每人一行且合计对得上 |
| 回礼红包 | 填「红包总金额 ÷ 单个金额」→ 应发数自动算；随礼回礼 + 单独发放两路合并统计；家属端实时看 已发 / 剩余 / 进度条 |
| 每日核算 | 记账人提交当日 → 家属「确认无误」锁定 或「有异议」退回；锁定日再改要**申请解锁 → 家属同意** |
| 实时 | 家属端每 5 秒自动刷新 |
| 导出 | Excel 三张表：支出明细（所有天数一张）、收入明细（所有天数一张）、每日汇总 |
| 打印 | 每日收支表（带签字栏）、礼单（A4 大字可张贴）、总结算单 |
| 删除 | 记账人输密码发起 → 家属输密码确认 → 删 D1 全部记录 + R2 全部照片 + 账号 + 日志 |
| 密码 | 设置页可自助改密码；忘了就找管理员，管理端「重置密码」把两个账号密码打回账号本身 |

---

## 二、上传 GitHub + Cloudflare 自动部署（推荐路线）

整体流程：**先在 Cloudflare 建好数据库和桶 → 把 ID 填进 `wrangler.toml` → 推 GitHub → 执行一次建表 → 在 Workers 里连接仓库**。

### 第 1 步：建 D1 数据库

Cloudflare 控制台 → 左侧 **Storage & Databases → D1 SQL Database → Create**：

- 名称：`baishi_db`（必须一字不差，`wrangler.toml` 里绑的是这个名字）

建好后页面上有一串 **Database ID**（形如 `a1b2c3d4-5678-90ab-cdef-1234567890ab`），复制下来。

### 第 2 步：建 R2 存储桶

左侧 **R2 Object Storage → Create bucket**：

- 名称：`baishi-files`

> 首次用 R2 需要绑卡开通（有 10 GB 免费额度，不绑卡不能建桶）。若一直没绑卡，也可以先不建桶，等要用发票照片时再回来建；不建桶时上传发票会失败，但记账本身不受影响。

### 第 3 步：把 ID 填进 `wrangler.toml`

打开根目录的 `wrangler.toml`，把占位符换成第 1 步拿到的真实 ID：

```toml
[[d1_databases]]
binding = "DB"
database_name = "baishi_db"
database_id = "a1b2c3d4-5678-90ab-cdef-1234567890ab"   # ← 换成你的
```

> 这一步必须在**推代码之前**做完（或改完再推一次）。Cloudflare 的构建机上不会跑我的脚本，`database_id` 是占位符就会部署失败，报 `database not found`。

### 第 4 步：推上 GitHub

新建一个仓库（私有/公开都行，代码里没有任何密钥），然后在 `baishi` 目录里：

```bash
git init
git add .
git commit -m "白事账务系统 v0.2"
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

两种放法，二选一：

- **A（推荐）**：把 `baishi` 目录**里面的内容**作为仓库根 —— 上面命令的效果就是这样，后面 Root directory 留空。
- **B**：整个 `baishi` 文件夹放进仓库，仓库根是父目录 —— 后面 Root directory 要填 `/baishi`。

`.gitignore` 已经忽略 `node_modules/`、`.wrangler/`，不会把本地数据库和依赖推上去。

### 第 5 步：先建表（部署前做）

数据库是空的 Worker 跑起来也登录不了，所以先执行一次建表 SQL（它同时写入管理员 `admin/admin`，**只跑一次**，其中含 `DROP TABLE`，重跑会清空数据）：

```bash
npm install
npx wrangler login
npx wrangler d1 execute baishi_db --remote --file=./schema.sql
```

不想装 Node 也可以：控制台 → D1 → `baishi_db` → **Console**，把 `schema.sql` 内容整段粘进去执行。语句较多，控制台若只执行了第一条，就分批贴（每批以 `;` 结尾）。

### 第 6 步：连接仓库并部署

Cloudflare 控制台 → **Workers & Pages → Create → Workers → Connect to Git**：

1. 授权 GitHub，选中你的仓库
2. **Project name** 随便起（比如 `baishi`），这会成为 `xxx.workers.dev` 的前缀
3. 构建配置：
   - **Root directory**：按第 4 步的 A/B 决定，A 留空，B 填 `/baishi`
   - **Build command**：`npm install`
   - **Deploy command**：`npx wrangler deploy`（一般会自动识别）
4. 点 **Deploy**

等 1–2 分钟构建完成，页面会给你 `https://baishi.你的子域.workers.dev`，这就是系统入口。

### 第 7 步：进去开张

1. 打开地址 → `admin / admin` 登录
2. 「生成推荐码」→ 复制 8 位码
3. 退出 → 「我有推荐码，申请开通」→ 填逝者姓名等 → 提交
4. 弹出**两张账号卡**（记账人 / 家属，密码＝账号）→ 截图保存
5. 两个人分别登录即可；建议先在设置页把管理员密码改掉

### 之后改代码

直接 `git push`，Cloudflare 自动重新构建部署；构建日志在 Worker → **Deployments** 里看。改了 `wrangler.toml` 或 `schema.sql` 同样要 push 才会生效（但 `schema.sql` 不会自动执行，得手动跑第 5 步那条命令）。

---

## 三、本地跑起来（改代码前先本地试）

```bash
node -v              # 需要 18 以上
npm install
npm run db:init      # 建表 + 写入 admin/admin
npm run dev          # http://127.0.0.1:8787
node demo-seed.mjs   # 可选：灌一套演示数据
```

`npm run db:reset` 可以清空本地库重来（只影响本地 `.wrangler/state`）。
`demo-seed.mjs` 每次跑都会新建一个案件，案件码会变，账号在输出里。

本地和线上用的是**两套完全独立的数据库**：本地灌的演示数据不会跑到线上。

---

## 四、日常运维

```bash
# 备份整个数据库（建议每周一次，白事结束后留一份）
npx wrangler d1 export baishi_db --remote --output=backup-2026-12-17.sql

# 账号忘记密码（管理端也能一键重置，优先用界面）
node reset-pw.mjs JZ-XXXXX-01       # 生成 reset.sql
npx wrangler d1 execute baishi_db --remote --file=./reset.sql

# 看实时日志
npx wrangler tail

# 不想用 Git 集成时，也能手动发布
npx wrangler deploy
```

管理端还能「停用账号」（案件停用后两个账号都登录不了，数据保留）。

---

## 五、免费额度与几个坑

| 项目 | 免费额度 | 说明 |
|---|---|---|
| Workers | 10 万请求/天 | 一家白事一天几百次请求，够用几十家 |
| D1 | 5 GB 存储 / 500 万行读每天 | 账目是文本，一年也用不到 1 MB |
| R2 | 10 GB 存储，出网**免费** | 发票压缩后约 300 KB/张，够存 3 万张 |
| Workers Builds | 每月有构建分钟额度 | 只有 push 时触发，一次 1–2 分钟，正常用不完 |

需要注意的：

1. **CPU 时间**：免费版每请求 10 ms。密码哈希是 PBKDF2 一万次，实测约 1.4 ms，正常。若登录报 `Error 1102`，把 `src/index.js` 里的 `iterations: 10000` 改成 `5000`（`reset-pw.mjs` 里也同步改）。
2. **D1 自带 30 天时间点恢复**：普通 DELETE 后，云端备份里可能还有残影。要真正承诺「不可恢复」，需要加「每案件加密密钥 + 删库时销毁密钥」，当前版本没做。
3. **Cookie**：workers.dev 是 https，生产环境 Cookie 自动带 Secure；本地 http 调试时用不安全 Cookie，属正常。
4. **自定义域名**（可选）：Worker → Settings → Domains & Routes → Add custom domain。
5. **`database_id` 是占位符**就会部署失败，报 `database not found`——回到第 3 步。
6. **建表只跑一次**：`schema.sql` 开头是 `DROP TABLE`，在已有数据的库上执行会清空。

---

## 六、目录

```
src/index.js         Worker：鉴权、权限、日结锁定、审批、上传、导出、删除、改密码
schema.sql           D1 表结构（11 张表）+ 内置管理员 admin/admin
reset-pw.mjs         把某个账号的密码重置为账号本身
deploy.sh            一键部署脚本（不想用 Git 集成时用它）
demo-seed.mjs        本地演示数据
wrangler.toml        Cloudflare 配置（database_id 要填真的）
public/index.html    单页外壳
public/css/app.css   三端自适应 + 打印样式
public/js/util.js    api / 弹层 / 金额 / 图片压缩
public/js/app.js     登录、开通、外壳、总览
public/js/pages.js   支出、收入
public/js/pages2.js  回礼红包、每日核算、导出页（含改密码）、管理端
public/js/pages3.js  Excel 导出、三种打印
public/js/xlsx.full.min.js  内置 SheetJS，不依赖 CDN
shots/               各端截图（可用 python3 shots.py 重拍）
```

---

## 七、已验证清单

- 管理员登录 → 生成推荐码 → 开通 → 双账号登录
- 家属写账 403、记账人确认日结 403、跨案件取图 403、管理员查账 403、记账人调管理员接口 403
- 大额支出进待审批 → 家属同意后才计入合计
- 日结确认后锁定，再记当天账被拦；申请解锁 → 家属同意 → 可改 → 重新确认
- 回礼红包「总金额 ÷ 单个金额」应发数正确，家属端实时刷新
- Excel 三表与页面数值一致
- 一键删除后案件、账号、账目、发票、R2 对象全清，旧账号登录失败
- 改密码：原密码错 → 拒绝；改成功后旧密码登录失败、新密码成功、其它设备会话失效
- 管理员重置密码：两个账号密码恢复为账号本身，可立即登录
- 三个角色 × 全部页面（含新增的改密码、重置密码）控制台零报错
