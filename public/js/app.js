/* ================= 主应用 ================= */
const S = {
  me: null,
  caseInfo: null,
  route: 'login',
  todo: { days: 0, approvals: 0 },
  tick: null,
  foldOpen: { exp: false, gift: false },   // 总览「更早的支出/随礼」是否展开
  foldDays: { exp: [], gift: [] },         // 已点开的具体日期
  dayCache: {},                            // 'exp-2026-12-16' -> 明细，静默刷新不重复拉
  q: { home: '', exp: '', gift: '' },       // 三处搜索框的关键词（切页保留）
  searchData: null,                        // 总览搜索用的全量缓存
};

const NAV = [
  { k: 'home', label: '总览', short: '总览', ico: '⌂' },
  { k: 'expenses', label: '支出/采购', short: '支出', ico: '−' },
  { k: 'gifts', label: '收入/礼金', short: '收入', ico: '＋' },
  { k: 'redpacket', label: '回礼/红包', short: '红包', ico: '✉' },
  { k: 'cigs', label: '香烟台账', short: '香烟', ico: '▤' },
  { k: 'days', label: '每日核算', short: '核算', ico: '✓' },
  { k: 'export', label: '导出与设置', short: '更多', ico: '⇩' },
];

window.addEventListener('DOMContentLoaded', boot);
window.addEventListener('hashchange', () => {
  const r = routeFromHash();
  if (!S.me) {
    // 未登录时也要能切到「申请开通」页
    if (r === 'register') renderRegister();
    else renderLogin();
    return;
  }
  if (r && r !== S.route) {
    S.route = r;
    render();
  }
});

function routeFromHash() {
  return (location.hash || '').replace(/^#\/?/, '') || '';
}

async function boot() {
  try {
    const r = await api('/api/me');
    if (!r.user) return renderLogin();
    S.me = r.user;
    S.caseInfo = r.case || null;
    S.q = { home: '', exp: '', gift: '' };   // 每次启动清空搜索词
    S.searchData = null;
    S.cat = '全部';
    let rt = routeFromHash();
    if (!rt || rt === 'login') rt = S.me.role === 'admin' ? 'admin' : 'home';
    if (S.me.role === 'admin') rt = 'admin';
    if (S.me.role !== 'admin' && rt === 'admin') rt = 'home';
    S.route = rt;
    location.hash = '#/' + rt;
    render();
    startTick();
  } catch (e) {
    renderLogin();
  }
}

function startTick() {
  clearInterval(S.tick);
  // 家属端实时刷新（记账人每记一笔，家属端 5 秒内可见）
  S.tick = setInterval(() => {
    if (!S.me) return;
    if (document.querySelector('#modal-root .mask')) return;
    const ae = document.activeElement;
    if (ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) return;
    if (!['home', 'expenses', 'gifts', 'redpacket', 'days'].includes(S.route)) return;
    refreshCurrent(true);
  }, 5000);
}

/* ---------- 登录 ---------- */
function renderLogin() {
  clearInterval(S.tick);
  S.me = null;
  S.route = 'login';
  $('#app').innerHTML = `
  <div class="auth-wrap">
    <div class="auth-card">
      <h1>白事账务</h1>
      <div class="sub">一 家 一 账 · 独 立 隔 离</div>
      <div class="divider"></div>
      <div class="field">
        <label>账号</label>
        <input class="input" id="lg-user" placeholder="如 JZ-B7K3M-01" autocomplete="username" autocapitalize="characters" />
      </div>
      <div class="field">
        <label>密码</label>
        <input class="input" id="lg-pw" type="password" placeholder="初始密码与账号相同" autocomplete="current-password" />
      </div>
      <button class="btn btn-primary btn-block" id="lg-btn" style="margin-top:6px">登 录</button>
      <div class="foot">
        首次登录密码与账号一致 · 忘记密码请联系系统管理员<br />
        <a href="#/register">我有推荐码，申请开通 →</a>
      </div>
    </div>
  </div>`;
  const go = async () => {
    const u = $('#lg-user').value.trim();
    const p = $('#lg-pw').value;
    if (!u || !p) return toast('请填写账号与密码');
    try {
      $('#lg-btn').textContent = '登录中…';
      await api('/api/login', { method: 'POST', body: { username: u, password: p } });
      await boot();
    } catch (e) {
      toast(e.message);
      $('#lg-btn').textContent = '登 录';
    }
  };
  $('#lg-btn').onclick = go;
  $('#lg-pw').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    go();
  };

  if (routeFromHash() === 'register') renderRegister();
}

