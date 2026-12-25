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

/* 微信二维码：直接内联进代码，不依赖图片文件（避免漏传 public/img 导致不显示） */
const WX_QR =
  'data:image/png;base64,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';

const APP_VER = 'v0.37.8';

const NAV = [
  { k: 'home', label: '总览', short: '总览', ico: '⌂' },
  { k: 'expenses', label: '支出/采购', short: '支出', ico: '−' },
  { k: 'gifts', label: '收入/礼金', short: '收入', ico: '＋' },
  { k: 'redpacket', label: '回礼/红包', short: '红包', ico: '✉' },
  { k: 'cigs', label: '香烟台账', short: '香烟', ico: '▤' },
  { k: 'split', label: '分摊结算', short: '分摊', ico: '⧉' },
  { k: 'days', label: '每日核算', short: '核算', ico: '✓' },
  { k: 'export', label: '导出与设置', short: '更多', ico: '⇩' },
];

window.addEventListener('DOMContentLoaded', boot);
window.addEventListener('hashchange', () => {
  const r = routeFromHash();
  if (!S.me) {
    // 未登录时也要能切到「申请开通」页
    if (r === 'register') renderRegister();
    else if (r === 'help') renderHelp();
    else renderLogin();
    return;
  }
  if (r && r !== S.route) {
    S.route = r;
    if (r !== 'screen') document.body.classList.remove('screen-lock');
    render();
  }
});

