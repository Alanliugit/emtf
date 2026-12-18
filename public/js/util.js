/* ---------- 通用工具 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const money = (cents, symbol = true) => {
  const n = (Number(cents) || 0) / 100;
  const s = n.toLocaleString('zh-CN', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return (symbol ? '¥' : '') + s;
};
const yuanNum = (cents) => Math.round(Number(cents) || 0) / 100;

const todayStr = () => {
  // 统一按北京时间（UTC+8）取“今天”，避免服务器/设备时区差异导致记账日期错一天
  const p = (n) => String(n).padStart(2, '0');
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
};
const localTime = (iso) =>
  iso ? new Date(iso).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }) : '';
const shortDate = (d) => {
  if (!d) return '';
  const [y, m, dd] = d.split('-');
  const wd = '日一二三四五六'[new Date(`${d}T00:00:00`).getDay()];
  return `${Number(m)}月${Number(dd)}日 周${wd}`;
};

const PAY = { cash: '现金', wechat: '微信', alipay: '支付宝', credit: '赊账' };
const payLabel = (p) => PAY[p] || p || '现金';

/* ---------- 网络 ---------- */
async function api(path, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const res = await fetch(path, {
    method: opts.method || 'GET',
    credentials: 'same-origin',
    headers: isForm || !opts.body ? {} : { 'content-type': 'application/json' },
    body: isForm ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (res.status === 401) {
    if (typeof S !== 'undefined' && S.route !== 'login') {
      S.me = null;
      renderLogin();
    }
    throw new Error(data.error || '登录已过期');
  }
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

/* ---------- 提示 ---------- */
let toastTimer = null;
function toast(msg) {
  const root = $('#toast-root');
  root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (root.innerHTML = ''), 2400);
}

/* ---------- 弹层 ---------- */
function closeModal() {
  $('#modal-root').innerHTML = '';
}
function sheet({ title, body, foot = '', onMount, wide = false }) {
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="mask" data-mask>
      <div class="sheet" style="${wide ? 'max-width:720px' : ''}">
        <div class="sheet-head"><h3>${esc(title)}</h3><button class="x" data-close>×</button></div>
        <div class="sheet-body">${body}</div>
        ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
      </div>
    </div>`;
  root.querySelector('[data-close]').onclick = closeModal;
  const mask = root.querySelector('[data-mask]');
  mask.onclick = (e) => {
    if (e.target === mask) closeModal();
  };
  const el = root.querySelector('.sheet');
  if (onMount) onMount(el, root);
  return el;
}

function confirmSheet(title, text, okText = '确认', danger = false) {
  return new Promise((resolve) => {
    sheet({
      title,
      body: `<div style="font-size:14.5px;line-height:1.7;color:var(--ink-2)">${text}</div>`,
      foot: `<button class="btn btn-block" data-no>取消</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-block" data-yes>${esc(okText)}</button>`,
      onMount: (el) => {
        el.querySelector('[data-no]').onclick = () => {
          closeModal();
          resolve(false);
        };
        el.querySelector('[data-yes]').onclick = () => {
          closeModal();
          resolve(true);
        };
      },
    });
  });
}

/* ---------- 图片压缩上传 ---------- */
async function compressImage(file, max = 1600, quality = 0.82) {
  if (!file.type || !file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob) return file;
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

async function uploadImage(file) {
  const small = await compressImage(file);
  const fd = new FormData();
  fd.append('file', small);
  const r = await api('/api/upload', { method: 'POST', body: fd });
  return r.key;
}

/**
 * 带进度的上传：先压缩（回调 onProgress(0, 'compress')），再用 XHR 传，回调真实百分比。
 * onProgress(pct 0~1, stage: 'compress' | 'upload')
 */
async function uploadImageProgress(file, onProgress) {
  onProgress && onProgress(0, 'compress');
  const small = await compressImage(file);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload', true);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.min(0.99, e.loaded / e.total), 'upload');
    };
    xhr.onload = () => {
      let j = {};
      try {
        j = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && j.ok) {
        onProgress && onProgress(1, 'upload');
        resolve(j.key);
      } else if (xhr.status === 401) {
        if (typeof S !== 'undefined') {
          S.me = null;
          renderLogin();
        }
        reject(new Error('登录已过期'));
      } else {
        reject(new Error(j.error || '上传失败'));
      }
    };
    xhr.onerror = () => reject(new Error('网络不稳定，上传失败，请重试'));
    const fd = new FormData();
    fd.append('file', small);
    xhr.send(fd);
  });
}
