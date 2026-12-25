/**
 * 白事账务系统 · Cloudflare Worker
 * D1: 账务数据   R2: 发票照片
 */
const enc = new TextEncoder();
const nowIso = () => new Date().toISOString();
const todayIso = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

/* ---------------- 基础工具 ---------------- */
const J = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (o, status = 200, extra = {}) =>
  new Response(JSON.stringify(o), { status, headers: { ...J, ...extra } });
const bad = (msg, code = 400) => json({ error: msg }, code);
const ok = (o = {}) => json({ ok: true, ...o });

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => {
  const a = new Uint8Array(h.length / 2);
  for (let i = 0; i < a.length; i++) a[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return a;
};
const randHex = (n) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return hex(a);
};

async function hashPw(pw, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: unhex(saltHex), iterations: 10000, hash: 'SHA-256' },
    key,
    256
  );
  return hex(bits);
}

function getCookie(req, name) {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}
function setCookie(name, value, maxAge = 2592000, secure = false) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${
    secure ? '; Secure' : ''
  }`;
}

const yuan = (v) => Math.round((Number(v) || 0) * 100);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randCode(n) {
  let s = '';
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  for (let i = 0; i < n; i++) s += CODE_CHARS[a[i] % CODE_CHARS.length];
  return s;
}

async function audit(env, caseId, userId, action, detail = '') {
  await env.DB.prepare('INSERT INTO audit (id,case_id,user_id,action,detail,created_at) VALUES (?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), caseId, userId, action, detail, nowIso())
    .run();
}

/** 生成一条待家属确认的审批；同一类型+对象已有待办则拦截 */
async function submitApproval(env, c, user, type, refId, payload) {
  const dup = await env.DB.prepare(
    "SELECT id FROM approvals WHERE case_id=? AND type=? AND ref_id=? AND status='pending'"
  ).bind(c.id, type, refId).first();
  if (dup) return bad('已有一笔修改在等家属确认，请先处理');
  await env.DB.prepare(
    'INSERT INTO approvals (id,case_id,type,ref_id,payload,status,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?)'
  ).bind(crypto.randomUUID(), c.id, type, refId, JSON.stringify(payload), 'pending', user.id, nowIso()).run();
  return ok({ pending: true });
}

/* ---------------- 鉴权 ---------------- */
async function currentUser(req, env) {
  const sid = getCookie(req, 'sid');
  if (!sid) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.case_id, u.role, u.username, u.status, s.id AS sid, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ?`
  )
    .bind(sid, nowIso())
    .first();
  if (!row || row.status !== 'active') return null;
  return row;
}

/**
 * 删掉一条「支出-照片」引用；只有这张图不再被任何支出引用时，才真删 R2 文件。
 * （同一张小票会贴到多笔支出上，不能一删就没了）
 */
async function dropFileRef(env, caseId, r2Key, expenseId) {
  if (expenseId) {
    await env.DB.prepare('DELETE FROM expense_files WHERE case_id = ? AND expense_id = ? AND r2_key = ?')
      .bind(caseId, expenseId, r2Key)
      .run();
  } else {
    await env.DB.prepare('DELETE FROM expense_files WHERE case_id = ? AND r2_key = ?').bind(caseId, r2Key).run();
  }
  const still = await env.DB.prepare('SELECT COUNT(*) AS n FROM expense_files WHERE case_id = ? AND r2_key = ?')
    .bind(caseId, r2Key)
    .first();
  if ((Number(still?.n) || 0) === 0 && String(r2Key).startsWith(`c${caseId}/`)) {
    await env.BUCKET.delete(r2Key).catch(() => {});
  }
}

/* 公共试用账本的事件码：这个案件里的数据是演示数据，账号不许改密码/删案件 */
const demoCode = (env) => String(env.DEMO_CASE_CODE || 'BRFFZ').trim().toUpperCase();
const isDemoCase = (env, code) => String(code || '').trim().toUpperCase() === demoCode(env);

async function loadCase(env, caseId) {
  if (!caseId) return null;
  return env.DB.prepare('SELECT * FROM cases WHERE id = ?').bind(caseId).first();
}

/**
 * 香烟领取审批需要的两列，缺了就自动补上（老库不用手动跑 SQL 也不会报错）。
 * 只查一次表结构，之后走内存标记。
 */
let cigSchemaReady = false;
async function ensureCigSchema(env) {
  if (cigSchemaReady) return;
  try {
    const { results: caseCols } = await env.DB.prepare("SELECT name FROM pragma_table_info('cases')").all();
    if (!caseCols.some((r) => r.name === 'cig_approval')) {
      await env.DB.prepare('ALTER TABLE cases ADD COLUMN cig_approval INTEGER NOT NULL DEFAULT 1').run();
    }
    const { results: logCols } = await env.DB.prepare("SELECT name FROM pragma_table_info('cigarette_logs')").all();
    if (!logCols.some((r) => r.name === 'status')) {
      await env.DB.prepare("ALTER TABLE cigarette_logs ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'").run();
    }
    const { results: cigCols } = await env.DB.prepare("SELECT name FROM pragma_table_info('cigarettes')").all();
    if (!cigCols.some((r) => r.name === 'buyer')) {
      await env.DB.prepare("ALTER TABLE cigarettes ADD COLUMN buyer TEXT").run();
    }
    cigSchemaReady = true;
  } catch (e) {
    // 并发或权限问题：下次请求还会再试，不影响已支持的逻辑
  }
}

/** 分摊人（共同操办白事、参与垫资与平分的兄弟/子女等）表，老库缺了自动补建 */
let partnerSchemaReady = false;
async function ensurePartnerSchema(env) {
  if (partnerSchemaReady) return;
  try {
    const { results } = await env.DB.prepare("SELECT name FROM pragma_table_info('partners')").all();
    if (!results.length) {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS partners (
           id TEXT PRIMARY KEY, case_id TEXT NOT NULL, name TEXT NOT NULL,
           sort INTEGER NOT NULL DEFAULT 0, note TEXT, created_by TEXT, created_at TEXT NOT NULL
         )`
      ).run();
    }
    const { results: cResults } = await env.DB.prepare("SELECT name FROM pragma_table_info('partner_contributions')").all();
    if (!cResults.length) {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS partner_contributions (
           id TEXT PRIMARY KEY, case_id TEXT NOT NULL, partner_id TEXT NOT NULL,
           amount_cents INTEGER NOT NULL DEFAULT 0, note TEXT, entry_date TEXT NOT NULL,
           created_by TEXT, created_at TEXT NOT NULL
         )`
      ).run();
    }
    partnerSchemaReady = true;
  } catch (e) {
    // 下次请求再试
  }
}

/** 该日是否已被家属确认（锁定） */
async function dayLocked(env, caseId, day) {
  const r = await env.DB.prepare(
    "SELECT id, status FROM day_settlements WHERE case_id = ? AND day = ? AND status = 'confirmed'"
  )
    .bind(caseId, day)
    .first();
  return !!r;
}

async function assertDayWritable(env, caseId, day) {
  if (await dayLocked(env, caseId, day)) {
    throw new HttpError(`该日（${day}）已由家属核算确认并锁定，修改需先申请解锁`, 403);
  }
}

class HttpError extends Error {
  constructor(msg, status = 400) {
    super(msg);
    this.status = status;
  }
}

/* ---------------- 统计 ---------------- */
async function caseStats(env, c) {
  const caseId = c.id;
  const inc = await env.DB.prepare(
    `SELECT COALESCE(SUM(total_cents),0) AS s, COUNT(*) AS n,
            COALESCE(SUM(wreath_cents),0) AS wreath,
            COALESCE(SUM(CASE WHEN pay_method='cash' THEN total_cents ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN pay_method<>'cash' THEN total_cents ELSE 0 END),0) AS online,
            COALESCE(SUM(packet_count),0) AS packets,
            COALESCE(SUM(CASE WHEN wreath_flag=1 THEN wreath_count ELSE 0 END),0) AS wreath_n,
            COUNT(CASE WHEN wreath_flag=1 THEN 1 END) AS wreath_people
     FROM gifts WHERE case_id = ? AND status = 'normal'`
  )
    .bind(caseId)
    .first();

  const exp = await env.DB.prepare(
    `SELECT COALESCE(SUM(total_cents),0) AS s, COUNT(*) AS n,
            COALESCE(SUM(CASE WHEN pay_method='cash' THEN total_cents ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN pay_method<>'cash' THEN total_cents ELSE 0 END),0) AS online,
            COALESCE(SUM(CASE WHEN pay_method='credit' THEN total_cents ELSE 0 END),0) AS credit
     FROM expenses WHERE case_id = ? AND status = 'normal'`
  )
    .bind(caseId)
    .first();

  const pendingExp = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM expenses WHERE case_id = ? AND status = 'pending'"
  )
    .bind(caseId)
    .first();

  const pendingAppr = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM approvals WHERE case_id = ? AND status = 'pending'"
  )
    .bind(caseId)
    .first();

  const pendingDays = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM day_settlements WHERE case_id = ? AND status = 'submitted'"
  )
    .bind(caseId)
    .first();

  const rpUnit = c.rp_unit_cents || 0;
  const rpTotal = c.rp_count || 0;
  // 回礼红包（随礼里勾选的那些）：按「单个红包金额 × 已发个数」计入支出
  const giftPackets = inc.packets || 0;
  const rpMoney = giftPackets * rpUnit;

  return {
    income_cents: inc.s,
    income_count: inc.n,
    income_wreath: inc.wreath || 0,
    income_net: inc.s - (inc.wreath || 0),
    income_cash: inc.cash,
    income_online: inc.online,
    expense_cents: exp.s + rpMoney,
    expense_count: exp.n,
    expense_purchase: exp.s,
    expense_rp: rpMoney,
    expense_cash: exp.cash + rpMoney,
    expense_online: exp.online,
    expense_credit: exp.credit,
    cash_balance: inc.cash - exp.cash - rpMoney,
    online_balance: inc.online - exp.online,
    net_balance: inc.s - exp.s - rpMoney,
    wreath_count: inc.wreath_n || 0,
    wreath_people: inc.wreath_people || 0,
    // 回礼红包（随礼里勾选的那些）与单独发放是两套数据，分开算
    packets_sent: giftPackets,
    packets_from_gifts: giftPackets,
    packets_total: rpTotal,
    packets_left: Math.max(0, rpTotal - giftPackets),
    rp_gift_money: rpMoney,
    rp_count: rpTotal,
    rp_unit_cents: rpUnit,
    pending_expenses: pendingExp.n,
    pending_approvals: pendingAppr.n,
    pending_days: pendingDays.n,
  };
}