function routeFromHash() {
  return (location.hash || '').replace(/^#\/?/, '') || '';
}

async function boot() {
  try {
    const r = await api('/api/me');
    if (!r.user) {
      if (routeFromHash() === 'help') return renderHelp();
      return renderLogin();
    }
    S.me = r.user;
    S.caseInfo = r.case || null;
    if (S.me.role !== 'admin') startGiftVoiceWatcher();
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
/* 试用账号：想换试用案件，同时改后端环境变量 DEMO_CASE_CODE */
const DEMO_ACCOUNTS = { jz: 'JZ-BRFFZ-01', js: 'JS-BRFFZ-01' };

function renderLogin() {
  clearInterval(S.tick);
  clearInterval(S.slide);
  stopGiftVoiceWatcher();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  S.me = null;
  S.route = 'login';
  const feats = [
    ['随礼一笔不漏', '个人、单位团体、花圈、礼炮花圈分开记'],
    ['采购有凭有据', '小票拍一张就存下，忘了还能补拍'],
    ['大额要主家点头', '超阈值自动挂起，家属同意才算支出'],
    ['香烟心里有数', '入库、领用、余量自动算，剩几包一目了然'],
    ['一分钟出单', '礼单、支出采购、总结算单直接打印'],
    ['一人记，全家看', '记账人能改、家属只能看，改动都留痕'],
  ];
  const fcard = (a) => `<div class="fcard"><b>${a[0]}</b><span>${a[1]}</span></div>`;

  $('#app').innerHTML = `
  <div class="auth-wrap login-wrap">
    <div class="lg-left">
    <div class="hero-head">
      <div class="hero-top">
        <div class="hero-logo">白事账务</div>
        <a class="hero-help" href="#/help">📖 使用说明</a>
      </div>
      <div class="hero-kicker">白事专用账本 · 账房先生和主家一起用</div>
      <div class="hero-title">办白事记账，不坏账</div>
      <div class="hero-sub">记账人记一笔，主家手机上立刻看得见。礼金、采购、回礼红包、香烟自动对账，事情办完直接打礼单和总结算单。</div>
      <div class="usp">
        <div><b>📱 手机 · 平板 · 电脑</b><span>跨平台无缝衔接，换个设备接着记，谁在场谁都能看</span></div>
        <div><b>🧾 一笔不差账</b><span>礼金支出自动算，家属每天点一下确认，账当面结清</span></div>
        <div><b>🔒 办完一键清空</b><span>账目和小票全部删除，一分不留，主家最放心</span></div>
      </div>
    </div>

    <div class="feat-slider">
      <div class="settitle">更多功能 <span>共 6 项</span></div>
      <div class="slider">
        <div class="set">${feats.slice(0, 3).map(fcard).join('')}</div>
        <div class="set alt">${feats.slice(3).map(fcard).join('')}</div>
      </div>
      <div class="dots"><i class="on"></i><i></i></div>
    </div>
    </div>
    <div class="auth-card lg-card">
      <h1>登 录</h1>
      <div class="sub">已开通的账号在这里登录</div>
      <div class="divider"></div>
      <div class="field">
        <label>账号</label>
        <input class="input" id="lg-user" placeholder="如 JZ-B7K3M-01" autocomplete="username" autocapitalize="characters" />
      </div>
      <div class="field">
        <label>密码</label>
        <input class="input" id="lg-pw" type="password" placeholder="初始密码与账号相同" autocomplete="current-password" />
      </div>
      <label class="agree" for="lg-agree">
        <input type="checkbox" id="lg-agree" />
        <span>已仔细阅读并同意 <a href="javascript:void 0" data-doc="terms">《服务条款》</a><a href="javascript:void 0" data-doc="privacy">《用户隐私政策》</a></span>
      </label>
      <button class="btn btn-primary btn-block" id="lg-btn" disabled>登 录</button>

      <div class="demo-sec">
        <div class="demo-h">或者先看看 → <b>试用展示（demo）</b></div>
        <div class="trial-btns">
          <button class="btn" type="button" data-trial="jz">以「记账人」身份试用</button>
          <button class="btn" type="button" data-trial="js">以「家属」身份试用</button>
        </div>
      </div>

      <div class="foot">
        首次登录密码与账号一致 · 忘记密码请联系客服<br />
        <a href="#/register"><b>免费开通账号使用 →</b></a>
      </div>
    </div>

  </div>`;

  const agree = $('#lg-agree');
  const btn = $('#lg-btn');
  const syncAgree = () => { btn.disabled = !agree.checked; };
  agree.onchange = syncAgree;
  syncAgree();

  $$('[data-doc]').forEach((a) => { a.onclick = () => openDoc(a.dataset.doc); });

  const doLogin = async (u, p) => {
    try {
      btn.textContent = '登录中…';
      const k = new URLSearchParams(location.search).get('k') || '';
      await api('/api/login', { method: 'POST', body: { username: u, password: p, admin_key: k } });
      // 管理员密钥不留在地址栏
      if (k) history.replaceState(null, '', location.pathname + location.hash);
      clearInterval(S.slide);
      await boot();
      return true;
    } catch (e) {
      toast(e.message);
      btn.textContent = '登 录';
      syncAgree();
      return false;
    }
  };
  const go = () => {
    const u = $('#lg-user').value.trim();
    const p = $('#lg-pw').value;
    if (!u || !p) return toast('请填写账号与密码');
    if (!agree.checked) return toast('请先阅读并勾选同意《服务条款》《用户隐私政策》');
    doLogin(u, p);
  };
  btn.onclick = go;
  $('#lg-pw').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    go();
  };
  $('#lg-user').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    $('#lg-pw').focus();
  };
  $$('[data-trial]').forEach((b) => {
    const label = b.textContent;
    b.onclick = async () => {
      const who = b.dataset.trial === 'js' ? DEMO_ACCOUNTS.js : DEMO_ACCOUNTS.jz;
      b.textContent = '正在进入…';
      const okGo = await doLogin(who, who);
      if (!okGo) b.textContent = label;
    };
  });

  // 功能卡：两组每 2 秒轮播
  const sl = $('.login-wrap .slider');
  if (sl) {
    let i = 0;
    S.slide = setInterval(() => {
      if (!document.body.contains(sl)) { clearInterval(S.slide); return; }
      i = i ? 0 : 1;
      sl.classList.toggle('show-b', i === 1);
      $$('.login-wrap .dots i').forEach((d, k) => d.classList.toggle('on', k === i));
    }, 2000);
  }

  if (routeFromHash() === 'register') renderRegister();
}

/* ---------- 服务条款 / 隐私政策 ---------- */
const DOCS = {
  terms: {
    title: '服务条款',
    updated: '2026-12-19',
    items: [
      '本服务是白事记账辅助工具，只提供记录、加总、统计、导出与打印功能，不构成法律、财务或审计凭证。',
      '账号由管理员发放，一次事件对应一个账本、一个账本对应记账人与家属两个账号。请勿转借他人使用，首次登录后建议各自修改密码。',
      '<b>数据由用户自行负责备份。</b>平台不承诺数据永不丢失；因设备故障、浏览器清理缓存、网络中断、云服务商故障或用户误操作（含删除账本、清空数据）导致的数据丢失或损坏，平台不承担赔偿责任。建议每天核算后导出一份 Excel 留档。',
      '礼金、支出、库存等全部数据由用户录入，系统仅按录入内容计算，因录入错误造成的差错由用户自行承担。',
      '<b>删除账本不可恢复。</b>账目、小票照片、账号与操作记录将一并永久删除，删除前请先导出留档。',
      '试用账本为公开的演示数据，任何人可修改或清空，<b>禁止填入真实姓名、金额等敏感信息</b>。',
      '服务可能因维护、升级或云服务调整而暂停，会尽量提前通知，不承诺永久免费或永久可用。',
      '禁止将本服务用于违法用途，禁止尝试访问他人账本、攻击或干扰系统运行。',
      '本条款适用中华人民共和国法律；条款如有更新将在本页公布，继续使用视为接受更新后的条款。',
    ],
  },
  privacy: {
    title: '用户隐私政策',
    updated: '2026-12-19',
    items: [
      '<b>我们收集：</b>账号与加密后的密码、逝者姓名、家属联系人、礼金与支出记录、小票照片、操作日志、登录时间与 IP。',
      '<b>用途：</b>仅用于记账、核对、统计、打印与账号安全校验，不做任何营销推送，不用于任何其他目的。',
      '<b>数据存放：</b>账目与照片存放在加密的云端服务器，仅本账本的两个账号可访问；平台按行业常规做访问控制与备份，但不承诺绝对不出现故障。',
      '<b>可见范围：</b>同一账本的两个账号互相可见；系统管理员只能看到账号与案件状态，看不到账目金额。',
      '<b>不共享：</b>不向任何第三方出售、出租或共享你的数据，除法律法规要求或司法机关依法调取。',
      '<b>保留与删除：</b>账本存在期间保留；删除账本时账目与照片同步删除；云端备份可能在短期内留存后自动清除。',
      '<b>你的权利：</b>可自行修改密码、导出全部数据、随时删除账本。',
      '未成年人请在监护人指导下使用本服务。',
    ],
  },
};

function openDoc(key) {
  const d = DOCS[key];
  if (!d) return;
  sheet({
    title: `《${d.title}》`,
    wide: true,
    body: `<div class="doc-hint">最后更新 ${d.updated} · 白事账务 ${APP_VER}</div>
      <ol class="doc-list">${d.items.map((t) => `<li>${t}</li>`).join('')}</ol>
      <div class="doc-foot">点击下方按钮表示你已阅读并同意以上全部内容。</div>`,
    foot: `<button class="btn btn-primary btn-block" data-doc-ok>我已阅读并同意</button>`,
    onMount: (el) => {
      el.querySelector('[data-doc-ok]').onclick = () => {
        closeModal();
        const cb = $('#lg-agree');
        if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change')); }
      };
    },
  });
}

/* ---------- 使用说明 ---------- */
function helpHtml() {
  const sec = (id, title, inner) => `<section class="help-sec" id="help-${id}"><h2>${title}</h2>${inner}</section>`;
  const ul = (arr) => `<ul class="help-list">${arr.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return `
  <div class="help-toc">
    <b>目录</b>
    <a href="javascript:void 0" data-jump="help-what">这是什么</a>
    <a href="javascript:void 0" data-jump="help-account">账号与权限</a>
    <a href="javascript:void 0" data-jump="help-start">三分钟上手</a>
    <a href="javascript:void 0" data-jump="help-gift">记礼金</a>
    <a href="javascript:void 0" data-jump="help-exp">记支出</a>
    <a href="javascript:void 0" data-jump="help-rp">回礼红包</a>
    <a href="javascript:void 0" data-jump="help-cig">香烟台账</a>
    <a href="javascript:void 0" data-jump="help-day">每日核算</a>
    <a href="javascript:void 0" data-jump="help-print">打印与导出</a>
    <a href="javascript:void 0" data-jump="help-faq">常见问题</a>
  </div>
  ${sec(
    'what',
    '一、这是什么',
    `<p>给农村、县城办白事用的记账工具。<b>一次白事 = 一个账本（一个事件码）</b>，不同人家的账完全隔离。</p>
     ${ul([
       '记账人（一般是账房先生或管事的人）负责记每一笔礼金和支出。',
       '家属拿着自己的账号随时看账，不用问人，也不用等到晚上对账。',
       '金额、花圈数、回礼红包数、香烟余量都是自动算的，不用拿计算器。',
     ])}`
  )}
  ${sec(
    'account',
    '二、账号与权限',
    `<p>一个账本配两个账号，密码默认和账号一样：</p>
     ${ul([
       '<b>记账人</b>（账号形如 <code>JZ-事件码-01</code>）：能记礼金、记支出、补小票、管香烟、提交日结。',
       '<b>家属</b>（账号形如 <code>JS-事件码-01</code>）：<b>只能看，不能改</b>，但可以做三件事——确认当日账、审批大额支出、确认删除。',
       '同一账号可以在手机、平板、电脑同时登录，家里人一起看很方便。',
       '正式账号登录后可以自己改密码（试用账号不行，密码统一由管理员维护）。',
     ])}
     <div class="help-tip">建议：第一天就把密码改掉，改成只有自己知道。</div>`
  )}
  ${sec(
    'start',
    '三、三分钟上手',
    `${ul([
      '打开网址登录（或点登录页的「以记账人身份试用」）。',
      '进「支出/采购」，点 <b>＋ 记一笔支出</b>，填用途、物品、金额、采购人，能拍小票就拍一张。',
      '进「收入/礼金」，点 <b>＋ 记一笔礼金</b>，填姓名、金额，有人要回礼红包就勾「已回红包」填几个。',
      '晚上点「每日核算」，挑当天那一行<b>提交</b>；家属在自己手机上点<b>确认</b>，这一天就锁定了。',
      '事情办完，进「导出与设置」，导出 Excel、打印礼单和总结算单。',
    ])}`
  )}
  ${sec(
    'gift',
    '四、记礼金',
    `${ul([
      '<b>个人随礼</b>：填姓名、金额，选现金或微信。',
      '<b>单位／团体随礼</b>：先填单位名，再选两种记法——<br>·「单人」= 每个人各自填金额（5 个人 5 个数，合计自动加）；<br>·「共金额」= 只登记名字，整包填一个总数（5 人共 1000，就填一次 1000）。',
      '<b>回礼红包</b>：勾上「已回红包」，填回了几个，这几个会按「单个红包金额」算进支出，不用再单独记一笔支出。',
      '<b>花圈</b>：勾「送了花圈」填个数，会统计到总览的花圈卡。',
      '<b>礼炮花圈折价</b>：单位一共给 1000，其中 200 买了鞭炮，那就勾「礼炮花圈不计礼金」，现金只填 800、折价填 200。这样礼金合计只算 800，另外 200 单独统计、不混进现金。',
      '支持语音登记：说「张三 500 现金」就自动填好，说完核对一下再保存。',
    ])}`
  )}
  ${sec(
    'exp',
    '五、记支出',
    `${ul([
      '一次买多样就加行：每行填物品、单位、数量、单价，行总价自动算，最后整笔合计。',
      '用途分类可以选（祭祀用品、灵堂搭建、瓜子水果、棋牌纸笔、酒水香烟、烟火鞭炮、食材配料、人情工资），方便事后看钱花在哪。',
      '<b>发票照片</b>：可以拍纸质小票，也可以从相册选，最多 6 张，上传有进度条，传错了点图上的 ✕ 删掉。',
      '<b>忘了拍照</b>：事后点这一笔 → 「📷 补拍小票」即可。<b>一次买了好几样、当时都没拍</b>，用支出页顶部的「🖼 批量补小票」：勾选那几笔 → 选一张小票 → 一次贴到所有笔上。',
      '以前上传过但没保存成功的照片，点补拍弹层里的「🔎 从最近上传的照片里找」能捞回来。',
    ])}`
  )}
  ${sec(
    'rp',
    '六、回礼红包',
    `<p>先在「回礼/红包」页设两个数：<b>单个红包金额</b>（如 20 元）和<b>红包总数</b>（如 600 个）。</p>
     ${ul([
       '之后记礼金时勾「已回红包」填个数，就从这 600 个里扣，同时按 20 元/个计入支出合计。',
       '红包不够了，把「红包总数」改大再保存，已发个数不变，进度条自动重算。',
       '单独给帮忙人员的红包，不要再走这里，直接记「支出/采购」，用途选「人情工资」。',
     ])}
     <div class="help-tip">注意：改「单个红包金额」会连带改变之前所有勾过回礼红包那几天的支出金额。要改请等账都核完再改，或先解锁已确认的日期。</div>`
  )}
  ${sec(
    'cig',
    '七、香烟台账',
    `${ul([
      '先「入库」：填品牌、数量、入库人即可。',
      '办事情时「领用」：填领几包、谁领的、给谁抽。',
      '余量 = 入库 − 已确认领用 − 待家属确认，库存不够会直接拦住，并告诉你最多还能领几包。',
      '在「导出与设置」里可以打开「香烟领取审批」，之后每次领用都要家属同意才算数。',
    ])}`
  )}
  ${sec(
    'day',
    '八、每日核算（最关键的一步）',
    `${ul([
      '记完当天，进「每日核算」点当天那行<b>提交</b>，系统会把这天的礼金、支出固定成一份快照。',
      '家属在自己账号里点<b>确认</b>，这天就<b>锁定</b>了，记账人再想改要先申请解锁、家属同意才行。',
      '家属觉得不对，可以点<b>有异议</b>并写原因，记账人改完再提交一次。',
      '每天核一次，最后总账就不会打架；拖到最后一起核，错在哪天就找不出来了。',
    ])}`
  )}
  ${sec(
    'print',
    '九、打印与导出',
    `${ul([
      '<b>导出 Excel</b>：五个表——支出明细、收入明细、每日汇总、香烟台账、香烟领用，可直接给家属或存档。',
      '<b>打印礼单</b>：按日期列出所有随礼人，单位团体的名字合在一格里用括号括起来；含花圈与礼炮花圈记录。',
      '<b>打印支出采购</b>：所有采购明细，含回礼红包的个数和金额。',
      '<b>打印总结算单</b>：礼金、支出、结余、回礼红包、香烟、花圈一张纸看全，给主家过目签字用。',
    ])}`
  )}
  ${sec(
    'faq',
    '十、常见问题',
    `<div class="help-faq">
      <div><b>忘记密码了？</b>联系客服，管理员可以帮你重置成账号本身。</div>
      <div><b>记错了能改吗？</b>当天没被家属确认，直接点那一笔「修改」；已经确认的日子要先申请解锁。</div>
      <div><b>记错了能删吗？</b>不要删，点「作废」并写原因，作废的记录不参与合计，但留痕，事后查得到。</div>
      <div><b>大额支出为什么没进合计？</b>超过了设定的审批阈值，在等家属同意，总览顶部会有提示。</div>
      <div><b>小票照片点不开？</b>点一下图就会在当前页放大，再点一下任意位置关闭。</div>
      <div><b>试用数据能带走吗？</b>不能。试用账本是公共的，随时可能被清空，正式数据请申请开通后用新账本记。</div>
    </div>`
  )}`;
}

function bindHelpToc() {
  $$('[data-jump]').forEach((a) => {
    a.onclick = () => {
      const el = document.getElementById(a.dataset.jump);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
}

async function renderHelp() {
  const inner = helpHtml();
  if (!S.me) {
    $('#app').innerHTML = `<div class="auth-wrap help-page">
      <div class="help-shell">
        <div class="help-head">
          <div class="hero-logo">白事账务 · 使用说明</div>
          <a class="hero-help" href="#/">← 返回登录</a>
        </div>
        ${inner}
      </div>
    </div>`;
    bindHelpToc();
    return;
  }
  await viewShell('使用说明');
  $('#content').innerHTML = `<div class="card help-card">${inner}</div>`;
  bindHelpToc();
}

/* ---------- 注册（推荐码开通） ---------- */
function renderRegister() {
  $('#app').innerHTML = `
  <div class="auth-wrap">
    <div class="auth-card" style="max-width:440px">
      <h1 style="font-size:20px">免费开通账号使用</h1>
      <div class="sub">填一个推荐码，1 分钟开通属于你家的账本</div>
      <div class="divider"></div>
      <div class="field"><label>推荐码</label>
        <input class="input" id="rg-code" placeholder="8 位推荐码，如 7K3M9ABC" autocapitalize="characters" />
        <button type="button" class="qr-link" data-qr>📷 点击微信扫码，联系客服免费获取推荐码</button>
      </div>
      <div class="field"><label>逝者姓名</label>
        <input class="input" id="rg-name" placeholder="用于区分不同事件" maxlength="30" /></div>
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
  const qb = $('[data-qr]');
  if (qb)
    qb.onclick = () =>
      sheet({
        title: '加客服微信，免费领推荐码',
        body: `<div class="qr-modal"><img src="${WX_QR}" alt="客服微信二维码" /></div>
          <div class="qr-modal-tip">扫码后说「开通白事账务」即可。</div>`,
        foot: `<button class="btn btn-block" data-qr-close>关闭</button>`,
        onMount: (el) => {
          el.querySelector('[data-qr-close]').onclick = () => closeModal();
        },
      });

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
  const items = NAV.map((n) => {
    let extra = '';
    if (n.k === 'days' && S.todo.days > 0) extra = ` <span class="badge" style="background:var(--accent);color:#fff;border-color:var(--accent)">${S.todo.days}</span>`;
    let before = '';
    if (n.k === 'export' && S.me.role === 'family') {
      before = `<div class="nav-item ${S.route === 'screen' ? 'active' : ''}" data-nav="screen"><span class="ico">📺</span>随礼电子屏</div>`;
    }
    return `${before}<div class="nav-item ${S.route === n.k ? 'active' : ''}" data-nav="${n.k}"><span class="ico">${n.ico}</span>${n.label}${extra}</div>`;
  }).join('');
  return items +
    `<div class="nav-item ${S.route === 'help' ? 'active' : ''}" data-nav="help"><span class="ico">?</span>使用说明</div>`;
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
      let before = '';
      if (n.k === 'export' && role === 'family') {
        before = `<div class="tab ${S.route === 'screen' ? 'active' : ''}" data-nav="screen"><span class="ico">📺</span>大屏</div>`;
      }
      return `${before}<div class="tab ${S.route === n.k ? 'active' : ''}" data-nav="${n.k}"><span class="ico" style="position:relative">${n.ico}${dot}</span>${n.short || n.label}</div>`;
    })
    .join('');

  return `<div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="carve-ring"><span class="carve">奠</span></div>
        <div class="logo">白事账务</div>
        <div class="sub">${esc(c.deceased_name || '')}${c.code ? ' · ' + esc(c.code) : ''}</div>
      </div>
      ${navHtml()}
      <div class="foot">
        <div>${roleTxt}：${esc(S.me.username)}</div>
        <div class="ver">白事账务 ${APP_VER}</div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="carve-ring"><span class="carve">奠</span></div>
        <div class="grow" style="flex:1;min-width:0">
          <div class="title">${esc(title || '')}</div>
          <div class="meta">${esc(c.deceased_name || '系统管理')}${c.code ? ' · ' + esc(c.code) : ''}</div>
        </div>
        <span class="badge ${roleCls}">${roleTxt}</span>
        <button class="btn btn-sm no-print" data-logout style="min-height:32px;padding:4px 10px">退出</button>
      </header>
      ${S.me && S.me.demo ? `<div class="demo-bar">🧪 <b>试用账本</b> · 这是公开的演示数据，谁都能改，别填真实姓名和金额。<a href="#/help" data-nav="help">看使用说明 →</a></div>` : ''}
      <main class="content" id="content">${inner}</main>
      <div class="ver-line">白事账务 ${APP_VER}</div>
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
      stopGiftVoiceWatcher();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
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
    split: renderSplit,
    days: renderDays,
    export: renderExport,
    help: renderHelp,
    screen: renderGiftScreen,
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
  const expOk = (d.today_expenses || []).filter((x) => x.status === 'normal');
  const expVoid = (d.today_expenses || []).length - expOk.length;
  const giftOk = (d.today_gifts || []).filter((x) => x.status === 'normal');
  const giftVoid = (d.today_gifts || []).length - giftOk.length;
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
              (x) => {
                let p = {};
                try { p = JSON.parse(x.payload || '{}'); } catch {}
                const label = x.type === 'expense' ? '大额支出待审批'
                  : x.type === 'cig_out' ? '香烟领取待审批'
                  : x.type === 'cig_in_edit' ? '香烟入库修改待确认'
                  : x.type === 'partner_edit' ? '出资人信息待确认'
                  : x.type === 'partner_delete' ? '删除出资人待确认'
                  : x.type === 'contrib_edit' ? '出资记录修改待确认'
                  : x.type === 'contrib_delete' ? '删除出资记录待确认'
                  : '解锁申请待处理';
                const sub = x.type === 'expense' ? '超出阈值的一笔支出'
                  : x.type === 'cig_out' ? `${p.name || '香烟'} ${p.qty || ''} ${p.unit || ''}`
                  : x.type === 'cig_in_edit' ? `${(p.before && p.before.name) || ''} 入库信息修改`
                  : x.type === 'partner_edit' ? `${(p.after && p.after.name) || ''} 信息修改`
                  : x.type === 'partner_delete' ? `${p.name || ''} 连同名下出资一并删除`
                  : x.type === 'contrib_edit' ? `${p.partner_name || ''} 出资记录修改`
                  : x.type === 'contrib_delete' ? `${p.partner_name || ''} 一笔出资删除`
                  : (p.day || '');
                return `<div class="row"><div class="grow"><div class="t">${esc(label)}</div>
              <div class="s">${esc(sub)}</div></div>
              <button class="btn btn-sm" data-goappr="1">查看</button></div>`;
              }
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
      <div class="day-sub">${shortDate(d.today)} · ${expOk.length} 笔${expVoid ? `（${expVoid} 笔已作废）` : ''} · ${money(expOk.reduce((s2, x) => s2 + x.total_cents, 0))}</div>
      <div class="list scroll-y fade-y">
        ${
          (d.today_expenses || []).length
            ? d.today_expenses
                .map(
                  (x, i) => `<div class="row"><span class="row-no">${i + 1}</span><div class="grow"><div class="t">${esc(x.item_name)}</div>
                <div class="s">${x.buyer ? esc(x.buyer) : '未填采购人'}${x.status === 'pending' ? ' <span class="tag pending">待审批</span>' : ''}${x.status === 'void' ? ' <span class="tag void">作废</span>' : ''}</div></div>
                <div class="amt out${x.status === 'void' ? ' dim' : ''}">${money(x.total_cents)}</div></div>`
                )
                .join('')
            : `<div class="empty" style="padding:22px"><div class="big">－</div>今天还没有支出</div>`
        }
      </div>
      ${foldBlock('exp', '更早的支出', d.older_expense_days || [])}
    </div>

    <div class="card">
      <div class="card-head"><h3>今日随礼</h3><a href="#/gifts" data-nav="gifts" class="muted">全部 →</a></div>
      <div class="day-sub">${shortDate(d.today)} · ${giftOk.length} 笔${giftVoid ? `（${giftVoid} 笔已作废）` : ''} · ${money(giftOk.reduce((s2, x) => s2 + x.total_cents, 0))}</div>
      <div class="list scroll-y fade-y">
        ${
          (d.today_gifts || []).length
            ? d.today_gifts
                .map(
                  (x, i) => `<div class="row"><span class="row-no">${i + 1}</span><div class="grow"><div class="t">${esc(
                    x.type === 'group' ? x.group_name : x.first_name || '—'
                  )}${x.type === 'group' ? ` <span class="tag">${x.member_count}人</span>` : ''}</div>
                <div class="s">${payLabel(x.pay_method)}${x.packet_count ? ' · 回礼红包 ' + x.packet_count + ' 个' : ''}${x.wreath_cents ? ' · <span class="hl-wreath">礼炮花圈 ' + money(x.wreath_cents) + ' 不计现金</span>' : ''}${x.status === 'void' ? ' <span class="tag void">作废</span>' : ''}</div></div>
                <div class="amt in${x.status === 'void' ? ' dim' : ''}">${money(x.total_cents)}</div></div>`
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
