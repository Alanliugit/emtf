/* ---------- 语音播报（浏览器本机 TTS，不联网、不加外部依赖） ---------- */
const VOICE_KEY = 'emtf_voice_on';

function voiceOn() {
  try { return localStorage.getItem(VOICE_KEY) !== '0'; } catch { return true; }
}

function setVoiceOn(on) {
  try { localStorage.setItem(VOICE_KEY, on ? '1' : '0'); } catch {}
  window.dispatchEvent(new CustomEvent('emtf-voice-toggle', { detail: { on } }));
}

/* 金额（分）转大写念稿，不带「整」：500 → 伍佰元；1000 → 壹仟元；200 → 贰佰元 */
function yuanToUpper(n) {
  const dig = '零壹贰叁肆伍陆柒捌玖';
  const unit = ['', '拾', '佰', '仟'];
  const secUnit = ['', '万', '亿'];
  if (n <= 0) return '';
  const groups = [];
  let rest = n;
  while (rest > 0) { groups.unshift(rest % 10000); rest = Math.floor(rest / 10000); }
  let out = '';
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    if (g === 0) { out += '零'; continue; }
    let gs = '';
    const str = String(g);
    for (let i = 0; i < str.length; i++) {
      const d = Number(str[i]);
      const u = unit[str.length - 1 - i];
      if (d === 0) { gs += '零'; continue; }
      gs += dig[d] + u;
    }
    gs = gs.replace(/零+/g, '零').replace(/^零|零$/g, '');
    out += gs + secUnit[groups.length - 1 - gi];
  }
  return out.replace(/零+/g, '零').replace(/^零|零$/g, '');
}

function cnUpper(cents) {
  const total = Math.round(Number(cents) || 0);
  if (total <= 0) return '';
  const yuan = Math.floor(total / 100);
  const jiao = Math.floor((total % 100) / 10);
  const fen = total % 10;
  const dig = '零壹贰叁肆伍陆柒捌玖';
  let s = yuan > 0 ? yuanToUpper(yuan) + '元' : '';
  if (jiao > 0) s += dig[jiao] + '角';
  if (fen > 0) s += dig[fen] + '分';
  return s;
}

/* 组装一笔随礼的播报文案（可返回多条，逐句念）：
   个人：王建国 吊唁随礼 伍佰元
   共额团体：城东村委会 团体随礼，王建国、李秀英，共壹仟元
   单额团体（每人各填各的）：逐条念，带单位名 —— 城东村委会 张三 吊唁随礼 贰佰元，城东村委会 李四 吊唁随礼 叁佰元 */
function giftSpeechLines(g) {
  const ms = (g.members || []).filter((m) => m && m.name);
  const isEachGroup = g.type === 'group' && g.amount_mode === 'each' && ms.length > 1;

  if (isEachGroup) {
    return ms.map((m) => {
      const upper = cnUpper(m.amount_cents);
      const who = g.group_name ? `${g.group_name} ${m.name}` : m.name;
      return upper ? `${who} 吊唁随礼 ${upper}` : `${who} 送花圈`;
    });
  }

  if (g.type === 'group' && g.group_name) {
    const names = ms.map((m) => m.name).join('、');
    const upper = cnUpper(g.total_cents);
    const head = `${g.group_name} 团体随礼`;
    if (upper) return [names ? `${head}，${names}，共${upper}` : `${head}，共${upper}`];
    return [names ? `${head}，${names}，送花圈` : `${head} 送花圈`];
  }

  const name = (ms[0] && ms[0].name) || g.group_name || '随礼人';
  const upper = cnUpper(g.total_cents);
  return [upper ? `${name} 吊唁随礼 ${upper}` : `${name} 送花圈`];
}

function giftSpeechText(g) {
  return giftSpeechLines(g).join('；');
}

function speakText(text) {
  if (!voiceOn()) return;
  if (!('speechSynthesis' in window)) return;
  const say = String(text || '').trim();
  if (!say) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(say);
    u.lang = 'zh-CN';
    u.rate = 1;
    u.pitch = 1;
    const zh = (window.speechSynthesis.getVoices() || []).find((v) => /zh|cmn/i.test(v.lang || ''));
    if (zh) u.voice = zh;
    window.speechSynthesis.speak(u);
  } catch {}
}

function speakGift(g) {
  giftSpeechLines(g).forEach(speakText);
}

/* 全局语音播报：登录后在各页面后台监听新登记的 normal 礼金（家属、记账人都生效）。
   注：手机锁屏 / 浏览器切后台后系统会暂停网页语音，属平台限制，无法在纯网页内绕过。 */
let voiceWatchTimer = null;
const voiceSeen = new Set();

/* 第一次轮询只静默记录已有礼金，不念旧礼；之后只播报新出现的 normal 礼金 */
let voiceBaselineDone = false;

async function pollGiftsForVoice() {
  try {
    const r = await api('/api/gifts');
    const items = r.items || [];
    // 大屏页面由大屏自己负责「新登记高亮 + 播报」，这里只把已有礼金记入已见，避免退出大屏后重复念
    if (typeof S !== 'undefined' && S.route === 'screen') {
      for (const g of items) voiceSeen.add(g.id);
      return;
    }
    if (!voiceBaselineDone) {
      for (const g of items) voiceSeen.add(g.id);
      voiceBaselineDone = true;
      return;
    }
    for (const g of items) {
      if (!voiceSeen.has(g.id)) {
        voiceSeen.add(g.id);
        if (g.status === 'normal') speakGift(g);
      }
    }
  } catch {}
}

function startGiftVoiceWatcher() {
  if (voiceWatchTimer) return;
  voiceSeen.clear();
  voiceBaselineDone = false;
  pollGiftsForVoice();
  voiceWatchTimer = setInterval(pollGiftsForVoice, 3000);
}

function stopGiftVoiceWatcher() {
  clearInterval(voiceWatchTimer);
  voiceWatchTimer = null;
  voiceSeen.clear();
  voiceBaselineDone = false;
}

/* 登记后本机已当场播报，把这条记进已播报集合，避免轮询再次播报 */
function markVoiceSeen(id) {
  if (id != null) voiceSeen.add(id);
}
