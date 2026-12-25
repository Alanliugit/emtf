-- 白事账务系统 数据结构（D1 / SQLite）
DROP TABLE IF EXISTS audit;
DROP TABLE IF EXISTS approvals;
DROP TABLE IF EXISTS day_settlements;
DROP TABLE IF EXISTS rp_distributions;
DROP TABLE IF EXISTS gift_members;
DROP TABLE IF EXISTS gifts;
DROP TABLE IF EXISTS expense_files;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS invites;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS cases;

CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  deceased_name TEXT NOT NULL,
  contact TEXT,
  start_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',      -- active | closed | delete_pending
  threshold_cents INTEGER NOT NULL DEFAULT 0, -- 大额支出审批阈值，0=关闭
  rp_total_cents INTEGER NOT NULL DEFAULT 0,  -- （已弃用）回礼红包预算总额
  rp_count INTEGER NOT NULL DEFAULT 0,        -- 回礼红包总数（应发多少个）
  rp_unit_cents INTEGER NOT NULL DEFAULT 0,   -- 单个红包金额
  cig_approval INTEGER NOT NULL DEFAULT 1,    -- 香烟领取是否需家属确认，1=需要
  created_at TEXT NOT NULL,
  delete_requested_at TEXT
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  case_id TEXT,                                -- 管理员为 NULL
  role TEXT NOT NULL,                          -- admin | bookkeeper | family
  username TEXT UNIQUE NOT NULL,
  salt TEXT NOT NULL,
  pw_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token TEXT UNIQUE NOT NULL,
  ua TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  used_at TEXT,
  used_case_id TEXT
);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  category TEXT,
  item_name TEXT NOT NULL,
  unit TEXT,
  qty REAL DEFAULT 1,
  unit_price_cents INTEGER DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  buyer TEXT,
  pay_method TEXT DEFAULT 'cash',   -- cash | wechat | credit
  note TEXT,
  status TEXT NOT NULL DEFAULT 'normal', -- normal | pending | rejected | void
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  void_reason TEXT
);

CREATE TABLE expense_files (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  expense_id TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE gifts (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'individual', -- individual | group
  group_name TEXT,
  pay_method TEXT DEFAULT 'cash',
  packet_count INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  wreath_cents INTEGER NOT NULL DEFAULT 0,   -- 礼炮花圈折价（不计入礼金合计，仅登记）
  wreath_flag INTEGER NOT NULL DEFAULT 0,    -- 是否送了花圈
  wreath_count INTEGER NOT NULL DEFAULT 0,   -- 花圈个数
  wreath_money_flag INTEGER NOT NULL DEFAULT 0, -- 礼炮花圈/鞭炮等实物折价（不计礼金）勾选
  amount_mode TEXT NOT NULL DEFAULT 'each',  -- each=每人单填 / total=整包共金额
  status TEXT NOT NULL DEFAULT 'normal',
  created_by TEXT,
  created_at TEXT NOT NULL,
  void_reason TEXT
);

CREATE TABLE gift_members (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  gift_id TEXT NOT NULL,
  name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE rp_distributions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  name TEXT,                                  -- 领红包的人
  amount_cents INTEGER NOT NULL DEFAULT 0,    -- 红包金额，计入支出
  purpose TEXT,                               -- 用途：给邻居、司机、炒菜师傅…
  qty INTEGER NOT NULL DEFAULT 1,             -- 这一笔发了几个红包
  count INTEGER NOT NULL DEFAULT 0,           -- 折算个数（金额 ÷ 单个红包）
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE cigarettes (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT DEFAULT '包',
  qty REAL NOT NULL DEFAULT 0,
  entry_date TEXT,
  buyer TEXT,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE cigarette_logs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  cig_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  person TEXT,
  qty REAL NOT NULL DEFAULT 0,
  purpose TEXT,
  status TEXT NOT NULL DEFAULT 'approved',   -- approved | pending | rejected
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_cig_logs ON cigarette_logs(case_id, cig_id);

CREATE TABLE day_settlements (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | submitted | confirmed | rejected
  submitted_by TEXT,
  submitted_at TEXT,
  confirmed_by TEXT,
  confirmed_at TEXT,
  reject_reason TEXT,
  snapshot TEXT
);

CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  type TEXT NOT NULL,        -- expense | unlock_day | cig_out
  ref_id TEXT NOT NULL,
  payload TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  requested_by TEXT,
  requested_at TEXT,
  decided_by TEXT,
  decided_at TEXT,
  comment TEXT
);

CREATE TABLE partners (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE partner_contributions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  partner_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  entry_date TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE audit (
  id TEXT PRIMARY KEY,
  case_id TEXT,
  user_id TEXT,
  action TEXT,
  detail TEXT,
  created_at TEXT
);

CREATE INDEX idx_users_case ON users(case_id);
CREATE INDEX idx_sessions_token ON sessions(token);
CREATE INDEX idx_exp_case_date ON expenses(case_id, entry_date);
CREATE INDEX idx_gift_case_date ON gifts(case_id, entry_date);
CREATE INDEX idx_gift_members_gift ON gift_members(gift_id);
CREATE INDEX idx_rp_case ON rp_distributions(case_id);
CREATE INDEX idx_day_case ON day_settlements(case_id, day);
CREATE INDEX idx_appr_case ON approvals(case_id, status);
CREATE INDEX idx_files_case ON expense_files(case_id);

-- 初始管理员：账号 admin / 密码 admin（密码与账号一致）
-- 哈希为固定值，直接建表即可登录；忘记密码用 node reset-pw.mjs admin 重置
INSERT INTO users (id, case_id, role, username, salt, pw_hash, created_at, status)
VALUES ('u-admin', NULL, 'admin', 'admin', '9f2c7a41d3b85e60af17c4b9e2d85361',
        '10587e0e52bb66f891c625867874b1f204844e00a26c4a12af03512388b68327', '2026-01-01T00:00:00Z', 'active');