/* ---------- 注册（推荐码开通） ---------- */
function renderRegister() {
  $('#app').innerHTML = `
  <div class="auth-wrap">
    <div class="auth-card" style="max-width:440px">
      <h1 style="font-size:20px">申请开通</h1>
      <div class="sub">需系统管理员提供的推荐码</div>
      <div class="divider"></div>
      <div class="field"><label>推荐码</label>
        <input class="input" id="rg-code" placeholder="8 位推荐码，如 7K3M9ABC" autocapitalize="characters" /></div>
      <div class="field"><label>逝者姓名</label>
        <input class="input" id="rg-name" placeholder="用于区分不同案件" maxlength="30" /></div>
      <div class="grid2">
        <div class="field"><label>家属联系人</label><input class="input" id="rg-contact" placeholder="如 张先生" maxlength="20" /></div>
        <div class="field"><label>开始日期</label><input class="input" id="rg-date" type="date" value="${todayStr()}" /></div>
      </div>
      <div class="field"><label>大额支出审批阈值（元，可留空）</label>
        <input class="input" id="rg-thr" type="number" inputmode="decimal" placeholder="如 2000，超过则由家属审批" />
        <div class="inline-hint">留空表示不启用大额审批，记账人可直接入账</div></div>
      <button class="btn btn-primary btn-block" id="rg-btn">提交申请并生成账号</button>
      <div class="foot"><a href="#/">← 返回登录</a></div>
    </div>
  </div>`;
  $('#rg-btn').onclick = async () => {
    const body = {
      invite_code: $('#rg-code').value.trim().toUpperCase(),
      deceased_name: $('#rg-name').value.trim(),
      contact: $('#rg-contact').value.trim(),
      start_date: $('#rg-date').value,
      threshold: $('#rg-thr').value || 0,
    };
    if (!body.invite_code) return toast('请填写推荐码');
    if (!body.deceased_name) return toast('请填写逝者姓名');
    try {
      const r = await api('/api/register', { method: 'POST', body });
      showAccountCard(r);
    } catch (e) {
      toast(e.message);
    }
  };
}

function showAccountCard(r) {
  const rows = r.accounts
    .map(
      (a) => `<div class="account-card" style="margin-bottom:10px">
        <div class="muted" style="margin-bottom:6px">${esc(a.label)}账号</div>
        <div class="uname">${esc(a.username)}</div>
        <div class="pw" style="margin-top:4px">密码：${esc(a.password)}</div>
      </div>`
    )
    .join('');
  sheet({
    title: '开通成功 · 请保存账号',
    body: `<div class="notice">事件码 <b>${esc(r.case_code)}</b> · ${esc(r.deceased_name)}<br>账号可截图或抄下来，密码与账号相同，登录后可各自修改（如需要）。</div>${rows}
      <div class="inline-hint">家属账号可在多台设备同时登录，方便家人一起看账。</div>`,
    foot: `<button class="btn btn-block" data-copy>复制全部</button><button class="btn btn-primary btn-block" data-go>去登录</button>`,
    onMount: (el) => {
      el.querySelector('[data-copy]').onclick = () => {
        const txt = `白事账务 ${r.deceased_name}（${r.case_code}）\n` + r.accounts.map((a) => `${a.label}：${a.username} / ${a.password}`).join('\n');
        navigator.clipboard?.writeText(txt).then(() => toast('已复制')).catch(() => toast('复制失败，请手动记录'));
      };
      el.querySelector('[data-go]').onclick = () => {
        closeModal();
        location.hash = '#/';
        renderLogin();
      };
    },
  });
}

/* ---------- 外壳 ---------- */
function navHtml() {
  if (S.me.role === 'admin') {
    return `<div class="nav-item ${S.route === 'admin' ? 'active' : ''}" data-nav="admin"><span class="ico">⚙</span>系统管理</div>`;
  }
  return NAV.map((n) => {
    let extra = '';
    if (n.k === 'days' && S.todo.days > 0) extra = ` <span class="badge" style="background:var(--accent);color:#fff;border-color:var(--accent)">${S.todo.days}</span>`;
    return `<div class="nav-item ${S.route === n.k ? 'active' : ''}" data-nav="${n.k}"><span class="ico">${n.ico}</span>${n.label}${extra}</div>`;
  }).join('');
}

