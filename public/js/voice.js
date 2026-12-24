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
   单额团体（每人各填各的）：先报一次单位名，再逐人报「人名 + 金额」 —— 城东村委会 团体随礼；钱一 吊唁随礼 贰佰元，孙二 吊唁随礼 叁佰元 */
function giftSpeechLines(g) {
  const ms = (g.members || []).filter((m) => m && m.name);
  const isEachGroup = g.type === 'group' && g.amount_mode === 'each' && ms.length > 1;

  if (isEachGroup) {
    // 单额团体：单位/团体名只报一次，再逐人报「人名 + 金额」
    const lines = g.group_name ? [`${g.group_name} 团体随礼`] : [];
    ms.forEach((m) => {
      const upper = cnUpper(m.amount_cents);
      lines.push(upper ? `${m.name} 吊唁随礼 ${upper}` : `${m.name} 送花圈`);
    });
    return lines;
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

/* 语音列表是异步加载的：先取一次，再监听 voiceschanged 缓存，避免冷启动取到空列表 */
let cachedVoices = [];
function refreshVoices() {
  if (!('speechSynthesis' in window)) return;
  cachedVoices = window.speechSynthesis.getVoices() || [];
}
if ('speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.onvoiceschanged = refreshVoices;
}

function pickZhVoice() {
  const list = cachedVoices.length
    ? cachedVoices
    : (('speechSynthesis' in window && window.speechSynthesis.getVoices()) || []);
  return list.find((v) => /zh[-_]?cn|cmn/i.test(v.lang || ''))
    || list.find((v) => /zh|cmn/i.test(v.lang || ''))
    || null;
}

/* iOS/iPadOS（Safari /  iPad 上的 Chrome 同为 WebKit）：第一次 speak() 必须发生在真实
   触摸/点击手势里，由定时器或异步回调发起的播报会被系统静默丢弃、不报错。
   首次交互时用一句静音空语音解锁语音引擎，之后轮询进来的新礼播报才能出声。 */
let voiceUnlocked = false;
function unlockVoice() {
  if (!('speechSynthesis' in window) || voiceUnlocked) return;
  voiceUnlocked = true;
  try {
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    u.lang = 'zh-CN';
    window.speechSynthesis.speak(u);
  } catch {}
}
if (typeof document !== 'undefined') {
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((ev) =>
    document.addEventListener(ev, unlockVoice, { once: true, passive: true })
  );
}

/* 串行排队：一句念完再念下一句；不再每条先 cancel() 再 speak()，避免 WebKit 上
   cancel 异步把刚排队的语音一起取消掉的竞态。 */
let speakQueue = [];
let speaking = false;
function pumpSpeak() {
  if (speaking || !speakQueue.length) return;
  if (!('speechSynthesis' in window)) { speakQueue = []; return; }
  const say = speakQueue.shift();
  speaking = true;
  try {
    const syn = window.speechSynthesis;
    if (syn.resume) syn.resume();
    const u = new SpeechSynthesisUtterance(say);
    u.lang = 'zh-CN';
    u.rate = 1;
    u.pitch = 1;
    const v = pickZhVoice();
    if (v) u.voice = v;
    const done = () => { speaking = false; pumpSpeak(); };
    u.onend = done;
    u.onerror = done;
    syn.speak(u);
  } catch (e) {
    speaking = false;
    pumpSpeak();
  }
}

function enqueueSpeak(text) {
  if (!voiceOn()) return;
  if (!('speechSynthesis' in window)) return;
  const say = String(text || '').trim();
  if (!say) return;
  speakQueue.push(say);
  pumpSpeak();
}

function speakText(text) {
  enqueueSpeak(text);
}

/* 一笔礼可能多条（单额团体逐人）：打断上一笔、清空旧排队，再顺序念本笔。
   cancel 在 WebKit 上是异步的，稍等再排下一句，避免刚排队就被一起取消。 */
function speakGift(g) {
  if (!voiceOn()) return;
  const lines = giftSpeechLines(g).map((s) => String(s || '').trim()).filter(Boolean);
  if (!lines.length) return;
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch {}
    speakQueue = [];
    speaking = false;
  }
  speakQueue.push(...lines);
  setTimeout(pumpSpeak, 60);
}

/* 大屏开关点开时当场念一句测试音，便于当场确认语音是否出声 */
function voiceTest() {
  enqueueSpeak('语音播报测试');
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