/* ---------------- 分摊结算 ---------------- */
/**
 * 共同操办白事的分摊结算：
 * - 礼金 G = 正常礼金合计；支出 E = 正常采购支出 + 回礼红包（个数 × 单个金额）
 * - 垫付 Pᵢ = 采购人等于该分摊人的正常支出合计（待审批/驳回/作废不计）
 * - 结余 S = G − E：盈利时先还垫付、结余平分；亏损时缺口平摊，垫付扣减后多退少补
 * - 采购人留空或不在名单内的支出，单列「未标注分摊人」，不计入任何一人垫付
 */
async function partnerSettlement(env, c) {
  const caseId = c.id;
  await ensurePartnerSchema(env);
  const partners = (
    await env.DB.prepare('SELECT * FROM partners WHERE case_id = ? ORDER BY sort ASC, created_at ASC')
      .bind(caseId)
      .all()
  ).results;

  const inc = await env.DB.prepare(
    `SELECT COALESCE(SUM(total_cents),0) s FROM gifts WHERE case_id = ? AND status = 'normal'`
  ).bind(caseId).first();
  const expAgg = await env.DB.prepare(
    `SELECT COALESCE(SUM(total_cents),0) s, COUNT(*) n FROM expenses WHERE case_id = ? AND status = 'normal'`
  ).bind(caseId).first();
  const pktRow = await env.DB.prepare(
    `SELECT COALESCE(SUM(packet_count),0) p FROM gifts WHERE case_id = ? AND status = 'normal'`
  ).bind(caseId).first();
  const rpMoney = (Number(pktRow?.p) || 0) * (Number(c.rp_unit_cents) || 0);

  const G = Number(inc?.s) || 0;
  const E = (Number(expAgg?.s) || 0) + rpMoney;

  const contribRows = (
    await env.DB.prepare(
      `SELECT id, partner_id, amount_cents, note, entry_date FROM partner_contributions
       WHERE case_id = ? ORDER BY entry_date ASC, created_at ASC`
    ).bind(caseId).all()
  ).results;

  const cMap = {};
  for (const r of contribRows) {
    cMap[r.partner_id] = cMap[r.partner_id] || [];
    cMap[r.partner_id].push({
      id: r.id,
      amount_cents: Number(r.amount_cents) || 0,
      note: r.note || '',
      entry_date: r.entry_date || '',
    });
  }

  const n = partners.length;
  const S = G - E;
  const items = partners.map((p) => {
    const list = cMap[p.id] || [];
    const pay = list.reduce((s, x) => s + x.amount_cents, 0);
    return {
      id: p.id,
      name: p.name,
      note: p.note || '',
      pay_cents: pay,
      contribution_count: list.length,
      contributions: list,
      share_cents: 0,
      gap_cents: 0,
      final_cents: 0,
      need_pay: 0,
      kind: 'receive',
    };
  });

  if (n > 0) {
    if (S >= 0) {
      let share = Math.floor(S / n);
      const rem = S - share * n;
      items.forEach((it, i) => {
        const sh = share + (i === 0 ? rem : 0);
        it.share_cents = sh;
        const final = it.pay_cents + sh;
        it.final_cents = final;
        it.kind = final >= 0 ? 'receive' : 'pay';
        it.need_pay = final < 0 ? -final : 0;
      });
    } else {
      const D = -S;
      let gap = Math.floor(D / n);
      const rem = D - gap * n;
      items.forEach((it, i) => {
        const gp = gap + (i === 0 ? rem : 0);
        it.gap_cents = gp;
        const final = it.pay_cents - gp;
        it.final_cents = Math.max(0, final);
        it.need_pay = final < 0 ? -final : 0;
        it.kind = final < 0 ? 'pay' : 'receive';
      });
    }
  }

  return {
    income_cents: G,
    expense_cents: E,
    rp_money: rpMoney,
    net_cents: S,
    partner_count: n,
    per_expense_cents: n > 0 ? Math.floor(E / n) : 0,
    items,
    status: S >= 0 ? 'profit' : 'loss',
  };
}