function shellHtml(inner, title) {
  const role = S.me.role;
  const roleCls = role === 'admin' ? 'admin' : role === 'bookkeeper' ? 'jz' : 'js';
  const roleTxt = role === 'admin' ? '系统管理员' : role === 'bookkeeper' ? '记账人' : '家属';
  const c = S.caseInfo || {};
  const tabs = (role === 'admin'
    ? [{ k: 'admin', label: '管理', ico: '⚙' }]
    : NAV
  )
    .map((n) => {
      let dot = '';
      if (n.k === 'days' && S.todo.days > 0) dot = '<span style="position:absolute;transform:translate(14px,-4px);width:7px;height:7px;background:var(--accent);border-radius:50%"></span>';
      return `<div class="tab ${S.route === n.k ? 'active' : ''}" data-nav="${n.k}"><span class="ico" style="position:relative">${n.ico}${dot}</span>${n.short || n.label}</div>`;
    })
    .join('');

  return `<div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="logo">白事账务</div>
        <div class="sub">${esc(c.deceased_name || '')}${c.code ? ' · ' + esc(c.code) : ''}</div>
      </div>
      ${navHtml()}
      <div class="foot">
        <div>${roleTxt}：${esc(S.me.username)}</div>
        <div style="margin-top:8px"><a href="javascript:void 0" data-logout>退出登录</a></div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="grow" style="flex:1;min-width:0">
          <div class="title">${esc(title || '')}</div>
          <div class="meta">${esc(c.deceased_name || '系统管理')}${c.code ? ' · ' + esc(c.code) : ''}</div>
        </div>
        <span class="badge ${roleCls}">${roleTxt}</span>
        <button class="btn btn-sm no-print" data-logout style="min-height:32px;padding:4px 10px">退出</button>
      </header>
      <main class="content" id="content">${inner}</main>
    </div>
    <nav class="tabbar">${tabs}</nav>
  </div>`;
}

function bindShell() {
  $$('[data-nav]').forEach((el) => {
    el.onclick = () => {
      const r = el.dataset.nav;
      S.giftWreathOnly = false;      // 手动点导航时退出「只看花圈」
      if (r === S.route) return;
      location.hash = '#/' + r;
      S.route = r;
      render();
    };
  });
  $$('[data-logout]').forEach((el) => {
    el.onclick = async () => {
      await api('/api/logout', { method: 'POST' }).catch(() => {});
      S.me = null;
      location.hash = '#/';
      renderLogin();
    };
  });
}

/* ---------- 渲染调度 ---------- */
function render() {
  if (!S.me) return renderLogin();
  if (S.me.role === 'admin') return renderAdmin();
  const map = {
    home: renderHome,
    expenses: renderExpenses,
    gifts: renderGifts,
    redpacket: renderRedPacket,
    cigs: renderCigs,
    days: renderDays,
    export: renderExport,
  };
  const fn = map[S.route] || renderHome;
  fn();
}

async function refreshCurrent(silent = false) {
  const map = {
    home: renderHome,
    expenses: renderExpenses,
    gifts: renderGifts,
    redpacket: renderRedPacket,
    cigs: renderCigs,
    days: renderDays,
  };
  const fn = map[S.route];
  if (fn) await fn(silent);
}

/* ---------- 总览 ---------- */
/* 总览：今日明细 + 更早日期折叠（点日期再拉当天明细） */
function foldBlock(kind, title, days) {
  if (!days.length) return '';
  const open = !!S.foldOpen[kind];
  return `<div class="fold">
    <div class="fold-head" data-fold="${kind}">
      <span>${title} · ${days.length} 天</span><span class="chev">${open ? '▴' : '▾'}</span>
    </div>
    <div class="fold-body" data-foldbody="${kind}" ${open ? '' : 'hidden'}>
      ${days
        .map((x) => {
          const shown = (S.foldDays[kind] || []).includes(x.day);
          const cached = S.dayCache[`${kind}-${x.day}`];
          return `<div class="fold-day" data-day="${x.day}" data-kind="${kind}">
            <span>${shortDate(x.day)}</span><span class="muted">${x.cnt} 笔 · ${money(x.sum_cents || 0)}</span><span class="chev">${shown ? '▾' : '▸'}</span>
          </div>
          <div class="day-detail" data-detail="${kind}-${x.day}" ${shown ? '' : 'hidden'}>${shown ? detailHtml(kind, cached) : ''}</div>`;
        })
        .join('')}
    </div>
  </div>`;
}

function detailHtml(kind, items) {
  if (items === undefined) return '<div class="muted" style="font-size:12px;padding:6px 0">加载中…</div>';
  if (!items.length) return '<div class="muted" style="font-size:12px;padding:6px 0">这天没有记录</div>';
  return items
    .map(
      (x, i) => `<div class="row"><span class="row-no">${i + 1}</span><div class="grow">
        <div class="t">${esc(
          kind === 'exp' ? x.item_name : x.type === 'group' ? x.group_name : (x.members || []).map((m) => m.name).join('、') || '—'
        )}</div>
        <div class="s">${esc(x.entry_date)}</div></div>
        <div class="amt ${kind === 'exp' ? 'out' : 'in'}">${money(x.total_cents)}</div></div>`
    )
    .join('');
}

async function loadDay(kind, day, box) {
  const key = `${kind}-${day}`;
  try {
    const r = await api(`/api/${kind === 'exp' ? 'expenses' : 'gifts'}?from=${day}&to=${day}`);
    const items = (r.items || []).filter((x) => x.status !== 'void');
    S.dayCache[key] = items;
    if (box && !box.hidden) box.innerHTML = detailHtml(kind, items);
  } catch (e) {
    if (box && !box.hidden) box.innerHTML = `<div class="muted" style="font-size:12px;padding:6px 0">${esc(e.message)}</div>`;
  }
}

const bindFolds = () => {
  $$('[data-fold]').forEach((h) => {
    h.onclick = () => {
      const kind = h.dataset.fold;
      const b = $(`[data-foldbody="${kind}"]`);
      if (!b) return;
      S.foldOpen[kind] = b.hidden;
      b.hidden = !b.hidden;
      const c = h.querySelector('.chev');
      if (c) c.textContent = b.hidden ? '▾' : '▴';
      // 展开后自动补拉已记住的日期
      if (!b.hidden)
        (S.foldDays[kind] || []).forEach((day) => {
          const box = $(`[data-detail="${kind}-${day}"]`);
          if (box && !box.hidden && S.dayCache[`${kind}-${day}`] === undefined) loadDay(kind, day, box);
        });
    };
  });
  $$('.fold-day').forEach((el) => {
    el.onclick = () => {
      const kind = el.dataset.kind;
      const day = el.dataset.day;
      const box = $(`[data-detail="${kind}-${day}"]`);
      const chev = el.querySelector('.chev');
      if (!box) return;
      const list = S.foldDays[kind] || (S.foldDays[kind] = []);
      if (box.hidden) {
        box.hidden = false;
        if (chev) chev.textContent = '▾';
        if (!list.includes(day)) list.push(day);
        box.innerHTML = detailHtml(kind, S.dayCache[`${kind}-${day}`]);
        if (S.dayCache[`${kind}-${day}`] === undefined) loadDay(kind, day, box);
      } else {
        box.hidden = true;
        if (chev) chev.textContent = '▸';
        S.foldDays[kind] = list.filter((d) => d !== day);
      }
    };
  });
};