/* ---------------- 路由 ---------------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (!p.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    try {
      return await route(request, env, url);
    } catch (e) {
      if (e instanceof HttpError) return bad(e.message, e.status);
      return json({ error: '服务器错误: ' + (e.message || e) }, 500);
    }
  },
};

async function route(request, env, url) {
  const p = url.pathname;
  const m = request.method;
  const body = async () => {
    try {
      return await request.json();
    } catch {
      return {};
    }
  };
  const secure = url.protocol === 'https:';

  /* ===== 公开接口 ===== */
  if (p === '/api/login' && m === 'POST') {
    const { username = '', password = '', admin_key = '' } = await body();
    const u = await env.DB.prepare('SELECT * FROM users WHERE username = ?')
      .bind(String(username).trim())
      .first();
    if (!u) return bad('账号或密码错误', 401);
    if (u.status !== 'active') return bad('该账号已停用，请联系系统管理员', 403);
    const h = await hashPw(String(password), u.salt);
    if (h !== u.pw_hash) return bad('账号或密码错误', 401);

    // 管理员账号默认关闭公网入口：必须在环境变量里配 ADMIN_KEY，并用 域名/?k=密钥 打开
    if (u.role === 'admin') {
      const needKey = String(env.ADMIN_KEY || '').trim();
      const gotKey = String(admin_key || '').trim();
      if (!needKey || !gotKey || gotKey !== needKey) return bad('账号或密码错误', 401);
    }

    const token = randHex(24);
    const expires = new Date(Date.now() + 30 * 864e5).toISOString();
    await env.DB.prepare(
      'INSERT INTO sessions (id,user_id,token,ua,created_at,expires_at) VALUES (?,?,?,?,?,?)'
    )
      .bind(crypto.randomUUID(), u.id, token, (request.headers.get('user-agent') || '').slice(0, 180), nowIso(), expires)
      .run();

    return json({ ok: true, role: u.role }, 200, { 'set-cookie': setCookie('sid', token, 2592000, secure) });
  }

  if (p === '/api/invite-check' && m === 'GET') {
    const code = (url.searchParams.get('code') || '').trim().toUpperCase();
    const inv = await env.DB.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first();
    if (!inv) return bad('推荐码不存在，请向系统管理员索取', 404);
    if (inv.used_case_id) return bad('该推荐码已被使用', 400);
    if (inv.expires_at && inv.expires_at < nowIso()) return bad('该推荐码已过期', 400);
    return ok({ code });
  }

  if (p === '/api/register' && m === 'POST') {
    const b = await body();
    const code = String(b.invite_code || '').trim().toUpperCase();
    const inv = await env.DB.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first();
    if (!inv) return bad('推荐码无效', 400);
    if (inv.used_case_id) return bad('该推荐码已被使用', 400);
    if (inv.expires_at && inv.expires_at < nowIso()) return bad('该推荐码已过期', 400);

    const deceased = String(b.deceased_name || '').trim();
    if (!deceased) return bad('请填写逝者姓名');
    if (deceased.length > 30) return bad('姓名过长');

    const caseId = crypto.randomUUID();
    let caseCode = 'B' + randCode(4);
    let dup = await env.DB.prepare('SELECT id FROM cases WHERE code = ?').bind(caseCode).first();
    while (dup) {
      caseCode = 'B' + randCode(4);
      dup = await env.DB.prepare('SELECT id FROM cases WHERE code = ?').bind(caseCode).first();
    }

    const jz = `JZ-${caseCode}-01`;
    const js = `JS-${caseCode}-01`;
    const threshold = yuan(b.threshold);

    const stmts = [
      env.DB.prepare(
        `INSERT INTO cases (id,code,deceased_name,contact,start_date,status,threshold_cents,created_at)
         VALUES (?,?,?,?,?,'active',?,?)`
      ).bind(caseId, caseCode, deceased, String(b.contact || '').slice(0, 30), String(b.start_date || ''), threshold, nowIso()),
    ];

    for (const [uname, role] of [[jz, 'bookkeeper'], [js, 'family']]) {
      const salt = randHex(16);
      const h = await hashPw(uname, salt);
      stmts.push(
        env.DB.prepare(
          'INSERT INTO users (id,case_id,role,username,salt,pw_hash,created_at,status) VALUES (?,?,?,?,?,?,?,?)'
        ).bind(crypto.randomUUID(), caseId, role, uname, salt, h, nowIso(), 'active')
      );
    }
    stmts.push(
      env.DB.prepare('UPDATE invites SET used_at = ?, used_case_id = ? WHERE id = ?').bind(nowIso(), caseId, inv.id)
    );
    await env.DB.batch(stmts);

    return ok({
      case_code: caseCode,
      deceased_name: deceased,
      accounts: [
        { role: 'bookkeeper', label: '记账人', username: jz, password: jz },
        { role: 'family', label: '家属', username: js, password: js },
      ],
    });
  }

  /* ===== 以下均需登录 ===== */
  const user = await currentUser(request, env);
  if (!user) {
    // 首页探活：未登录返回 200 + user:null，避免控制台刷 401
    if (p === '/api/me') return ok({ user: null });
    return bad('未登录或登录已过期', 401);
  }

  if (p === '/api/logout' && m === 'POST') {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(user.sid).run();
    return json({ ok: true }, 200, { 'set-cookie': setCookie('sid', '', 0, secure) });
  }

  if (p === '/api/me' && m === 'GET') {
    await ensureCigSchema(env);
    if (user.role === 'admin') return ok({ user: { role: 'admin', username: user.username, demo: false } });
    const c = await loadCase(env, user.case_id);
    if (!c) return bad('案件不存在', 404);
    return ok({
      user: { role: user.role, username: user.username, case_id: c.id, demo: isDemoCase(env, c.code) },
      case: {
        id: c.id,
        code: c.code,
        deceased_name: c.deceased_name,
        contact: c.contact,
        start_date: c.start_date,
        status: c.status,
        threshold_cents: c.threshold_cents,
        cig_approval: c.cig_approval,
        rp_count: c.rp_count,
        rp_unit_cents: c.rp_unit_cents,
      },
    });
  }

  if (p === '/api/change-password' && m === 'POST') {
    const b = await body();
    const myCase = await loadCase(env, user.case_id);
    if (myCase && isDemoCase(env, myCase.code)) {
      return bad('这是公共试用账号，密码统一由管理员维护，正式开通后即可自行修改');
    }
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    const h = await hashPw(String(b.old_password || ''), u.salt);
    if (h !== u.pw_hash) return bad('原密码不正确', 403);
    const np = String(b.new_password || '');
    if (np.length < 6) return bad('新密码至少 6 位');
    if (np === u.username) return bad('新密码不能与账号相同');
    const salt = randHex(16);
    const nh = await hashPw(np, salt);
    await env.DB.prepare('UPDATE users SET salt = ?, pw_hash = ? WHERE id = ?').bind(salt, nh, user.id).run();
    // 其它设备上的旧会话失效，当前这台保留
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(user.id, user.sid).run();
    await audit(env, user.case_id, user.id, 'password.change', '');
    return ok();
  }

  /* ===== 管理员 ===== */
  if (p.startsWith('/api/admin/')) {
    if (user.role !== 'admin') return bad('无权限', 403);

    if (p === '/api/admin/invites' && m === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT i.*, c.code AS case_code, c.deceased_name FROM invites i
         LEFT JOIN cases c ON c.id = i.used_case_id ORDER BY i.created_at DESC LIMIT 200`
      ).all();
      return ok({ items: results });
    }
    if (p === '/api/admin/invites' && m === 'POST') {
      const b = await body();
      const days = Math.max(1, Math.min(365, Number(b.expires_days) || 30));
      const code = randCode(8);
      const expires = new Date(Date.now() + days * 864e5).toISOString();
      await env.DB.prepare(
        'INSERT INTO invites (id,code,created_by,created_at,expires_at) VALUES (?,?,?,?,?)'
      ).bind(crypto.randomUUID(), code, user.id, nowIso(), expires).run();
      await audit(env, null, user.id, 'invite.create', code);
      return ok({ code, expires_at: expires });
    }
    if (p === '/api/admin/cases' && m === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT c.id, c.code, c.deceased_name, c.contact, c.start_date, c.status,
                c.created_at, c.delete_requested_at,
                (SELECT COUNT(*) FROM expenses e WHERE e.case_id = c.id) AS expense_rows,
                (SELECT COUNT(*) FROM gifts g WHERE g.case_id = c.id) AS gift_rows,
                (SELECT COUNT(*) FROM expense_files f WHERE f.case_id = c.id) AS file_rows
         FROM cases c ORDER BY c.created_at DESC LIMIT 200`
      ).all();
      for (const r of results) {
        const { results: us } = await env.DB.prepare(
          'SELECT username, role, status FROM users WHERE case_id = ? ORDER BY role'
        ).bind(r.id).all();
        r.users = us;
      }
      return ok({ items: results });
    }
    if (p.match(/^\/api\/admin\/cases\/[^/]+\/status$/) && m === 'POST') {
      const id = p.split('/')[4];
      const b = await body();
      const st = b.status === 'closed' ? 'closed' : 'active';
      await env.DB.prepare('UPDATE cases SET status = ? WHERE id = ?').bind(st, id).run();
      await env.DB.prepare("UPDATE users SET status = ? WHERE case_id = ? AND role <> 'admin'")
        .bind(st === 'closed' ? 'disabled' : 'active', id)
        .run();
      return ok();
    }
    if (p.match(/^\/api\/admin\/cases\/[^/]+\/reset-passwords$/) && m === 'POST') {
      const id = p.split('/')[4];
      const { results } = await env.DB.prepare('SELECT id, username FROM users WHERE case_id = ?').bind(id).all();
      if (!results.length) return bad('案件不存在', 404);
      const stmts = [];
      for (const u of results) {
        const salt = randHex(16);
        const h = await hashPw(u.username, salt);
        stmts.push(env.DB.prepare('UPDATE users SET salt = ?, pw_hash = ?, status = ? WHERE id = ?').bind(salt, h, 'active', u.id));
      }
      stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE case_id = ?)').bind(id));
      await env.DB.batch(stmts);
      await audit(env, id, user.id, 'admin.reset_password', String(results.length));
      return ok({ count: results.length });
    }
    if (p === '/api/admin/stats' && m === 'GET') {
      const a = await env.DB.prepare('SELECT COUNT(*) n FROM cases').first();
      const b2 = await env.DB.prepare("SELECT COUNT(*) n FROM cases WHERE status = 'active'").first();
      const c2 = await env.DB.prepare("SELECT COUNT(*) n FROM invites WHERE used_case_id IS NULL").first();
      return ok({ cases: a.n, active: b2.n, available_invites: c2.n });
    }
    return bad('接口不存在', 404);
  }

  /* ===== 案件内（记账人 / 家属）===== */
  const c = await loadCase(env, user.case_id);
  if (!c) return bad('案件不存在', 404);
  const isWriter = user.role === 'bookkeeper';
  const isFamily = user.role === 'family';

  if (p === '/api/overview' && m === 'GET') {
    await ensureCigSchema(env);
    const stats = await caseStats(env, c);
    const today = todayIso();
    // 今日明细（全部），用于总览「今日支出 / 今日随礼」
    const todayExp = await env.DB.prepare(
      `SELECT id, entry_date, item_name, total_cents, buyer, status FROM expenses
       WHERE case_id = ? AND entry_date = ? ORDER BY created_at DESC LIMIT 200`
    ).bind(c.id, today).all();
    const todayGift = await env.DB.prepare(
      `SELECT g.id, g.entry_date, g.type, g.group_name, g.total_cents, g.status, g.packet_count, g.pay_method,
              g.wreath_flag, g.wreath_count, g.wreath_cents,
              (SELECT name FROM gift_members m WHERE m.gift_id = g.id LIMIT 1) AS first_name,
              (SELECT COUNT(*) FROM gift_members m WHERE m.gift_id = g.id) AS member_count
       FROM gifts g WHERE g.case_id = ? AND g.entry_date = ? ORDER BY g.created_at DESC LIMIT 200`
    ).bind(c.id, today).all();
    // 其它日期：只给按天的笔数与金额，点开再按日期拉明细
    const olderExp = await env.DB.prepare(
      `SELECT entry_date AS day, COUNT(*) AS cnt, SUM(total_cents) AS sum_cents
       FROM expenses WHERE case_id = ? AND entry_date <> ? AND status <> 'void'
       GROUP BY entry_date ORDER BY entry_date DESC LIMIT 40`
    ).bind(c.id, today).all();
    const olderGift = await env.DB.prepare(
      `SELECT entry_date AS day, COUNT(*) AS cnt, SUM(total_cents) AS sum_cents
       FROM gifts WHERE case_id = ? AND entry_date <> ? AND status <> 'void'
       GROUP BY entry_date ORDER BY entry_date DESC LIMIT 40`
    ).bind(c.id, today).all();
    const todoDays = await env.DB.prepare(
      "SELECT day, status FROM day_settlements WHERE case_id = ? AND status IN ('submitted','rejected') ORDER BY day DESC"
    ).bind(c.id).all();
    const todoAppr = await env.DB.prepare(
      "SELECT id, type, payload, requested_at FROM approvals WHERE case_id = ? AND status = 'pending' ORDER BY requested_at DESC"
    ).bind(c.id).all();
    const { results: cigs } = await env.DB.prepare(
      `SELECT g.id, g.name, g.unit, g.qty,
              COALESCE(SUM(CASE WHEN l.status = 'approved' THEN l.qty ELSE 0 END),0) AS used,
              COALESCE(SUM(CASE WHEN l.status = 'pending'  THEN l.qty ELSE 0 END),0) AS waiting
       FROM cigarettes g LEFT JOIN cigarette_logs l ON l.cig_id = g.id
       WHERE g.case_id = ? GROUP BY g.id ORDER BY g.created_at ASC`
    ).bind(c.id).all();
    return ok({
      stats,
      // 余量 = 入库 - 已确认 - 待确认，和「领用」时的可用量保持一致
      cigarettes: cigs.map((x) => ({
        ...x,
        left: Math.max(0, (x.qty || 0) - (x.used || 0) - (x.waiting || 0)),
        left_raw: (x.qty || 0) - (x.used || 0),
      })),
      today,
      today_expenses: todayExp.results,
      today_gifts: todayGift.results,
      older_expense_days: olderExp.results,
      older_gift_days: olderGift.results,
      recent_expenses: todayExp.results,
      recent_gifts: todayGift.results,
      todo_days: todoDays.results,
      todo_approvals: todoAppr.results,
      case: { code: c.code, deceased_name: c.deceased_name, status: c.status, threshold_cents: c.threshold_cents },
    });
  }

  /* ---- 支出 ---- */
  if (p === '/api/expenses' && m === 'GET') {
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    let sql =
      `SELECT e.*, (SELECT COUNT(*) FROM expense_files f WHERE f.expense_id = e.id) AS file_count
       FROM expenses e WHERE e.case_id = ?`;
    const args = [c.id];
    if (from) {
      sql += ' AND e.entry_date >= ?';
      args.push(from);
    }
    if (to) {
      sql += ' AND e.entry_date <= ?';
      args.push(to);
    }
    sql += ' ORDER BY e.entry_date DESC, e.created_at DESC LIMIT 500';
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    return ok({ items: results });
  }

  if (p === '/api/expenses' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const b = await body();
    const day = String(b.entry_date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad('请选择日期');
    const name = String(b.item_name || '').trim();
    if (!name) return bad('请填写物品名称');
    await assertDayWritable(env, c.id, day);

    const qty = b.qty != null && b.qty !== '' ? Number(b.qty) : 1;
    const unitPrice = yuan(b.unit_price);
    const total =
      b.total_cents != null && b.total_cents !== ''
        ? Math.round(Number(b.total_cents))
        : Math.round(qty * unitPrice);
    if (!Number.isFinite(total) || total <= 0) return bad('金额不合法');

    const overThreshold = c.threshold_cents > 0 && total >= c.threshold_cents;
    const status = overThreshold ? 'pending' : 'normal';

    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO expenses (id,case_id,entry_date,category,item_name,unit,qty,unit_price_cents,total_cents,buyer,pay_method,note,status,created_by,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
      .bind(
        id, c.id, day, String(b.category || '其他'), name, String(b.unit || ''),
        qty, unitPrice, total, String(b.buyer || '').slice(0, 20),
        String(b.pay_method || 'cash'), String(b.note || '').slice(0, 300), status, user.id, nowIso()
      )
      .run();

    if (Array.isArray(b.files) && b.files.length) {
      const stmts = b.files.slice(0, 6).map((k) =>
        env.DB.prepare('INSERT INTO expense_files (id,case_id,expense_id,r2_key,created_at) VALUES (?,?,?,?,?)')
          .bind(crypto.randomUUID(), c.id, id, String(k), nowIso())
      );
      await env.DB.batch(stmts);
    }

    if (overThreshold) {
      await env.DB.prepare(
        'INSERT INTO approvals (id,case_id,type,ref_id,payload,status,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?)'
      )
        .bind(crypto.randomUUID(), c.id, 'expense', id, JSON.stringify({ item_name: name, total_cents: total }), 'pending', user.id, nowIso())
        .run();
    }
    await audit(env, c.id, user.id, 'expense.create', `${name} ${total}`);
    return ok({ id, status });
  }

  if (p.match(/^\/api\/expenses\/[^/]+$/) && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const id = p.split('/')[3];
    const e = await env.DB.prepare('SELECT * FROM expenses WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!e) return bad('记录不存在', 404);
    if (e.status === 'void') return bad('该记录已作废');
    await assertDayWritable(env, c.id, e.entry_date);
    const b = await body();
    await assertDayWritable(env, c.id, String(b.entry_date || e.entry_date));

    const qty = b.qty != null ? Number(b.qty) : e.qty;
    const unitPrice = b.unit_price != null ? yuan(b.unit_price) : e.unit_price_cents;
    let total = b.total_cents != null ? Math.round(Number(b.total_cents)) : Math.round(qty * unitPrice);
    if (!Number.isFinite(total) || total <= 0) return bad('金额不合法');
    const status = c.threshold_cents > 0 && total >= c.threshold_cents ? 'pending' : 'normal';

    await env.DB.prepare(
      `UPDATE expenses SET entry_date=?, category=?, item_name=?, unit=?, qty=?, unit_price_cents=?, total_cents=?,
       buyer=?, pay_method=?, note=?, status=?, updated_at=? WHERE id=? AND case_id=?`
    )
      .bind(
        String(b.entry_date || e.entry_date), String(b.category ?? e.category), String(b.item_name ?? e.item_name),
        String(b.unit ?? e.unit), qty, unitPrice, total, String(b.buyer ?? e.buyer),
        String(b.pay_method ?? e.pay_method), String(b.note ?? e.note), status, nowIso(), id, c.id
      )
      .run();
    // 发票照片：按新列表差量同步（列表里没有的连 R2 文件一起删掉）
    if (Array.isArray(b.files)) {
      const want = b.files.map((k) => String(k)).filter(Boolean).slice(0, 6);
      const { results: oldFiles } = await env.DB.prepare(
        'SELECT r2_key FROM expense_files WHERE expense_id = ? AND case_id = ?'
      ).bind(id, c.id).all();
      const oldKeys = oldFiles.map((r) => r.r2_key);
      const toDel = oldKeys.filter((k) => !want.includes(k));
      const toAdd = want.filter((k) => !oldKeys.includes(k));
      for (const k of toDel) await dropFileRef(env, c.id, k, id);
      if (toAdd.length) {
        await env.DB.batch(
          toAdd.map((k) =>
            env.DB.prepare('INSERT INTO expense_files (id,case_id,expense_id,r2_key,created_at) VALUES (?,?,?,?,?)')
              .bind(crypto.randomUUID(), c.id, id, k, nowIso())
          )
        );
      }
    }

    if (status === 'pending') {
      const exist = await env.DB.prepare(
        "SELECT id FROM approvals WHERE case_id=? AND type='expense' AND ref_id=? AND status='pending'"
      ).bind(c.id, id).first();
      if (!exist) {
        await env.DB.prepare(
          'INSERT INTO approvals (id,case_id,type,ref_id,payload,status,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?)'
        ).bind(crypto.randomUUID(), c.id, 'expense', id, JSON.stringify({ total_cents: total }), 'pending', user.id, nowIso()).run();
      }
    }
    await audit(env, c.id, user.id, 'expense.update', id);
    return ok({ status });
  }

  if (p.match(/^\/api\/expenses\/[^/]+\/void$/) && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const id = p.split('/')[3];
    const e = await env.DB.prepare('SELECT * FROM expenses WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!e) return bad('记录不存在', 404);
    await assertDayWritable(env, c.id, e.entry_date);
    const b = await body();
    await env.DB.prepare("UPDATE expenses SET status='void', void_reason=?, updated_at=? WHERE id=?")
      .bind(String(b.reason || '作废'), nowIso(), id).run();
    // 这笔若还在等家属审批，一起结掉，别留一条点不动的申请
    await env.DB.prepare(
      "UPDATE approvals SET status='rejected', decided_at=?, comment='该笔支出已作废' WHERE case_id=? AND type='expense' AND ref_id=? AND status='pending'"
    ).bind(nowIso(), c.id, id).run();
    await audit(env, c.id, user.id, 'expense.void', id);
    return ok();
  }

  if (p.match(/^\/api\/expenses\/[^/]+\/files$/) && m === 'GET') {
    const id = p.split('/')[3];
    const { results } = await env.DB.prepare(
      'SELECT r2_key FROM expense_files WHERE expense_id = ? AND case_id = ?'
    ).bind(id, c.id).all();
    return ok({ items: results.map((r) => r.r2_key) });
  }

  // 给已有支出补照片（一次可补多张；也用于「批量补小票」逐笔追加）
  if (p.match(/^\/api\/expenses\/[^/]+\/files$/) && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const id = p.split('/')[3];
    const e = await env.DB.prepare('SELECT * FROM expenses WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!e) return bad('记录不存在', 404);
    // 补发票照片不改金额，即使当天已确认也允许补
    const b = await body();
    const keys = (Array.isArray(b.keys) ? b.keys : b.key ? [b.key] : []).map((k) => String(k)).filter(Boolean);
    if (!keys.length) return bad('没有收到照片');
    const { results: had } = await env.DB.prepare(
      'SELECT r2_key FROM expense_files WHERE expense_id = ? AND case_id = ?'
    ).bind(id, c.id).all();
    const existKeys = had.map((r) => r.r2_key);
    const room = Math.max(0, 6 - existKeys.length);
    const toAdd = keys.filter((k) => !existKeys.includes(k)).slice(0, room);
    if (!toAdd.length) return bad(room <= 0 ? '这一笔已有 6 张照片了' : '这些照片已经贴在这一笔上了');
    await env.DB.batch(
      toAdd.map((k) =>
        env.DB.prepare('INSERT INTO expense_files (id,case_id,expense_id,r2_key,created_at) VALUES (?,?,?,?,?)')
          .bind(crypto.randomUUID(), c.id, id, k, nowIso())
      )
    );
    await audit(env, c.id, user.id, 'expense.files.add', `${id} +${toAdd.length}`);
    return ok({ added: toAdd.length, total: existKeys.length + toAdd.length });
  }

  // 找回「上传了但没挂到任何一笔上」的照片（比如旧版本补票没保存成功）
  if (p === '/api/files/orphans' && m === 'GET') {
    if (!isWriter) return bad('家属账号为只读', 403);
    let objects = [];
    try {
      const listed = await env.BUCKET.list({ prefix: `c${c.id}/`, limit: 300 });
      objects = listed.objects || [];
    } catch (e) {
      return bad('读取照片存储失败');
    }
    const { results: used } = await env.DB.prepare('SELECT r2_key FROM expense_files WHERE case_id = ?')
      .bind(c.id)
      .all();
    const usedSet = new Set(used.map((r) => r.r2_key));
    const items = objects
      .filter((o) => !usedSet.has(o.key))
      .sort((a, b) => String(b.uploaded || '').localeCompare(String(a.uploaded || '')))
      .slice(0, 60)
      .map((o) => {
        let t = '';
        if (o.uploaded) {
          const d = new Date(o.uploaded);
          if (!isNaN(d.getTime())) {
            const z = new Date(d.getTime() + 8 * 3600 * 1000);
            const p2 = (n) => String(n).padStart(2, '0');
            t = `${z.getUTCFullYear()}-${p2(z.getUTCMonth() + 1)}-${p2(z.getUTCDate())} ${p2(z.getUTCHours())}:${p2(z.getUTCMinutes())}`;
          } else {
            t = String(o.uploaded).slice(0, 16);
          }
        }
        return { key: o.key, uploaded: t };
      });
    return ok({ items });
  }

  // 删除某张已上传的照片（同时删 R2 文件）
  if (p.match(/^\/api\/files\/delete$/) && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const b = await body();
    const keys = (Array.isArray(b.keys) ? b.keys : b.key ? [b.key] : [])
      .map((k) => String(k))
      .filter((k) => k.startsWith(`c${c.id}/`));
    if (!keys.length) return bad('没有可删除的照片');
    for (const k of keys) await dropFileRef(env, c.id, k, b.expense_id || null);
    return ok({ deleted: keys.length });
  }

  /* ---- 收入（随礼） ---- */
  if (p === '/api/gifts' && m === 'GET') {
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    let sql = 'SELECT * FROM gifts WHERE case_id = ?';
    const args = [c.id];
    if (from) { sql += ' AND entry_date >= ?'; args.push(from); }
    if (to) { sql += ' AND entry_date <= ?'; args.push(to); }
    sql += ' ORDER BY entry_date DESC, created_at DESC LIMIT 800';
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    const ids = results.map((r) => r.id);
    let members = [];
    if (ids.length) {
      const ph = ids.map(() => '?').join(',');
      const r2 = await env.DB.prepare(
        `SELECT gift_id, name, amount_cents FROM gift_members WHERE gift_id IN (${ph})`
      ).bind(...ids).all();
      members = r2.results;
    }
    const byGift = {};
    for (const mm of members) (byGift[mm.gift_id] ||= []).push(mm);
    for (const g of results) g.members = byGift[g.id] || [];
    return ok({ items: results });
  }

  if (p === '/api/gifts' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const b = await body();
    const day = String(b.entry_date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad('请选择日期');
    await assertDayWritable(env, c.id, day);

    const type = b.type === 'group' ? 'group' : 'individual';
    const groupName = String(b.group_name || '').trim();
    if (type === 'group' && !groupName) return bad('单位随礼请填写单位/团体名称');

    const members = (Array.isArray(b.members) ? b.members : [])
      .map((x) => ({ name: String(x.name || '').trim(), amount: Math.round(Number(x.amount_cents) || 0) }))
      .filter((x) => x.name || x.amount);
    if (!members.length) return bad('请至少填写一位随礼人');

    const mode = b.amount_mode === 'total' ? 'total' : 'each';
    const sumMembers = members.reduce((s, x) => s + x.amount, 0);
    const total = mode === 'total' ? Math.max(0, Math.round(Number(b.total_cents) || 0)) : sumMembers;
    const wmFlag = b.wreath_money_flag ? 1 : Number(b.wreath_cents) > 0 ? 1 : 0;
    const wreath = wmFlag ? Math.max(0, Math.round(Number(b.wreath_cents) || 0)) : 0;
    const wreathFlag = b.wreath_flag ? 1 : 0;
    const wreathCount = wreathFlag ? Math.max(1, Math.min(999, Number(b.wreath_count) || 1)) : 0;
    if (total <= 0 && wreath <= 0) return bad('请填写礼金金额');

    const giftId = crypto.randomUUID();
    let packets = Math.max(0, Math.min(999, Number(b.packet_count) || 0));
    // 红包库存校验：已发只统计正常记录。不足/总数未设时不拒收礼金，
    // 这笔按「未回红包」入账（packet_count=0），后续补设总数/补发再编辑补勾。
    const rpTotal = Number(c.rp_count) || 0;
    if (rpTotal <= 0) {
      packets = 0;
    } else if (packets > 0) {
      const sentRow = await env.DB.prepare(
        "SELECT COALESCE(SUM(packet_count),0) AS s FROM gifts WHERE case_id = ? AND status = 'normal'"
      ).bind(c.id).first();
      const left = Math.max(0, rpTotal - (Number(sentRow.s) || 0));
      if (packets > left) packets = 0;
    }
    const stmts = [
      env.DB.prepare(
        `INSERT INTO gifts (id,case_id,entry_date,type,group_name,pay_method,packet_count,note,total_cents,wreath_cents,wreath_flag,wreath_count,wreath_money_flag,amount_mode,status,created_by,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'normal',?,?)`
      ).bind(giftId, c.id, day, type, groupName, String(b.pay_method || 'cash'), packets, String(b.note || '').slice(0, 300), total, wreath, wreathFlag, wreathCount, wmFlag, mode, user.id, nowIso()),
      ...members.map((x) =>
        env.DB.prepare('INSERT INTO gift_members (id,case_id,gift_id,name,amount_cents) VALUES (?,?,?,?,?)')
          .bind(crypto.randomUUID(), c.id, giftId, x.name || '（未署名）', x.amount)
      ),
    ];
    await env.DB.batch(stmts);
    await audit(env, c.id, user.id, 'gift.create', `${groupName || members[0].name} ${total}`);
    return ok({ id: giftId, total_cents: total });
  }

  if (p.match(/^\/api\/gifts\/[^/]+$/) && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const id = p.split('/')[3];
    const g = await env.DB.prepare('SELECT * FROM gifts WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!g) return bad('记录不存在', 404);
    if (g.status === 'void') return bad('该记录已作废');
    await assertDayWritable(env, c.id, g.entry_date);
    const b = await body();
    const members = (Array.isArray(b.members) ? b.members : [])
      .map((x) => ({ name: String(x.name || '').trim(), amount: Math.round(Number(x.amount_cents) || 0) }))
      .filter((x) => x.name || x.amount);
    if (!members.length) return bad('请至少填写一位随礼人');
    const mode = b.amount_mode === 'total' ? 'total' : b.amount_mode === 'each' ? 'each' : (g.amount_mode || 'each');
    const sumMembers = members.reduce((s, x) => s + x.amount, 0);
    const total = mode === 'total' ? Math.max(0, Math.round(Number(b.total_cents ?? g.total_cents) || 0)) : sumMembers;
    const wmFlag = (b.wreath_money_flag ?? g.wreath_money_flag) ? 1 : 0;
    const wreath = wmFlag ? Math.max(0, Math.round(Number(b.wreath_cents ?? g.wreath_cents) || 0)) : 0;
    const wreathFlag = (b.wreath_flag ?? g.wreath_flag) ? 1 : 0;
    const wreathCount = wreathFlag ? Math.max(1, Math.min(999, Number(b.wreath_count ?? g.wreath_count) || 1)) : 0;
    if (total <= 0 && wreath <= 0) return bad('请填写礼金金额');
    const oldPackets = Number(g.packet_count) || 0;
    let newPackets = Math.max(0, Math.min(999, Number(b.packet_count) || 0));
    // 红包库存校验：编辑时先把这笔原来已发的个数退回再比对。
    // 总数未设（0）：不新增回红包，编辑保留该笔原有个数，避免误清历史；
    // 不足时不拒收，这笔按「未回红包」入账（newPackets=0），后续补发再补勾。
    const rpTotal = Number(c.rp_count) || 0;
    if (rpTotal <= 0) {
      newPackets = oldPackets;
    } else if (newPackets > 0) {
      const sentRow = await env.DB.prepare(
        "SELECT COALESCE(SUM(packet_count),0) AS s FROM gifts WHERE case_id = ? AND status = 'normal'"
      ).bind(c.id).first();
      const left = Math.max(0, rpTotal - ((Number(sentRow.s) || 0) - oldPackets));
      if (newPackets > left) newPackets = 0;
    }
    const day = String(b.entry_date || g.entry_date);
    await assertDayWritable(env, c.id, day);
    const stmts = [
      env.DB.prepare(
        `UPDATE gifts SET entry_date=?, type=?, group_name=?, pay_method=?, packet_count=?, note=?, total_cents=?, wreath_cents=?, wreath_flag=?, wreath_count=?, wreath_money_flag=?, amount_mode=? WHERE id=? AND case_id=?`
      ).bind(day, b.type === 'group' ? 'group' : 'individual', String(b.group_name || ''), String(b.pay_method ?? g.pay_method), newPackets, String(b.note ?? g.note), total, wreath, wreathFlag, wreathCount, wmFlag, mode, id, c.id),
      env.DB.prepare('DELETE FROM gift_members WHERE gift_id = ?').bind(id),
      ...members.map((x) =>
        env.DB.prepare('INSERT INTO gift_members (id,case_id,gift_id,name,amount_cents) VALUES (?,?,?,?,?)')
          .bind(crypto.randomUUID(), c.id, id, x.name || '（未署名）', x.amount)
      ),
    ];
    await env.DB.batch(stmts);
    await audit(env, c.id, user.id, 'gift.update', id);
    return ok({ total_cents: total });
  }

  if (p.match(/^\/api\/gifts\/[^/]+\/void$/) && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const id = p.split('/')[3];
    const g = await env.DB.prepare('SELECT * FROM gifts WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!g) return bad('记录不存在', 404);
    await assertDayWritable(env, c.id, g.entry_date);
    await env.DB.prepare("UPDATE gifts SET status='void' WHERE id=?").bind(id).run();
    await audit(env, c.id, user.id, 'gift.void', id);
    return ok();
  }

  /* ---- 分摊人 / 分摊结算 ---- */
  if (p === '/api/partners' && m === 'GET') {
    await ensurePartnerSchema(env);
    const settlement = await partnerSettlement(env, c);
    return ok({ items: settlement.items, settlement });
  }

  if (p === '/api/partners' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    await ensurePartnerSchema(env);
    const b = await body();
    const name = String(b.name || '').trim().slice(0, 20);
    if (!name) return bad('请填写分摊人姓名');
    const dup = await env.DB.prepare('SELECT id FROM partners WHERE case_id = ? AND name = ?')
      .bind(c.id, name).first();
    if (dup) return bad('这个分摊人已经在名单里了');
    const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort),0) AS m FROM partners WHERE case_id = ?')
      .bind(c.id).first();
    const id = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO partners (id,case_id,name,sort,note,created_by,created_at) VALUES (?,?,?,?,?,?,?)'
    ).bind(id, c.id, name, Number(maxRow?.m) || 0, String(b.note || '').slice(0, 60), user.id, nowIso()).run();
    await audit(env, c.id, user.id, 'partner.create', name);
    return ok({ id });
  }

  if (p.match(/^\/api\/partners\/[^/]+$/) && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    await ensurePartnerSchema(env);
    const id = p.split('/')[3];
    const row = await env.DB.prepare('SELECT * FROM partners WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!row) return bad('分摊人不存在', 404);
    const b = await body();
    const name = String(b.name || row.name).trim().slice(0, 20);
    if (!name) return bad('请填写分摊人姓名');
    const note = String((b.note ?? row.note) || '').slice(0, 60);
    const dup = await env.DB.prepare('SELECT id FROM partners WHERE case_id = ? AND name = ? AND id <> ?')
      .bind(c.id, name, id).first();
    if (dup) return bad('这个分摊人已经在名单里了');
    return submitApproval(env, c, user, 'partner_edit', id, {
      before: { name: row.name, note: row.note || '' },
      after: { name, note },
    });
  }

  if (p.match(/^\/api\/partners\/[^/]+$/) && m === 'DELETE') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    await ensurePartnerSchema(env);
    const id = p.split('/')[3];
    const row = await env.DB.prepare('SELECT * FROM partners WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!row) return bad('分摊人不存在', 404);
    return submitApproval(env, c, user, 'partner_delete', id, {
      name: row.name, note: row.note || '',
    });
  }

  const contribMatch = p.match(/^\/api\/partners\/([^/]+)\/contributions(?:\/([^/]+))?$/);

  if (contribMatch && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    await ensurePartnerSchema(env);
    const pid = contribMatch[1];
    const partner = await env.DB.prepare('SELECT * FROM partners WHERE id = ? AND case_id = ?').bind(pid, c.id).first();
    if (!partner) return bad('分摊人不存在', 404);
    const b = await body();
    const amount = Math.round(Number(b.amount_cents) || 0);
    if (amount <= 0) return bad('请填写出资金额');
    const day = String(b.entry_date || todayIso());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad('请选择出资日期');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO partner_contributions (id,case_id,partner_id,amount_cents,note,entry_date,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(id, c.id, pid, amount, String(b.note || '').slice(0, 60), day, user.id, nowIso()).run();
    await audit(env, c.id, user.id, 'partner.contribution', `${partner.name} ${amount}`);
    return ok({ id });
  }

  if (contribMatch && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    await ensurePartnerSchema(env);
    const cid = contribMatch[2];
    if (!cid) return bad('出资记录不存在', 404);
    const row = await env.DB.prepare('SELECT * FROM partner_contributions WHERE id = ? AND case_id = ?').bind(cid, c.id).first();
    if (!row) return bad('出资记录不存在', 404);
    const b = await body();
    const amount = Math.round(Number(b.amount_cents ?? row.amount_cents) || 0);
    if (amount <= 0) return bad('请填写出资金额');
    const day = String(b.entry_date || row.entry_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad('请选择出资日期');
    const note = String((b.note ?? row.note) || '').slice(0, 60);
    const pn = await env.DB.prepare('SELECT name FROM partners WHERE id = ? AND case_id = ?').bind(row.partner_id, c.id).first();
    return submitApproval(env, c, user, 'contrib_edit', cid, {
      partner_id: row.partner_id, partner_name: pn?.name || '',
      before: { amount_cents: Number(row.amount_cents) || 0, entry_date: row.entry_date, note: row.note || '' },
      after: { amount_cents: amount, entry_date: day, note },
    });
  }

  if (contribMatch && m === 'DELETE') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    await ensurePartnerSchema(env);
    const cid = contribMatch[2];
    if (!cid) return bad('出资记录不存在', 404);
    const row = await env.DB.prepare('SELECT * FROM partner_contributions WHERE id = ? AND case_id = ?').bind(cid, c.id).first();
    if (!row) return bad('出资记录不存在', 404);
    const pn = await env.DB.prepare('SELECT name FROM partners WHERE id = ? AND case_id = ?').bind(row.partner_id, c.id).first();
    return submitApproval(env, c, user, 'contrib_delete', cid, {
      partner_id: row.partner_id, partner_name: pn?.name || '',
      before: { amount_cents: Number(row.amount_cents) || 0, entry_date: row.entry_date, note: row.note || '' },
    });
  }

  /* ---- 回礼红包 ---- */
  if (p === '/api/rp' && m === 'GET') {
    const stats = await caseStats(env, c);
    const { results } = await env.DB.prepare(
      'SELECT * FROM rp_distributions WHERE case_id = ? ORDER BY entry_date DESC, created_at DESC LIMIT 200'
    ).bind(c.id).all();
    return ok({
      rp_count: c.rp_count || 0,
      rp_unit_cents: c.rp_unit_cents || 0,
      packets_total: stats.packets_total,
      packets_sent: stats.packets_sent,
      packets_left: stats.packets_left,
      rp_gift_money: stats.rp_gift_money,
      items: results,
    });
  }

  if (p === '/api/rp/settings' && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const b = await body();
    const unit = yuan(b.rp_unit_cents);
    const count = Math.max(0, Math.min(99999, Math.floor(Number(b.rp_count) || 0)));
    if (unit <= 0 && count <= 0) return bad('请填写单个红包金额和红包总数');
    await env.DB.prepare('UPDATE cases SET rp_unit_cents=?, rp_count=?, rp_total_cents=? WHERE id=?')
      .bind(unit, count, unit * count, c.id).run();
    await audit(env, c.id, user.id, 'rp.settings', `${count}个/${unit}`);
    return ok({ packets_total: count });
  }

  if (p === '/api/rp/distributions' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const b = await body();
    const day = String(b.entry_date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return bad('请选择日期');
    await assertDayWritable(env, c.id, day);
    const name = String(b.name || '').trim().slice(0, 20);
    const qty = Math.max(1, Math.min(9999, Number(b.qty) || 1));
    // 前端传的金额是「每个红包的金额」，总数 = 单价 × 个数
    const unitAmt = Math.max(0, Math.round(Number(b.unit_cents ?? b.amount_cents) || 0));
    const amount = unitAmt * qty;
    const purpose = String(b.purpose || b.note || '').trim().slice(0, 100);
    const unit = c.rp_unit_cents || 0;
    let count = Math.max(0, Math.min(99999, Number(b.count) || 0));
    if (!count && unitAmt && unit) count = Math.round(amount / unit);
    if (!name && !amount) return bad('请填写姓名或金额');
    await env.DB.prepare(
      `INSERT INTO rp_distributions (id,case_id,entry_date,name,amount_cents,purpose,qty,count,note,created_by,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(crypto.randomUUID(), c.id, day, name, amount, purpose, qty, count, purpose, user.id, nowIso()).run();
    await audit(env, c.id, user.id, 'rp.distribute', `${name} ${qty}个 ${amount}`);
    return ok();
  }

  if (p.match(/^\/api\/rp\/distributions\/[^/]+$/) && m === 'DELETE') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const id = p.split('/')[4];
    const r = await env.DB.prepare('SELECT * FROM rp_distributions WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!r) return bad('记录不存在', 404);
    await assertDayWritable(env, c.id, r.entry_date);
    await env.DB.prepare('DELETE FROM rp_distributions WHERE id = ?').bind(id).run();
    return ok();
  }

  /* ---- 香烟台账 ---- */
  if (p === '/api/cigs' && m === 'GET') {
    await ensureCigSchema(env);
    const { results: cigs } = await env.DB.prepare(
      'SELECT * FROM cigarettes WHERE case_id = ? ORDER BY created_at ASC'
    ).bind(c.id).all();
    const { results: logs } = await env.DB.prepare(
      'SELECT l.*, g.name AS cig_name FROM cigarette_logs l JOIN cigarettes g ON g.id = l.cig_id WHERE l.case_id = ? ORDER BY l.entry_date DESC, l.created_at DESC LIMIT 300'
    ).bind(c.id).all();
    const used = {};
    const waiting = {};
    for (const l of logs) {
      if (l.status === 'rejected') continue;
      if (l.status === 'pending') { waiting[l.cig_id] = (waiting[l.cig_id] || 0) + (l.qty || 0); continue; }
      used[l.cig_id] = (used[l.cig_id] || 0) + (l.qty || 0);
    }
    // 等待家属确认的入库修改申请
    const { results: pendEdits } = await env.DB.prepare(
      "SELECT ref_id, payload FROM approvals WHERE case_id = ? AND type='cig_in_edit' AND status='pending'"
    ).bind(c.id).all();
    const editAfter = {};
    for (const r of pendEdits) {
      let p = {};
      try { p = JSON.parse(r.payload || '{}'); } catch {}
      editAfter[r.ref_id] = p.after || null;
    }
    const items = cigs.map((g) => ({
      ...g,
      used: used[g.id] || 0,
      waiting: waiting[g.id] || 0,
      left: Math.max(0, (g.qty || 0) - (used[g.id] || 0) - (waiting[g.id] || 0)),
      edit_pending: !!editAfter[g.id],
      edit_after: editAfter[g.id] || null,
    }));
    return ok({ items, logs, can_write: isWriter, cig_approval: Number(c.cig_approval) === 1 });
  }

  if (p === '/api/cigs' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const b = await body();
    const name = String(b.name || '').trim().slice(0, 30);
    const qty = Number(b.qty) || 0;
    if (!name) return bad('请填写香烟品牌');
    if (qty <= 0) return bad('请填写数量');
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.entry_date || '')) ? b.entry_date : todayIso();
    const amount = Math.max(0, Math.round(Number(b.amount_cents) || 0));
    const id = crypto.randomUUID();
    const stmts = [
      env.DB.prepare(
        'INSERT INTO cigarettes (id,case_id,name,unit,qty,entry_date,buyer,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
      ).bind(id, c.id, name, String(b.unit || '包').slice(0, 4), qty, day, String(b.buyer || '').slice(0, 20), String(b.note || '').slice(0, 200), user.id, nowIso()),
    ];
    // 入库时填了金额，就顺带记一笔采购支出
    if (amount > 0) {
      await assertDayWritable(env, c.id, day);
      stmts.push(
        env.DB.prepare(
          `INSERT INTO expenses (id,case_id,entry_date,category,item_name,unit,qty,unit_price_cents,total_cents,buyer,pay_method,note,status,created_by,created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,'', 'normal',?,?)`
        ).bind(crypto.randomUUID(), c.id, day, '酒水香烟', name, String(b.unit || '包').slice(0, 4), qty,
               Math.round(amount / qty), amount, String(b.buyer || user.username), String(b.pay_method || 'cash'), user.id, nowIso())
      );
    }
    await env.DB.batch(stmts);
    await audit(env, c.id, user.id, 'cig.in', `${name} ${qty}`);
    return ok({ id });
  }

  if (p.match(/^\/api\/cigs\/[^/]+$/) && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const id = p.split('/')[3];
    const g = await env.DB.prepare('SELECT * FROM cigarettes WHERE id = ? AND case_id = ?').bind(id, c.id).first();
    if (!g) return bad('该香烟不在台账里', 404);
    const b = await body();
    const name = String(b.name || '').trim().slice(0, 30);
    if (!name) return bad('请填写香烟品牌');
    const qty = Number(b.qty) || 0;
    if (qty <= 0) return bad('请填写数量');
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.entry_date || '')) ? b.entry_date : (g.entry_date || todayIso());
    const unit = String(b.unit || g.unit || '包').slice(0, 4);
    const buyer = String((b.buyer ?? g.buyer) || '').slice(0, 20);
    const note = String((b.note ?? g.note) || '').slice(0, 200);
    const after = { name, unit, qty, entry_date: day, buyer, note };
    const before = { name: g.name, unit: g.unit, qty: g.qty, entry_date: g.entry_date, buyer: g.buyer, note: g.note };
    const changed =
      after.name !== before.name || after.unit !== before.unit || after.qty !== before.qty ||
      after.entry_date !== before.entry_date || after.buyer !== before.buyer || after.note !== before.note;

    // 未开「香烟审批」开关：改完直接生效
    if (Number(c.cig_approval) !== 1) {
      await assertDayWritable(env, c.id, day);
      // A 方案：调小入库数量导致不够覆盖已领/待领时不拦截，余量由前端按 0 计，领用记录保留
      await env.DB.prepare(
        'UPDATE cigarettes SET name=?, unit=?, qty=?, entry_date=?, buyer=?, note=? WHERE id=? AND case_id=?'
      ).bind(name, unit, qty, day, buyer, note, id, c.id).run();
      await audit(env, c.id, user.id, 'cig.in.edit', `${name} ${qty}`);
      return ok({ id, pending: false });
    }

    // 开关打开：修改先挂起，待家属确认后才写入
    const exist = await env.DB.prepare(
      "SELECT id FROM approvals WHERE case_id=? AND type='cig_in_edit' AND ref_id=? AND status='pending'"
    ).bind(c.id, id).first();
    if (exist) return bad('这条香烟的修改正在等待家属确认，暂不能重复提交');
    if (!changed) return ok({ id, unchanged: true });
    await assertDayWritable(env, c.id, day);
    await env.DB.prepare(
      'INSERT INTO approvals (id,case_id,type,ref_id,payload,status,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(
      crypto.randomUUID(), c.id, 'cig_in_edit', id,
      JSON.stringify({ before, after, by: user.username }),
      'pending', user.id, nowIso()
    ).run();
    await audit(env, c.id, user.id, 'cig.in.edit.request', `${before.name} ${before.qty}→${after.qty}`);
    return ok({ id, pending: true });
  }

  if (p.match(/^\/api\/cigs\/[^/]+\/logs$/) && m === 'POST') {
    await ensureCigSchema(env);
    if (!isWriter) return bad('家属账号为只读，不能记账', 403);
    const cigId = p.split('/')[3];
    const g = await env.DB.prepare('SELECT * FROM cigarettes WHERE id = ? AND case_id = ?').bind(cigId, c.id).first();
    if (!g) return bad('该香烟不在台账里', 404);
    const b = await body();
    const qty = Number(b.qty) || 0;
    if (qty <= 0) return bad('请填写领用数量');
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.entry_date || '')) ? b.entry_date : todayIso();
    const person = String(b.person || '').trim().slice(0, 20);
    const purpose = String(b.purpose || '').trim().slice(0, 60);

    // 先看库存够不够：可用 = 入库 - 已确认领用 - 待家属确认
    const agg = await env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN status='approved' THEN qty ELSE 0 END),0) AS used,
              COALESCE(SUM(CASE WHEN status='pending'  THEN qty ELSE 0 END),0) AS waiting
       FROM cigarette_logs WHERE case_id = ? AND cig_id = ?`
    ).bind(c.id, cigId).first();
    const doneUsed = Number(agg?.used) || 0;
    const doneWait = Number(agg?.waiting) || 0;
    const avail = (Number(g.qty) || 0) - doneUsed - doneWait;
    const unitTxt = g.unit || '包';
    if (avail <= 0) {
      return bad(
        `库存不够：${g.name} 已经没有可领的了（入库 ${g.qty} ${unitTxt}，已领 ${doneUsed}${
          doneWait ? `，待家属确认 ${doneWait}` : ''
        }）。请先入库再领用`
      );
    }
    if (qty > avail) {
      return bad(
        `库存不够：${g.name} 最多还能领 ${avail} ${unitTxt}（入库 ${g.qty}，已领 ${doneUsed}${
          doneWait ? `，待家属确认 ${doneWait}` : ''
        }）`
      );
    }

    const needAppr = Number(c.cig_approval) === 1;      // 案件开了「香烟领取审批」
    const logId = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO cigarette_logs (id,case_id,cig_id,entry_date,person,qty,purpose,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
    ).bind(logId, c.id, cigId, day, person, qty, purpose, needAppr ? 'pending' : 'approved', user.id, nowIso()).run();

    if (needAppr) {
      await env.DB.prepare(
        'INSERT INTO approvals (id,case_id,type,ref_id,payload,status,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?)'
      ).bind(
        crypto.randomUUID(), c.id, 'cig_out', logId,
        JSON.stringify({ cig_id: cigId, name: g.name, unit: g.unit || '包', qty, person, purpose, day }),
        'pending', user.id, nowIso()
      ).run();
      await audit(env, c.id, user.id, 'cig.out.request', `${g.name} ${qty}`);
      return ok({ pending: true });
    }
    await audit(env, c.id, user.id, 'cig.out', `${g.name} ${qty}`);
    return ok({ pending: false });
  }

  if (p.match(/^\/api\/cigs\/[^/]+$/) && m === 'DELETE') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const id = p.split('/')[3];
    await env.DB.batch([
      env.DB.prepare('DELETE FROM cigarette_logs WHERE cig_id = ? AND case_id = ?').bind(id, c.id),
      env.DB.prepare('DELETE FROM cigarettes WHERE id = ? AND case_id = ?').bind(id, c.id),
    ]);
    return ok();
  }

  /* ---- 每日核算 ---- */
  if (p === '/api/days' && m === 'GET') {
    const expDays = await env.DB.prepare(
      `SELECT entry_date AS day, SUM(total_cents) s, COUNT(*) n FROM expenses
       WHERE case_id = ? AND status='normal' GROUP BY entry_date`
    ).bind(c.id).all();
    const giftDays = await env.DB.prepare(
      `SELECT entry_date AS day, SUM(total_cents) s, COUNT(*) n, SUM(packet_count) p, SUM(wreath_cents) w FROM gifts
       WHERE case_id = ? AND status='normal' GROUP BY entry_date`
    ).bind(c.id).all();
    const rpUnit = c.rp_unit_cents || 0;
    const setts = await env.DB.prepare('SELECT * FROM day_settlements WHERE case_id = ?').bind(c.id).all();

    const map = {};
    const t = (d) => (map[d] ||= { day: d, income: 0, income_n: 0, wreath: 0, expense: 0, expense_n: 0, packets: 0, extra_packets: 0, status: 'open' });
    for (const r of expDays.results) { t(r.day).expense = r.s; t(r.day).expense_n = r.n; }
    for (const r of giftDays.results) {
      const o = t(r.day);
      o.income = r.s;
      o.income_n = r.n;
      o.packets = r.p || 0;
      o.wreath = r.w || 0;
      // 当天勾选回礼红包的个数 × 单个金额，计入当天支出
      o.rp_money = (r.p || 0) * rpUnit;
      o.expense += o.rp_money;
    }
    for (const s of setts.results) {
      const o = t(s.day);
      o.status = s.status;
      o.reject_reason = s.reject_reason;
      o.submitted_at = s.submitted_at;
      o.confirmed_at = s.confirmed_at;
      try { o.snapshot = s.snapshot ? JSON.parse(s.snapshot) : null; } catch { o.snapshot = null; }
    }
    const list = Object.values(map).sort((a, b) => (a.day < b.day ? 1 : -1));

    // 累计现金结余
    let cash = 0;
    const asc = [...list].sort((a, b) => (a.day > b.day ? 1 : -1));
    for (const d of asc) {
      const ci = await env.DB.prepare(
        `SELECT COALESCE(SUM(total_cents - wreath_cents),0) s FROM gifts WHERE case_id=? AND entry_date=? AND status='normal' AND pay_method='cash'`
      ).bind(c.id, d.day).first();
      const ce = await env.DB.prepare(
        `SELECT COALESCE(SUM(total_cents),0) s FROM expenses WHERE case_id=? AND entry_date=? AND status='normal' AND pay_method='cash'`
      ).bind(c.id, d.day).first();
      const cr = await env.DB.prepare(
        `SELECT COALESCE(SUM(packet_count),0) n FROM gifts WHERE case_id=? AND entry_date=? AND status='normal'`
      ).bind(c.id, d.day).first();
      cash += ci.s - ce.s - (cr.n || 0) * rpUnit;
      d.cash_day_in = ci.s;
      d.cash_day_out = ce.s + cr.s;
      d.cash_balance = cash;
    }
    return ok({ items: list });
  }

  if (p.match(/^\/api\/days\/[^/]+\/submit$/) && m === 'POST') {
    if (!isWriter) return bad('只有记账人可以提交核算', 403);
    const day = p.split('/')[3];
    const snap = await env.DB.prepare(
      `SELECT
        (SELECT COALESCE(SUM(total_cents),0) FROM gifts WHERE case_id=? AND entry_date=? AND status='normal') AS income,
        (SELECT COALESCE(SUM(total_cents),0) FROM expenses WHERE case_id=? AND entry_date=? AND status='normal') AS expense,
        (SELECT COUNT(*) FROM expenses WHERE case_id=? AND entry_date=? AND status='pending') AS pending_exp,
        (SELECT COALESCE(SUM(packet_count),0) FROM gifts WHERE case_id=? AND entry_date=? AND status='normal') AS packets
      `
    ).bind(c.id, day, c.id, day, c.id, day, c.id, day).first();
    if (snap.pending_exp > 0) return bad('该日还有待家属审批的大额支出，审批后才能提交核算');

    const exist = await env.DB.prepare('SELECT * FROM day_settlements WHERE case_id=? AND day=?').bind(c.id, day).first();
    // 快照口径：礼金（不含礼炮花圈）；支出 = 采购 + 当天回礼红包（个数 × 单个金额）
    const rpMoney = (snap.packets || 0) * (c.rp_unit_cents || 0);
    const snapshot = JSON.stringify({ income: snap.income, expense: snap.expense + rpMoney, rp: rpMoney, packets: snap.packets || 0 });
    if (exist) {
      if (exist.status === 'confirmed') return bad('该日已确认，无需重复提交');
      await env.DB.prepare(
        "UPDATE day_settlements SET status='submitted', submitted_by=?, submitted_at=?, snapshot=?, reject_reason=NULL WHERE id=?"
      ).bind(user.id, nowIso(), snapshot, exist.id).run();
    } else {
      await env.DB.prepare(
        "INSERT INTO day_settlements (id,case_id,day,status,submitted_by,submitted_at,snapshot) VALUES (?,?,?,'submitted',?,?,?)"
      ).bind(crypto.randomUUID(), c.id, day, user.id, nowIso(), snapshot).run();
    }
    await audit(env, c.id, user.id, 'day.submit', day);
    return ok();
  }

  if (p.match(/^\/api\/days\/[^/]+\/confirm$/) && m === 'POST') {
    if (!isFamily) return bad('只有家属账号可以确认核算', 403);
    const day = p.split('/')[3];
    const s = await env.DB.prepare('SELECT * FROM day_settlements WHERE case_id=? AND day=?').bind(c.id, day).first();
    if (!s) return bad('该日尚未提交核算', 404);
    if (s.status === 'confirmed') return bad('该日已确认');
    await env.DB.prepare(
      "UPDATE day_settlements SET status='confirmed', confirmed_by=?, confirmed_at=?, reject_reason=NULL WHERE id=?"
    ).bind(user.id, nowIso(), s.id).run();
    await audit(env, c.id, user.id, 'day.confirm', day);
    return ok();
  }

  if (p.match(/^\/api\/days\/[^/]+\/reject$/) && m === 'POST') {
    if (!isFamily) return bad('只有家属账号可以操作', 403);
    const day = p.split('/')[3];
    const b = await body();
    const s = await env.DB.prepare('SELECT * FROM day_settlements WHERE case_id=? AND day=?').bind(c.id, day).first();
    if (!s) return bad('该日尚未提交核算', 404);
    await env.DB.prepare("UPDATE day_settlements SET status='rejected', reject_reason=? WHERE id=?")
      .bind(String(b.reason || '金额有疑问').slice(0, 200), s.id).run();
    await audit(env, c.id, user.id, 'day.reject', day);
    return ok();
  }

  /* ---- 授权审批 ---- */
  if (p === '/api/approvals' && m === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT * FROM approvals WHERE case_id = ? ORDER BY requested_at DESC LIMIT 100'
    ).bind(c.id).all();
    return ok({ items: results });
  }

  if (p === '/api/unlock-request' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const b = await body();
    const day = String(b.day || '');
    const exist = await env.DB.prepare(
      "SELECT id FROM approvals WHERE case_id=? AND type='unlock_day' AND ref_id=? AND status='pending'"
    ).bind(c.id, day).first();
    if (exist) return bad('该日解锁申请已在等待家属处理');
    await env.DB.prepare(
      'INSERT INTO approvals (id,case_id,type,ref_id,payload,status,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(crypto.randomUUID(), c.id, 'unlock_day', day, JSON.stringify({ day, reason: String(b.reason || '') }), 'pending', user.id, nowIso()).run();
    await audit(env, c.id, user.id, 'unlock.request', day);
    return ok();
  }

  if (p.match(/^\/api\/approvals\/[^/]+\/decide$/) && m === 'POST') {
    if (!isFamily) return bad('只有家属账号可以审批', 403);
    await ensureCigSchema(env);
    const id = p.split('/')[3];
    const b = await body();
    const a = await env.DB.prepare('SELECT * FROM approvals WHERE id=? AND case_id=?').bind(id, c.id).first();
    if (!a) return bad('申请不存在', 404);
    if (a.status !== 'pending') return bad('该申请已处理');
    const approve = b.decision === 'approve';
    const st = approve ? 'approved' : 'rejected';

    // 前置校验：对象已经没了/作废了，就直接告诉家属，别假装成功
    if (a.type === 'expense') {
      const ex = await env.DB.prepare('SELECT status FROM expenses WHERE id = ? AND case_id = ?')
        .bind(a.ref_id, c.id)
        .first();
      if (!ex) return bad('该笔支出已不存在');
      if (ex.status === 'void') return bad('该笔支出已作废，无需审批');
    }
    if (a.type === 'cig_out') {
      const lg = await env.DB.prepare('SELECT id FROM cigarette_logs WHERE id = ? AND case_id = ?')
        .bind(a.ref_id, c.id)
        .first();
      if (!lg) return bad('这条香烟领用已被删除，无需审批');
    }
    if (a.type === 'cig_in_edit') {
      const cg = await env.DB.prepare('SELECT id FROM cigarettes WHERE id = ? AND case_id = ?')
        .bind(a.ref_id, c.id)
        .first();
      if (!cg) return bad('这条香烟已被删除，无需审批');
    }
    if (a.type === 'partner_edit' || a.type === 'partner_delete') {
      const pt = await env.DB.prepare('SELECT id FROM partners WHERE id = ? AND case_id = ?')
        .bind(a.ref_id, c.id).first();
      if (!pt) return bad('这个出资人已被删除，无需审批');
    }
    if (a.type === 'contrib_edit' || a.type === 'contrib_delete') {
      const ct = await env.DB.prepare('SELECT id FROM partner_contributions WHERE id = ? AND case_id = ?')
        .bind(a.ref_id, c.id).first();
      if (!ct) return bad('这笔出资已被删除，无需审批');
    }

    await env.DB.prepare('UPDATE approvals SET status=?, decided_by=?, decided_at=?, comment=? WHERE id=?')
      .bind(st, user.id, nowIso(), String(b.comment || '').slice(0, 200), id).run();

    if (a.type === 'expense') {
      await env.DB.prepare('UPDATE expenses SET status=? WHERE id=? AND case_id=?')
        .bind(approve ? 'normal' : 'rejected', a.ref_id, c.id).run();
    }
    if (a.type === 'cig_out') {
      await env.DB.prepare('UPDATE cigarette_logs SET status=? WHERE id=? AND case_id=?')
        .bind(approve ? 'approved' : 'rejected', a.ref_id, c.id).run();
    }
    if (a.type === 'cig_in_edit' && approve) {
      let p = {};
      try { p = JSON.parse(a.payload || '{}'); } catch {}
      const af = p.after || {};
      const name = String(af.name || '').trim().slice(0, 30);
      const qty = Number(af.qty) || 0;
      if (name && qty > 0) {
        await env.DB.prepare(
          'UPDATE cigarettes SET name=?, unit=?, qty=?, entry_date=?, buyer=?, note=? WHERE id=? AND case_id=?'
        ).bind(
          name, String(af.unit || '包').slice(0, 4), qty,
          af.entry_date || todayIso(), String(af.buyer || '').slice(0, 20),
          String(af.note || '').slice(0, 200), a.ref_id, c.id
        ).run();
      }
    }
    if (a.type === 'unlock_day' && approve) {
      const day = JSON.parse(a.payload || '{}').day || a.ref_id;
      await env.DB.prepare("UPDATE day_settlements SET status='open', confirmed_at=NULL, confirmed_by=NULL WHERE case_id=? AND day=?")
        .bind(c.id, day).run();
    }
    if (a.type === 'partner_edit' && approve) {
      let p = {};
      try { p = JSON.parse(a.payload || '{}'); } catch {}
      const af = p.after || {};
      await env.DB.prepare('UPDATE partners SET name=?, note=? WHERE id=? AND case_id=?')
        .bind(String(af.name || '').trim().slice(0, 20), String(af.note || '').slice(0, 60), a.ref_id, c.id).run();
    }
    if (a.type === 'partner_delete' && approve) {
      await env.DB.prepare('DELETE FROM partner_contributions WHERE partner_id = ? AND case_id = ?').bind(a.ref_id, c.id).run();
      await env.DB.prepare('DELETE FROM partners WHERE id = ? AND case_id = ?').bind(a.ref_id, c.id).run();
    }
    if (a.type === 'contrib_edit' && approve) {
      let p = {};
      try { p = JSON.parse(a.payload || '{}'); } catch {}
      const af = p.after || {};
      await env.DB.prepare(
        'UPDATE partner_contributions SET amount_cents=?, note=?, entry_date=? WHERE id=? AND case_id=?'
      ).bind(Number(af.amount_cents) || 0, String(af.note || '').slice(0, 60), af.entry_date || todayIso(), a.ref_id, c.id).run();
    }
    if (a.type === 'contrib_delete' && approve) {
      await env.DB.prepare('DELETE FROM partner_contributions WHERE id = ? AND case_id = ?').bind(a.ref_id, c.id).run();
    }
    await audit(env, c.id, user.id, 'approval.' + st, a.type);
    return ok();
  }

  /* ---- 文件上传 / 读取 ---- */
  if (p === '/api/upload' && m === 'POST') {
    if (!isWriter) return bad('家属账号为只读', 403);
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return bad('没有收到文件');
    if (file.size > 8 * 1024 * 1024) return bad('图片过大（最大 8MB）');
    const ext = (file.type || '').includes('png') ? 'png' : 'jpg';
    const key = `c${c.id}/${Date.now()}-${randHex(6)}.${ext}`;
    await env.BUCKET.put(key, file.stream(), {
      httpMetadata: { contentType: file.type || 'image/jpeg', cacheControl: 'private, max-age=86400' },
    });
    return ok({ key });
  }

  if (p.startsWith('/api/file/') && m === 'GET') {
    const key = decodeURIComponent(p.slice('/api/file/'.length));
    if (!key.startsWith(`c${c.id}/`)) return bad('无权访问', 403);
    const obj = await env.BUCKET.get(key);
    if (!obj) return bad('文件不存在', 404);
    return new Response(obj.body, {
      headers: {
        'content-type': obj.httpMetadata?.contentType || 'image/jpeg',
        'cache-control': 'private, max-age=86400',
      },
    });
  }

  /* ---- 导出 / 删除 ---- */
  if (p === '/api/export' && m === 'GET') {
    const expenses = await env.DB.prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM expense_files f WHERE f.expense_id=e.id) AS file_count
       FROM expenses e WHERE e.case_id=? ORDER BY e.entry_date ASC, e.created_at ASC`
    ).bind(c.id).all();
    const gifts = await env.DB.prepare('SELECT * FROM gifts WHERE case_id=? ORDER BY entry_date ASC, created_at ASC')
      .bind(c.id).all();
    const { results: gm } = await env.DB.prepare('SELECT gift_id, name, amount_cents FROM gift_members WHERE case_id=?')
      .bind(c.id).all();
    const byGift = {};
    for (const r of gm) (byGift[r.gift_id] ||= []).push(r);
    for (const g of gifts.results) g.members = byGift[g.id] || [];
    const { results: days } = await env.DB.prepare('SELECT * FROM day_settlements WHERE case_id=? ORDER BY day ASC')
      .bind(c.id).all();
    const stats = await caseStats(env, c);
    const { results: dists } = await env.DB.prepare(
      'SELECT entry_date, name, amount_cents, purpose, qty, count, note FROM rp_distributions WHERE case_id = ? ORDER BY entry_date ASC'
    ).bind(c.id).all();
    const { results: cigs } = await env.DB.prepare('SELECT * FROM cigarettes WHERE case_id = ? ORDER BY created_at ASC').bind(c.id).all();
    const { results: cigLogs } = await env.DB.prepare(
      'SELECT l.*, g.name AS cig_name, g.unit AS cig_unit FROM cigarette_logs l JOIN cigarettes g ON g.id = l.cig_id WHERE l.case_id = ? ORDER BY l.entry_date ASC, l.created_at ASC'
    ).bind(c.id).all();
    const settlement = await partnerSettlement(env, c);
    return ok({
      case: { code: c.code, deceased_name: c.deceased_name, start_date: c.start_date, contact: c.contact, created_at: c.created_at, rp_unit_cents: c.rp_unit_cents || 0, rp_count: c.rp_count || 0 },
      expenses: expenses.results,
      gifts: gifts.results,
      days,
      distributions: dists,
      cigarettes: cigs,
      cigarette_logs: cigLogs,
      settlement,
      stats,
      exported_at: nowIso(),
      exported_by: user.username,
    });
  }

  if (p === '/api/case/delete-request' && m === 'POST') {
    if (!isWriter) return bad('需由记账人发起', 403);
    if (isDemoCase(env, c.code)) return bad('公共试用账本不能删除，正式开通后可自行管理');
    const b = await body();
    const u = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(user.id).first();
    const h = await hashPw(String(b.password || ''), u.salt);
    if (h !== u.pw_hash) return bad('密码不正确', 403);
    await env.DB.prepare("UPDATE cases SET status='delete_pending', delete_requested_at=? WHERE id=?")
      .bind(nowIso(), c.id).run();
    await audit(env, c.id, user.id, 'case.delete_request', '');
    return ok();
  }

  if (p === '/api/case/delete-confirm' && m === 'POST') {
    if (!isFamily) return bad('需由家属确认', 403);
    if (c.status !== 'delete_pending') return bad('记账人尚未发起删除');
    const b = await body();
    const u = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(user.id).first();
    const h = await hashPw(String(b.password || ''), u.salt);
    if (h !== u.pw_hash) return bad('密码不正确', 403);

    // 1. 删 R2 照片：先删登记过的，再按案件前缀扫一遍（连没关联上的孤儿图一起删干净）
    const { results: files } = await env.DB.prepare('SELECT r2_key FROM expense_files WHERE case_id=?').bind(c.id).all();
    for (const f of files) {
      try { await env.BUCKET.delete(f.r2_key); } catch {}
    }
    try {
      let cur = undefined;
      do {
        const ls = await env.BUCKET.list({ prefix: `c${c.id}/`, cursor: cur, limit: 1000 });
        const keys = (ls.objects || []).map((o) => o.key);
        if (keys.length) await env.BUCKET.delete(keys);
        cur = ls.truncated ? ls.cursor : null;
      } while (cur);
    } catch {}
    // 2. 删 D1 全部数据
    await env.DB.batch([
      env.DB.prepare('DELETE FROM expense_files WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM expenses WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM gift_members WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM gifts WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM rp_distributions WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM cigarette_logs WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM cigarettes WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM day_settlements WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM approvals WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM partner_contributions WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM partners WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM audit WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE case_id=?)').bind(c.id),
      env.DB.prepare('DELETE FROM users WHERE case_id=?').bind(c.id),
      env.DB.prepare('DELETE FROM cases WHERE id=?').bind(c.id),
    ]);
    return json({ ok: true }, 200, { 'set-cookie': setCookie('sid', '', 0, secure) });
  }

  if (p === '/api/case/meta' && m === 'PUT') {
    if (!isWriter) return bad('家属账号为只读', 403);
    await ensureCigSchema(env);
    const b = await body();
    const cigAppr = b.cig_approval === undefined ? null : b.cig_approval ? 1 : 0;
    if (cigAppr === null) {
      await env.DB.prepare('UPDATE cases SET threshold_cents=? WHERE id=?')
        .bind(yuan(b.threshold_cents), c.id).run();
    } else if (b.threshold_cents === undefined) {
      await env.DB.prepare('UPDATE cases SET cig_approval=? WHERE id=?').bind(cigAppr, c.id).run();
    } else {
      await env.DB.prepare('UPDATE cases SET threshold_cents=?, cig_approval=? WHERE id=?')
        .bind(yuan(b.threshold_cents), cigAppr, c.id).run();
    }
    return ok();
  }

  return bad('接口不存在', 404);
}