/* 总览：全局搜索（礼金 + 支出），点结果直接跳对应页并带关键词 */
const bindSearch = () => {
  const inp = $('#home-q');
  const res = $('#home-res');
  if (!inp || !res) return;
  let timer = null;
  const ensure = async () => {
    if (S.searchData) return S.searchData;
    const [e, g] = await Promise.all([api('/api/expenses'), api('/api/gifts')]);
    S.searchData = { exp: e.items || [], gift: g.items || [] };
    return S.searchData;
  };
  const run = async () => {
    const kw = inp.value.trim();
    S.q = S.q || {};
    S.q.home = inp.value;
    if (!kw) { res.innerHTML = ''; return; }
    let data;
    try {
      data = await ensure();
    } catch (e) {
      res.innerHTML = `<div class="muted" style="font-size:12.5px;padding:6px 0">${esc(e.message)}</div>`;
      return;
    }
    const exps = data.exp.filter((x) => [x.item_name, x.buyer, x.note, x.category, x.entry_date].some((t) => (t || '').includes(kw)));
    const gifts = data.gift.filter((x) =>
      [x.group_name, (x.members || []).map((m) => m.name).join('、'), x.note, x.entry_date].some((t) => (t || '').includes(kw))
    );
    const sumOf = (arr) => arr.filter((x) => x.status === 'normal').reduce((s2, x) => s2 + x.total_cents, 0);
    const row = (x, kind) => `<div class="row sr-row" data-srkind="${kind}" data-srkw="${esc(kw)}">
        <div class="grow"><div class="t">${esc(
          kind === 'exp' ? x.item_name : x.type === 'group' ? x.group_name : (x.members || []).map((m) => m.name).join('、') || '—'
        )}</div>
        <div class="s">${esc(x.entry_date)}${kind === 'exp' ? ' · ' + esc(x.category || '其他') + (x.buyer ? ' · ' + esc(x.buyer) : '') : ' · ' + payLabel(x.pay_method)}</div></div>
        <div class="amt ${kind === 'exp' ? 'out' : 'in'}">${money(x.total_cents)}</div>
      </div>`;
    res.innerHTML = `
      <div class="sr-block">
        <div class="sr-head">礼金 · ${gifts.length} 笔<span class="muted">合计 ${money(sumOf(gifts))}</span></div>
        ${gifts.slice(0, 6).map((x) => row(x, 'gift')).join('') || '<div class="muted" style="font-size:12.5px;padding:6px 0">没有匹配的礼金</div>'}
        ${gifts.length > 6 ? `<div class="sr-more" data-srmore="gift">在收入/礼金里看全部 ${gifts.length} 笔 →</div>` : ''}
      </div>
      <div class="sr-block">
        <div class="sr-head">支出 · ${exps.length} 笔<span class="muted">合计 ${money(sumOf(exps))}</span></div>
        ${exps.slice(0, 6).map((x) => row(x, 'exp')).join('') || '<div class="muted" style="font-size:12.5px;padding:6px 0">没有匹配的支出</div>'}
        ${exps.length > 6 ? `<div class="sr-more" data-srmore="exp">在支出/采购里看全部 ${exps.length} 笔 →</div>` : ''}
      </div>`;
    $$('[data-srkind], [data-srmore]', res).forEach((el) => {
      el.onclick = () => {
        const kind = el.dataset.srkind || el.dataset.srmore;
        if (kind === 'gift') { S.q.gift = kw; S.giftWreathOnly = false; }
        else S.q.exp = kw;
        location.hash = '#/' + (kind === 'gift' ? 'gifts' : 'expenses');
        S.route = kind === 'gift' ? 'gifts' : 'expenses';
        render();
      };
    });
  };
  inp.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(run, 260);
  };
  if (S.q && S.q.home) run();
};

async function renderHome(silent) {
  if (!silent) S.searchData = null;
  let content = $('#content');
  if (!silent || !content) {
    $('#app').innerHTML = shellHtml('<div class="empty">加载中…</div>', '总览');
    bindShell();
    content = $('#content');
  }
  let d;
  try {
    d = await api('/api/overview');
  } catch (e) {
    return toast(e.message);
  }
  S.todo.days = d.todo_days.filter((x) => x.status === 'submitted').length;
  S.todo.approvals = d.todo_approvals.length;
  S.caseInfo = { ...(S.caseInfo || {}), ...d.case };
  const st = d.stats;
  const isWriter = S.me.role === 'bookkeeper';
  const isFam = S.me.role === 'family';

  const todoHtml =
    isFam && (d.todo_days.length || d.todo_approvals.length)
      ? `<div class="card" style="border-color:#eed6d2;background:linear-gradient(180deg,#fff8f7,#fffdf8)">
          <div class="card-head"><h3 style="color:var(--accent)">待你处理</h3><span class="badge">${d.todo_days.length + d.todo_approvals.length} 项</span></div>
          <div class="list">
          ${d.todo_days
            .map(
              (x) => `<div class="row"><div class="grow"><div class="t">${esc(shortDate(x.day))} 日核算${x.status === 'rejected' ? '（你已提异议）' : '待确认'}</div>
              <div class="s">记账人已提交，请核对金额</div></div>
              <button class="btn btn-sm btn-primary" data-goday="${esc(x.day)}">去核对</button></div>`
            )
            .join('')}
          ${d.todo_approvals
            .map(
              (x) => `<div class="row"><div class="grow"><div class="t">${x.type === 'expense' ? '大额支出待审批' : '解锁申请待处理'}</div>
              <div class="s">${esc(x.type === 'expense' ? '超出阈值的一笔支出' : JSON.parse(x.payload || '{}').day || '')}</div></div>
              <button class="btn btn-sm" data-goappr="1">查看</button></div>`
            )
            .join('')}
          </div>
        </div>`
      : '';

  const writerHtml = isWriter
    ? `<div class="btn-row" style="margin:2px 0 14px">
        <button class="btn btn-primary" data-add-expense>− 记一笔支出</button>
        <button class="btn btn-green" data-add-gift>＋ 记一笔礼金</button>
      </div>`
    : '';

  const pendingHtml =
    st.pending_expenses > 0
      ? `<div class="notice">有 ${st.pending_expenses} 笔支出超过审批阈值，正在等家属确认，暂未计入合计。</div>`
      : '';

  content.innerHTML = `
    <div class="card search-card">
      <input class="input" id="home-q" placeholder="搜礼金 / 支出：姓名、单位、物品、采购人" value="${esc((S.q && S.q.home) || '')}">
      <div id="home-res"></div>
    </div>
    ${todoHtml}
    ${writerHtml}
    ${pendingHtml}
    <div class="stats">
      <div class="stat income"><div class="k">礼金合计</div><div class="v">${money(st.income_cents)}</div><div class="d">现金 ${money(st.income_cash)} · 微信 ${money(st.income_online)}</div></div>
      <div class="stat expense"><div class="k">支出合计</div><div class="v">${money(st.expense_cents)}</div><div class="d">含已发回礼红包 ${st.packets_sent} 个${st.expense_rp ? '（' + money(st.expense_rp) + '）' : ''}</div></div>
      <div class="stat balance"><div class="k">收支结余</div><div class="v">${money(st.net_balance)}</div><div class="d">礼金合计 − 支出合计</div></div>
      <div class="stat" data-go="redpacket" style="cursor:pointer">
        <div class="k">回礼/红包</div>
        <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap">
          <span class="v" style="color:var(--accent)">${st.packets_sent}</span>
          <span style="font-size:13px;color:var(--ink-3)">已发</span>
          <span class="v" style="color:var(--green)">${Math.max(0, (st.packets_total || 0) - st.packets_sent)}</span>
          <span style="font-size:13px;color:var(--ink-3)">剩余</span>
        </div>
        <div class="d">共 ${st.packets_total || '—'} 个${st.rp_unit_cents ? ' · 单个 ' + money(st.rp_unit_cents) : ''}</div>
        <div class="bar" style="margin-top:6px"><i style="width:${st.packets_total ? Math.min(100, (st.packets_sent / st.packets_total) * 100) : 0}%"></i></div>
      </div>
    </div>

    <div class="pair" style="margin-top:14px">
      ${(d.cigarettes && d.cigarettes.length) ? `<div class="card mini">
        <div class="card-head"><h3>香烟余量 <span class="num-hl green">${d.cigarettes.reduce((s2, x) => s2 + (x.left || 0), 0)}</span> 包</h3></div>
        <div class="s" style="font-size:12.5px;color:var(--ink-3)">${d.cigarettes.length} 种 · 已领 ${d.cigarettes.reduce((s2, x) => s2 + (x.used || 0), 0)} 包</div>
        <div class="s" style="font-size:12.5px;color:var(--ink-2);margin-top:4px">${d.cigarettes.slice(0, 2).map((x) => `${esc(x.name)} ${x.left}`).join(' · ') || '—'}</div>
        <a href="#/cigs" data-nav="cigs" style="font-size:12.5px;color:var(--accent);margin-top:8px;display:inline-block">台账 →</a>
      </div>` : ''}
      <div class="card mini" style="cursor:pointer" data-go="wreath">
        <div class="card-head"><h3>花圈 <span class="num-hl">${st.wreath_count || 0}</span> 个</h3></div>
        <div class="s" style="font-size:12.5px;color:var(--ink-3)">${st.wreath_people || 0} 人送花圈</div>
        <div class="s" style="font-size:12.5px;color:var(--ink-2);margin-top:4px">${st.income_wreath ? `礼炮花圈 <span class="hl-wreath">${money(st.income_wreath)} 不计现金</span>` : '暂无人折价'}</div>
        <a href="#/gifts" data-nav="gifts" style="font-size:12.5px;color:var(--accent);margin-top:8px;display:inline-block">看名单 →</a>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>今日支出</h3><a href="#/expenses" data-nav="expenses" class="muted">全部 →</a></div>
      <div class="day-sub">${shortDate(d.today)} · ${(d.today_expenses || []).length} 笔 · ${money((d.today_expenses || []).reduce((s2, x) => s2 + (x.status === 'normal' ? x.total_cents : 0), 0))}</div>
      <div class="list scroll-y">
        ${
          (d.today_expenses || []).length
            ? d.today_expenses
                .map(
                  (x, i) => `<div class="row"><span class="row-no">${i + 1}</span><div class="grow"><div class="t">${esc(x.item_name)}</div>
                <div class="s">${x.buyer ? esc(x.buyer) : '未填采购人'}${x.status === 'pending' ? ' <span class="tag pending">待审批</span>' : ''}${x.status === 'void' ? ' <span class="tag void">作废</span>' : ''}</div></div>
                <div class="amt out">${money(x.total_cents)}</div></div>`
                )
                .join('')
            : `<div class="empty" style="padding:22px"><div class="big">－</div>今天还没有支出</div>`
        }
      </div>
      ${foldBlock('exp', '更早的支出', d.older_expense_days || [])}
    </div>

    <div class="card">
      <div class="card-head"><h3>今日随礼</h3><a href="#/gifts" data-nav="gifts" class="muted">全部 →</a></div>
      <div class="day-sub">${shortDate(d.today)} · ${(d.today_gifts || []).length} 笔 · ${money((d.today_gifts || []).reduce((s2, x) => s2 + (x.status === 'normal' ? x.total_cents : 0), 0))}</div>
      <div class="list scroll-y">
        ${
          (d.today_gifts || []).length
            ? d.today_gifts
                .map(
                  (x, i) => `<div class="row"><span class="row-no">${i + 1}</span><div class="grow"><div class="t">${esc(
                    x.type === 'group' ? x.group_name : x.first_name || '—'
                  )}${x.type === 'group' ? ` <span class="tag">${x.member_count}人</span>` : ''}</div>
                <div class="s">${payLabel(x.pay_method)}${x.packet_count ? ' · 回礼红包 ' + x.packet_count + ' 个' : ''}${x.wreath_cents ? ' · <span class="hl-wreath">礼炮花圈 ' + money(x.wreath_cents) + ' 不计现金</span>' : ''}</div></div>
                <div class="amt in">${money(x.total_cents)}</div></div>`
                )
                .join('')
            : `<div class="empty" style="padding:22px"><div class="big">＋</div>今天还没有随礼</div>`
        }
      </div>
      ${foldBlock('gift', '更早的随礼', d.older_gift_days || [])}
    </div>
    <div style="height:10px"></div>`;

  bindShell();
  bindFolds();
  bindSearch();
  $$('[data-goday]').forEach((b) => (b.onclick = () => { location.hash = '#/days'; S.route = 'days'; render(); }));
  $$('[data-goappr]').forEach((b) => (b.onclick = () => openApprovals()));
  $$('[data-go]').forEach((el) => (el.onclick = () => {
    const r = el.dataset.go === 'wreath' ? 'gifts' : el.dataset.go;   // 花圈卡进礼金页并只看花圈
    S.giftWreathOnly = el.dataset.go === 'wreath';
    location.hash = '#/' + r;
    S.route = r;
    render();
  }));
  const ae = $('[data-add-expense]');
  if (ae) ae.onclick = () => openExpenseForm(null, () => renderHome());
  const ag = $('[data-add-gift]');
  if (ag) ag.onclick = () => openGiftForm(null, () => renderHome());
}
