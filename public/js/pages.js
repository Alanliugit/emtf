/* ================= 各页面 ================= */

/* 看大图：站内浮层，手机/平板不会新开窗口跳走 */
function showImage(src) {
  if (!src) return;
  let w = document.getElementById('img-viewer');
  if (!w) {
    w = document.createElement('div');
    w.id = 'img-viewer';
    w.innerHTML =
      '<img alt="小票大图"><button class="iv-x" type="button" aria-label="关闭">✕</button>';
    document.body.appendChild(w);
    w.addEventListener('click', () => {
      w.classList.remove('on');
      document.body.style.overflow = '';
    });
  }
  w.querySelector('img').src = src;
  w.classList.add('on');
  document.body.style.overflow = 'hidden';
}
const CATS = ['祭祀用品', '灵堂搭建', '瓜子水果', '棋牌纸笔', '酒水香烟', '烟火鞭炮', '食材配料', '人情工资'];
const isWriter = () => S.me && S.me.role === 'bookkeeper';
const isFamily = () => S.me && S.me.role === 'family';

async function viewShell(title) {
  $('#app').innerHTML = shellHtml('<div class="empty">加载中…</div>', title);
  bindShell();
}

function dayGroup(rows, key = 'entry_date') {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key]).push(r);
  }
  return [...map.entries()];
}

/* ================= 支出 ================= */
async function renderExpenses(silent) {
  if (!silent) await viewShell('支出 / 采购');
  const content = $('#content');
  if (!content) return;
  let d;
  try {
    d = await api('/api/expenses');
  } catch (e) {
    return toast(e.message);
  }
  const items = d.items || [];
  const live = items.filter((x) => x.status === 'normal');
  const total = live.reduce((s, x) => s + x.total_cents, 0);
  const cash = live.filter((x) => x.pay_method === 'cash').reduce((s, x) => s + x.total_cents, 0);
  const cats = [...new Set(items.map((x) => x.category || '其他'))].filter((c) => !CATS.includes(c) && c !== '其他');

  content.innerHTML = `
    <div class="card" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      <div style="flex:1;min-width:140px">
        <div class="muted">支出合计</div>
        <div style="font-size:24px;font-weight:650;color:var(--accent);font-variant-numeric:tabular-nums">${money(total)}</div>
        <div class="muted" style="margin-top:2px">${live.length} 笔 · 现金 ${money(cash)} · 微信等 ${money(total - cash)}</div>
      </div>
      ${
        isWriter()
          ? `<div class="btn-row" style="gap:8px">
              <button class="btn btn-primary" data-add>＋ 记一笔支出</button>
              <button class="btn" data-bulkfile>🖼 批量补小票</button>
            </div>`
          : ''
      }
    </div>

    <div class="card">
      <input class="input" id="exp-q" placeholder="搜物品 / 采购人 / 备注" value="${esc((S.q && S.q.exp) || '')}">
      <div class="chips">
        ${['全部', ...CATS, ...cats]
          .filter((c, i, a) => a.indexOf(c) === i)
          .map((c) => `<button class="chip ${(S.cat || '全部') === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`)
          .join('')}
      </div>
      <div class="muted" id="exp-filtertip" style="font-size:12.5px;margin-top:6px"></div>
    </div>
    <div id="exp-list"></div>
    <div style="height:10px"></div>`;

  const qEl = $('#exp-q');
  const listBox = $('#exp-list');
  const tipEl = $('#exp-filtertip');

  const renderList = () => {
    const kw = ((S.q && S.q.exp) || '').trim();
    const cat = S.cat || '全部';
    const rows = items.filter((x) => {
      if (cat !== '全部' && (x.category || '其他') !== cat) return false;
      if (!kw) return true;
      return [x.item_name, x.buyer, x.note, x.category, String(x.entry_date)].some((t) => (t || '').includes(kw));
    });
    const liveSum = rows.filter((x) => x.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
    tipEl.textContent =
      (kw || cat !== '全部')
        ? `筛选结果：${[kw ? `含「${kw}」` : '', cat !== '全部' ? cat : ''].filter(Boolean).join(' · ')} — ${rows.length} 笔 · ${money(liveSum)}`
        : `全部 ${rows.length} 笔，可按分类点选查看花了多少`;
    const gs = dayGroup(rows);
    listBox.innerHTML = gs.length
      ? gs
          .map(([day, list]) => {
            const sum = list.filter((r) => r.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
            return `<div class="card">
              <div class="day-head"><span class="d">${esc(shortDate(day))}</span>
                <span style="margin-left:auto">支出 <b style="color:var(--accent)">${money(sum)}</b> · ${list.length} 笔</span></div>
              <div class="list">
                ${list
                  .map(
                    (x, ri) => `<div class="row" data-exp="${x.id}" style="cursor:pointer">
                      <span class="row-no">${ri + 1}</span>
                      <div class="grow">
                        <div class="t">${esc(x.item_name)} ${x.status === 'void' ? '<span class="tag void">已作废</span>' : ''}${x.status === 'pending' ? '<span class="tag pending">待家属审批</span>' : ''}${x.status === 'rejected' ? '<span class="tag rejected">未通过</span>' : ''}</div>
                        <div class="s">${x.qty}${esc(x.unit || '')} × ${money(x.unit_price_cents)} · ${esc(x.category || '其他')}${
                          x.buyer ? ' · ' + esc(x.buyer) : ''
                        } ${x.file_count ? ' · <span title="发票">📎' + x.file_count + '</span>' : ''}</div>
                      </div>
                      <div class="amt out">${money(x.total_cents)}</div>
                    </div>`
                  )
                  .join('')}
              </div>
            </div>`;
          })
          .join('')
      : `<div class="card"><div class="empty"><div class="big">−</div>${kw || cat !== '全部' ? '没有符合条件的结果' : `还没有支出记录${isWriter() ? '<br>点上方按钮记第一笔' : ''}`}</div></div>`;
    $$('[data-exp]', listBox).forEach((el) => {
      el.onclick = () => openExpenseDetail(items.find((x) => x.id === el.dataset.exp));
    });
  };

  qEl.oninput = () => {
    S.q = S.q || {};
    S.q.exp = qEl.value;
    renderList();
  };
  $$('[data-cat]', content).forEach((b) => {
    b.onclick = () => {
      S.cat = b.dataset.cat;
      $$('[data-cat]', content).forEach((x) => x.classList.toggle('on', x === b));
      renderList();
    };
  });
  renderList();

  const add = $('[data-add]');
  if (add) add.onclick = () => openExpenseForm(null, () => renderExpenses());
  const bulk = $('[data-bulkfile]');
  if (bulk) bulk.onclick = () => openBulkFiles(items, () => renderExpenses());
}

async function openExpenseForm(exp, cb) {
  const isEdit = !!exp;
  let files = [];
  if (isEdit) {
    try {
      const r = await api(`/api/expenses/${exp.id}/files`);
      files = r.items || [];
    } catch {}
  }
  const e = exp || { entry_date: todayStr(), category: CATS[0], qty: 1, unit: '', pay_method: 'cash', item_name: '', buyer: '', note: '', unit_price_cents: 0, total_cents: 0 };
  const catInList = CATS.includes(e.category);
  // 分摊人名单：采购人从名单里选，名字写错/别称才不会在结算时匹配不上
  let partnerItems = [];
  try {
    const pr = await api('/api/partners');
    partnerItems = pr.items || [];
  } catch {}
  const buyerInList = partnerItems.some((p) => p.name === e.buyer);

  sheet({
    title: isEdit ? '修改支出' : '记一笔支出',
    wide: true,
    body: `
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" id="f-date" type="date" value="${esc(e.entry_date)}"></div>
        <div class="field"><label>用途 / 分类</label>
          <select class="select" id="f-cat">
            ${CATS.map((c) => `<option ${c === e.category ? 'selected' : ''}>${c}</option>`).join('')}
            <option value="__custom" ${catInList ? '' : 'selected'}>自定义…</option>
          </select>
        </div>
      </div>
      <div class="field" id="f-catwrap" style="display:${catInList ? 'none' : 'block'}">
        <input class="input" id="f-cat-input" placeholder="自己写一个用途，如 抬棺人工" value="${catInList ? '' : esc(e.category || '')}">
      </div>

      <div class="field">
        <div style="display:flex;align-items:center;margin-bottom:6px">
          <span style="font-size:13px;color:var(--ink-2);font-weight:500;flex:1">物品明细</span>
          <button class="btn btn-sm" id="f-additem" type="button">＋ 加一行</button>
        </div>
        <div class="items-head">
          <span>#</span><span>物品名称</span><span>单位</span><span>数量</span><span>单价</span><span>总价</span><span></span>
        </div>
        <div id="f-items"></div>
        <div class="card" style="box-shadow:none;background:var(--surface-2);padding:10px 14px;margin-top:6px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="muted">这一笔合计</span>
            <b style="font-size:19px;color:var(--accent)" id="f-sum">¥0</b>
          </div>
        </div>
      </div>

      <div class="grid2">
        <div class="field"><label>采购人</label>
          <select class="select" id="f-buyer">
            <option value="">（未填 / 其他人）</option>
            ${partnerItems.map((p) => `<option value="${esc(p.name)}" ${e.buyer === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            ${e.buyer && !buyerInList ? `<option value="${esc(e.buyer)}" selected>${esc(e.buyer)}</option>` : ''}
          </select>
        </div>
        <div class="field"><label>支付方式</label>
          <select class="select" id="f-pay">${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${k === e.pay_method ? 'selected' : ''}>${v}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>发票照片（最多 6 张）</label>
        <label class="upload-box" style="display:block">📷 拍照 / 选择照片（可一次多选）<input type="file" accept="image/*" capture="environment" multiple id="f-file" style="display:none"></label>
        <div class="up-prog" id="f-prog" style="display:none">
          <div class="up-bar"><i id="f-prog-i"></i></div>
          <div class="up-txt" id="f-prog-t">准备上传…</div>
        </div>
        <div class="thumbs" id="f-thumbs"></div>
        <div class="inline-hint">传错了点照片上的 × 删掉即可。</div>
      </div>
      <div class="field"><label>备注</label><textarea class="input" id="f-note" placeholder="选填">${esc(e.note || '')}</textarea></div>
      ${S.caseInfo && S.caseInfo.threshold_cents ? `<div class="inline-hint">单笔 ≥ ${money(S.caseInfo.threshold_cents)} 将自动进入家属审批（按一行一个金额算）</div>` : ''}
    `,
    foot: `<button class="btn btn-block" data-close2>取消</button><button class="btn btn-primary btn-block" data-save>保存</button>`,
    onMount: (el) => {
      const keys = [...files];
      let rows = [
        {
          name: e.item_name || '',
          unit: e.unit || '',
          qty: e.qty || 1,
          price: e.unit_price_cents ? e.unit_price_cents / 100 : 0,
          total: e.total_cents ? e.total_cents / 100 : 0,
          manual: !!e.total_cents && Math.abs((e.qty || 1) * ((e.unit_price_cents || 0) / 100) - e.total_cents / 100) > 0.01,
        },
      ];
      const sumEl = el.querySelector('#f-sum');

      const refreshSum = () => {
        const t = rows.reduce((s, r) => s + (Number(r.total) || 0), 0);
        sumEl.textContent = money(Math.round(t * 100));
      };

      const renderRows = () => {
        const box = el.querySelector('#f-items');
        box.innerHTML = rows
          .map(
            (r, i) => `<div class="item-row">
            <span class="row-no">${i + 1}</span>
            <input class="input it-name" data-in="${i}" placeholder="物品，如 中华烟" value="${esc(r.name)}">
            <div class="it-nums">
              <label class="cell"><span class="cell-lbl">单位</span><input class="input" data-iu="${i}" placeholder="单位" value="${esc(r.unit)}"></label>
              <label class="cell"><span class="cell-lbl">数量</span><input class="input" data-iq="${i}" type="number" inputmode="decimal" step="0.01" placeholder="数量" value="${r.qty || ''}"></label>
              <label class="cell"><span class="cell-lbl">单价</span><input class="input" data-ip="${i}" type="number" inputmode="decimal" step="0.01" placeholder="单价" value="${r.price || ''}"></label>
              <label class="cell"><span class="cell-lbl">总价</span><input class="input" data-it="${i}" type="number" inputmode="decimal" step="0.01" placeholder="总价" value="${r.total || ''}"></label>
            </div>
            ${rows.length > 1 ? `<button class="btn btn-sm it-del" data-idel="${i}">×</button>` : '<span class="it-del"></span>'}
          </div>`
          )
          .join('');
        $$('[data-in]', box).forEach((inp) => (inp.oninput = () => { rows[+inp.dataset.in].name = inp.value; }));
        $$('[data-iu]', box).forEach((inp) => (inp.oninput = () => { rows[+inp.dataset.iu].unit = inp.value; }));
        $$('[data-iq]', box).forEach((inp) => (inp.oninput = () => {
          const r = rows[+inp.dataset.iq];
          r.qty = Number(inp.value) || 0;
          if (!r.manual) r.total = +((r.qty || 0) * (r.price || 0)).toFixed(2);
          const t = box.querySelector(`[data-it="${inp.dataset.iq}"]`);
          if (t) t.value = r.total || '';
          refreshSum();
        }));
        $$('[data-ip]', box).forEach((inp) => (inp.oninput = () => {
          const r = rows[+inp.dataset.ip];
          r.price = Number(inp.value) || 0;
          if (!r.manual) r.total = +((r.qty || 0) * (r.price || 0)).toFixed(2);
          const t = box.querySelector(`[data-it="${inp.dataset.ip}"]`);
          if (t) t.value = r.total || '';
          refreshSum();
        }));
        $$('[data-it]', box).forEach((inp) => (inp.oninput = () => {
          const r = rows[+inp.dataset.it];
          r.total = Number(inp.value) || 0;
          r.manual = true;
          refreshSum();
        }));
        $$('[data-idel]', box).forEach((b) => (b.onclick = () => { rows.splice(+b.dataset.idel, 1); renderRows(); }));
        refreshSum();
      };

      el.querySelector('#f-additem').onclick = () => { rows.push({ name: '', unit: '', qty: 1, price: 0, total: 0, manual: false }); renderRows(); };
      renderRows();

      el.querySelector('#f-cat').onchange = (ev) => {
        el.querySelector('#f-catwrap').style.display = ev.target.value === '__custom' ? 'block' : 'none';
        if (ev.target.value === '__custom') el.querySelector('#f-cat-input').focus();
      };

      /* ---- 发票照片：缩略图 + 删除 + 上传进度 ---- */
      const thumbsEl = el.querySelector('#f-thumbs');
      const renderThumbs = () => {
        thumbsEl.innerHTML = keys
          .map(
            (k) =>
              `<div class="thumb"><img src="/api/file/${encodeURIComponent(k)}" alt="发票" onclick="showImage(this.src)"><button class="thumb-x" type="button" data-k="${esc(
                k
              )}" title="删除这张">×</button></div>`
          )
          .join('');
        $$('.thumb-x', thumbsEl).forEach((btn) => {
          btn.onclick = async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const k = btn.dataset.k;
            // 注意：这里不能弹确认框，确认框会把整个表单覆盖掉
            const i = keys.indexOf(k);
            if (i >= 0) keys.splice(i, 1);
            renderThumbs();
            try {
              await api('/api/files/delete', {
                method: 'POST',
                body: { keys: [k], expense_id: isEdit ? exp.id : null },
              });
              toast('照片已删除');
            } catch (err) {
              toast('照片已从表单移除（' + err.message + '）');
            }
          };
        });
      };
      renderThumbs();

      el.querySelector('#f-file').onchange = async (ev) => {
        const picked = [...ev.target.files];
        ev.target.value = '';
        if (!picked.length) return;
        const room = 6 - keys.length;
        if (room <= 0) return toast('这一笔最多 6 张照片');
        const list = picked.slice(0, room);
        if (picked.length > room) toast(`最多 6 张，多出的 ${picked.length - room} 张没上传`);
        const prog = el.querySelector('#f-prog');
        const bar = el.querySelector('#f-prog-i');
        const txt = el.querySelector('#f-prog-t');
        prog.style.display = 'block';
        let ok = 0;
        for (let i = 0; i < list.length; i++) {
          try {
            const k = await uploadImageProgress(list[i], (pct, stage) => {
              const base = (i / list.length) * 100;
              const span = (1 / list.length) * 100;
              const p = stage === 'compress' ? base + 2 : base + pct * span;
              bar.style.width = Math.max(2, Math.round(p)) + '%';
              txt.textContent =
                stage === 'compress'
                  ? `正在处理第 ${i + 1}/${list.length} 张…`
                  : `正在上传第 ${i + 1}/${list.length} 张… ${Math.round(pct * 100)}%`;
            });
            keys.push(k);
            ok += 1;
            renderThumbs();
          } catch (err) {
            toast(`第 ${i + 1} 张上传失败：${err.message}`);
          }
        }
        bar.style.width = '100%';
        txt.textContent = ok ? `已上传 ${ok} 张` : '上传失败';
        setTimeout(() => {
          prog.style.display = 'none';
          bar.style.width = '0%';
        }, 900);
      };

      el.querySelector('[data-close2]').onclick = closeModal;
      el.querySelector('[data-save]').onclick = async () => {
        const catSel = el.querySelector('#f-cat').value;
        const category = catSel === '__custom' ? el.querySelector('#f-cat-input').value.trim() : catSel;
        if (!category) return toast('请填写用途/分类');
        const common = {
          entry_date: el.querySelector('#f-date').value,
          category,
          buyer: el.querySelector('#f-buyer').value.trim(),
          pay_method: el.querySelector('#f-pay').value,
          note: el.querySelector('#f-note').value.trim(),
        };
        const valid = rows.filter((r) => r.name.trim() && Number(r.total) > 0);
        if (!valid.length) return toast('请至少填一行物品（名称 + 总价）');

        try {
          if (isEdit) {
            const r = valid[0];
            await api(`/api/expenses/${exp.id}`, {
              method: 'PUT',
              body: {
                ...common,
                item_name: r.name.trim(),
                unit: r.unit.trim(),
                qty: Number(r.qty) || 1,
                unit_price: Number(r.price) || 0,
                total_cents: Math.round(Number(r.total) * 100),
                files: keys,
              },
            });
            closeModal();
            toast('已保存');
          } else {
            let pending = 0;
            for (const r of valid) {
              const res = await api('/api/expenses', {
                method: 'POST',
                body: {
                  ...common,
                  item_name: r.name.trim(),
                  unit: r.unit.trim(),
                  qty: Number(r.qty) || 1,
                  unit_price: Number(r.price) || 0,
                  total_cents: Math.round(Number(r.total) * 100),
                  files: keys,
                },
              });
              if (res && res.status === 'pending') pending += 1;
            }
            closeModal();
            toast(pending ? `已保存，${pending} 行等待家属审批` : `已保存 ${valid.length} 行`);
          }
          cb && cb();
        } catch (err) {
          toast(err.message);
        }
      };
    },
  });
}

/* ---------- 批量补小票：同一次购物的小票，一次贴到多笔支出上 ---------- */
async function openBulkFiles(items, cb) {
  const list = (items || []).filter((x) => x.status !== 'void');
  if (!list.length) return toast('还没有支出记录');
  const picked = new Set();
  sheet({
    title: '批量补小票 · 第一步：选支出',
    wide: true,
    body: `
      <div class="inline-hint">同一次买东西、被分开记成好几笔的（比如生姜、蒜、葱、牛肉、鸡、鸭），在这里勾选起来，同一张小票一次全贴上。</div>
      <input class="input" id="bf-q" placeholder="搜物品 / 采购人 / 日期" style="margin:10px 0 8px">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
        <button class="btn btn-sm" id="bf-all" type="button">全选结果</button>
        <button class="btn btn-sm" id="bf-none" type="button">清空</button>
        <span class="muted" id="bf-n" style="margin-left:auto;font-size:12.5px">已选 0 笔</span>
      </div>
      <div style="max-height:46vh;overflow:auto;border-top:1px dashed var(--line)" id="bf-list"></div>`,
    foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" id="bf-next">下一步：选照片</button>`,
    onMount: (el) => {
      el.querySelector('[data-c]').onclick = closeModal;
      const listEl = el.querySelector('#bf-list');
      const nEl = el.querySelector('#bf-n');
      const qEl = el.querySelector('#bf-q');
      const render = () => {
        const kw = qEl.value.trim();
        const rows = list.filter(
          (x) => !kw || [x.item_name, x.buyer, x.entry_date, x.category].some((t) => (t || '').includes(kw))
        );
        listEl.innerHTML = rows.length
          ? rows
              .map(
                (x) => `<label class="pick-row">
                  <input type="checkbox" data-id="${x.id}" ${picked.has(x.id) ? 'checked' : ''}>
                  <span class="pd">${esc((x.entry_date || '').slice(5))}</span>
                  <span class="pn">${esc(x.item_name)}</span>
                  <span class="pa">${money(x.total_cents)}</span>
                  <span class="pc">${x.file_count ? '📎' + x.file_count : '无票'}</span>
                </label>`
              )
              .join('')
          : '<div class="empty" style="padding:20px">没有匹配的支出</div>';
        $$('input[type=checkbox]', listEl).forEach((cb2) => {
          cb2.onchange = () => {
            if (cb2.checked) picked.add(cb2.dataset.id);
            else picked.delete(cb2.dataset.id);
            nEl.textContent = `已选 ${picked.size} 笔`;
          };
        });
        nEl.textContent = `已选 ${picked.size} 笔`;
      };
      qEl.oninput = render;
      render();
      el.querySelector('#bf-all').onclick = () => {
        $$('input[type=checkbox]', listEl).forEach((cb2) => {
          cb2.checked = true;
          picked.add(cb2.dataset.id);
        });
        nEl.textContent = `已选 ${picked.size} 笔`;
      };
      el.querySelector('#bf-none').onclick = () => {
        picked.clear();
        $$('input[type=checkbox]', listEl).forEach((cb2) => (cb2.checked = false));
        nEl.textContent = '已选 0 笔';
      };
      el.querySelector('#bf-next').onclick = () => {
        if (!picked.size) return toast('先勾选要贴小票的支出');
        const targets = list.filter((x) => picked.has(x.id));
        const linked = new Set();
        sheet({
          title: `第二步：给这 ${targets.length} 笔贴小票`,
          body: `
            <div class="inline-hint">已选：${targets
              .slice(0, 8)
              .map((t) => esc(t.item_name))
              .join('、')}${targets.length > 8 ? ' 等' : ''}</div>
            <label class="upload-box" style="display:block;margin-top:10px">📷 拍照 / 选择小票（可一次多选，最多 6 张）<input type="file" accept="image/*" capture="environment" multiple id="bf-file" style="display:none"></label>
            <div class="up-prog" id="bf-prog" style="display:none">
              <div class="up-bar"><i id="bf-bar"></i></div>
              <div class="up-txt" id="bf-txt">准备上传…</div>
            </div>
            <div class="thumbs" id="bf-thumbs"></div>
            <button class="btn btn-sm btn-block" id="bf-orphan" style="margin-top:10px" type="button">🔎 从最近上传的照片里找</button>
            <div id="bf-orphan-box" style="display:none;margin-top:8px"></div>`,
          foot: `<button class="btn btn-block" data-c2>取消</button><button class="btn btn-primary btn-block" id="bf-save" disabled>上传并贴到这 ${targets.length} 笔</button>`,
          onMount: (el2) => {
            el2.querySelector('[data-c2]').onclick = closeModal;
            const thumbsEl = el2.querySelector('#bf-thumbs');
            const saveBtn = el2.querySelector('#bf-save');
            const prog = el2.querySelector('#bf-prog');
            const bar = el2.querySelector('#bf-bar');
            const txt = el2.querySelector('#bf-txt');
            const drawThumbs = () => {
              thumbsEl.innerHTML = [...linked]
                .map(
                  (k) =>
                    `<div class="thumb"><img src="/api/file/${encodeURIComponent(k)}"><button class="thumb-x" type="button" data-k="${esc(
                      k
                    )}">×</button></div>`
                )
                .join('');
              $$('.thumb-x', thumbsEl).forEach((btn) => {
                btn.onclick = async () => {
                  const k = btn.dataset.k;
                  linked.delete(k);
                  drawThumbs();
                  saveBtn.disabled = linked.size === 0;
                  try {
                    await api('/api/files/delete', { method: 'POST', body: { keys: [k] } });
                  } catch {}
                };
              });
            };
            el2.querySelector('#bf-orphan').onclick = async () => {
              const box = el2.querySelector('#bf-orphan-box');
              if (box.style.display === 'block') {
                box.style.display = 'none';
                return;
              }
              box.style.display = 'block';
              box.innerHTML = '<div class="muted" style="padding:8px 0">正在找…</div>';
              try {
                const r = await api('/api/files/orphans');
                const list = (r.items || []).filter((o) => !linked.has(o.key));
                box.innerHTML = list.length
                  ? `<div class="inline-hint">这些是上传过、但还没挂到任何一笔上的照片（以前补票没保存成功留下的），点一下就能捞回来。</div>
                     <div class="thumbs">${list
                       .map(
                         (o) =>
                           `<div class="thumb"><img src="/api/file/${encodeURIComponent(o.key)}" data-bpick="${esc(
                             o.key
                           )}" title="${esc(o.uploaded)}"></div>`
                       )
                       .join('')}</div>`
                  : '<div class="inline-hint">没有找到未使用的照片。</div>';
                $$('[data-bpick]', box).forEach((img) => {
                  img.onclick = () => {
                    if (linked.has(img.dataset.bpick)) return;
                    linked.add(img.dataset.bpick);
                    drawThumbs();
                    saveBtn.disabled = false;
                    box.style.display = 'none';
                    toast('已放入待贴上');
                  };
                });
              } catch (e) {
                box.innerHTML = `<div class="inline-hint">${esc(e.message)}</div>`;
              }
            };
            el2.querySelector('#bf-file').onchange = async (ev) => {
              const picked2 = [...ev.target.files];
              ev.target.value = '';
              if (!picked2.length) return;
              const room = 6 - linked.size;
              if (room <= 0) return toast('最多 6 张');
              const use = picked2.slice(0, room);
              prog.style.display = 'block';
              for (let i = 0; i < use.length; i++) {
                try {
                  const k = await uploadImageProgress(use[i], (pct, stage) => {
                    const base = (i / use.length) * 100;
                    const span = (1 / use.length) * 100;
                    bar.style.width = Math.round(stage === 'compress' ? base + 3 : base + pct * span) + '%';
                    txt.textContent =
                      stage === 'compress'
                        ? `正在处理第 ${i + 1}/${use.length} 张…`
                        : `正在上传第 ${i + 1}/${use.length} 张… ${Math.round(pct * 100)}%`;
                  });
                  linked.add(k);
                  drawThumbs();
                } catch (err) {
                  toast(`第 ${i + 1} 张上传失败：${err.message}`);
                }
              }
              bar.style.width = '100%';
              txt.textContent = `已上传 ${linked.size} 张`;
              saveBtn.disabled = linked.size === 0;
              setTimeout(() => {
                prog.style.display = 'none';
                bar.style.width = '0%';
              }, 900);
            };
            saveBtn.onclick = async () => {
              const keys = [...linked];
              if (!keys.length) return toast('先选照片');
              saveBtn.disabled = true;
              saveBtn.textContent = '正在贴…';
              let ok = 0;
              const fails = [];
              for (const t of targets) {
                try {
                  await api(`/api/expenses/${t.id}/files`, { method: 'POST', body: { keys } });
                  ok += 1;
                } catch (e) {
                  fails.push(`${t.item_name}：${e.message}`);
                }
              }
              closeModal();
              toast(`已给 ${ok} 笔贴上小票${fails.length ? `，${fails.length} 笔没贴上` : ''}`);
              if (fails.length) console.warn('补小票失败：', fails);
              cb && cb();
            };
          },
        });
      };
    },
  });
}

/* ---------- 给一笔支出补小票（不离开详情页） ---------- */
async function openAttachFiles(exp, hadCount, after) {
  const room = Math.max(0, 6 - (hadCount || 0));
  const upKeys = [];
  sheet({
    title: '补拍小票',
    body: `
      <div class="inline-hint">${esc(exp.item_name)} · ${money(exp.total_cents)} · ${esc(exp.entry_date)}${
        hadCount ? ` · 已有 ${hadCount} 张` : ''
      }</div>
      ${
        room <= 0
          ? '<div class="notice red" style="margin-top:10px">这一笔已经有 6 张照片了，要换的话先去「修改」里删掉旧的。</div>'
          : `<label class="upload-box" style="display:block;margin-top:10px">📷 拍照 / 选择小票（最多再补 ${room} 张）<input type="file" accept="image/*" capture="environment" multiple id="at-file" style="display:none"></label>
      <div class="up-prog" id="at-prog" style="display:none">
        <div class="up-bar"><i id="at-bar"></i></div>
        <div class="up-txt" id="at-txt">准备上传…</div>
      </div>
      <div class="thumbs" id="at-thumbs"></div>
      <button class="btn btn-sm btn-block" id="at-orphan" style="margin-top:10px" type="button">🔎 从最近上传的照片里找</button>
      <div id="at-orphan-box" style="display:none;margin-top:8px"></div>`
      }`,
    foot:
      room <= 0
        ? `<button class="btn btn-block" data-c>知道了</button>`
        : `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" id="at-save" disabled>贴到这一笔</button>`,
    onMount: (el) => {
      el.querySelector('[data-c]').onclick = closeModal;
      if (room <= 0) return;
      const thumbsEl = el.querySelector('#at-thumbs');
      const saveBtn = el.querySelector('#at-save');
      const prog = el.querySelector('#at-prog');
      const bar = el.querySelector('#at-bar');
      const txt = el.querySelector('#at-txt');
      const draw = () => {
        thumbsEl.innerHTML = upKeys
          .map(
            (k) =>
              `<div class="thumb"><img src="/api/file/${encodeURIComponent(k)}"><button class="thumb-x" type="button" data-k="${esc(
                k
              )}">×</button></div>`
          )
          .join('');
        $$('.thumb-x', thumbsEl).forEach((btn) => {
          btn.onclick = async () => {
            const k = btn.dataset.k;
            const i = upKeys.indexOf(k);
            if (i >= 0) upKeys.splice(i, 1);
            draw();
            saveBtn.disabled = upKeys.length === 0;
            try {
              await api('/api/files/delete', { method: 'POST', body: { keys: [k] } });
            } catch {}
          };
        });
      };
      el.querySelector('#at-file').onchange = async (ev) => {
        const picked = [...ev.target.files];
        ev.target.value = '';
        if (!picked.length) return;
        const left = room - upKeys.length;
        if (left <= 0) return toast(`最多再补 ${room} 张`);
        const use = picked.slice(0, left);
        prog.style.display = 'block';
        for (let i = 0; i < use.length; i++) {
          try {
            const k = await uploadImageProgress(use[i], (pct, stage) => {
              const base = (i / use.length) * 100;
              const span = (1 / use.length) * 100;
              bar.style.width = Math.round(stage === 'compress' ? base + 3 : base + pct * span) + '%';
              txt.textContent =
                stage === 'compress'
                  ? `正在处理第 ${i + 1}/${use.length} 张…`
                  : `正在上传第 ${i + 1}/${use.length} 张… ${Math.round(pct * 100)}%`;
            });
            upKeys.push(k);
            draw();
          } catch (err) {
            toast(`第 ${i + 1} 张上传失败：${err.message}`);
          }
        }
        bar.style.width = '100%';
        txt.textContent = `已上传 ${upKeys.length} 张`;
        saveBtn.disabled = upKeys.length === 0;
        setTimeout(() => {
          prog.style.display = 'none';
          bar.style.width = '0%';
        }, 900);
      };
      el.querySelector('#at-orphan').onclick = async () => {
        const box = el.querySelector('#at-orphan-box');
        if (box.style.display === 'block') {
          box.style.display = 'none';
          return;
        }
        box.style.display = 'block';
        box.innerHTML = '<div class="muted" style="padding:8px 0">正在找…</div>';
        try {
          const r = await api('/api/files/orphans');
          const list = (r.items || []).filter((o) => !upKeys.includes(o.key));
          box.innerHTML = list.length
            ? `<div class="inline-hint">这些是上传过但还没挂到任何一笔上的照片（多是以前补票没保存成功留下的），点一下就能捞回来。</div>
               <div class="thumbs">${list
                 .map(
                   (o) =>
                     `<div class="thumb"><img src="/api/file/${encodeURIComponent(o.key)}" data-pick="${esc(
                       o.key
                     )}" title="${esc(o.uploaded)}"><button class="thumb-x" type="button" data-pickdel="${esc(
                       o.key
                     )}">×</button></div>`
                 )
                 .join('')}</div>`
            : '<div class="inline-hint">没有找到未使用的照片。</div>';
          $$('[data-pick]', box).forEach((img) => {
            img.onclick = () => {
              if (upKeys.includes(img.dataset.pick)) return;
              if (room - upKeys.length <= 0) return toast(`最多再补 ${room} 张`);
              upKeys.push(img.dataset.pick);
              draw();
              saveBtn.disabled = false;
              box.style.display = 'none';
              toast('已放入待贴上，点下面按钮生效');
            };
          });
          $$('[data-pickdel]', box).forEach((btn) => {
            btn.onclick = async (ev) => {
              ev.stopPropagation();
              try {
                await api('/api/files/delete', { method: 'POST', body: { keys: [btn.dataset.pickdel] } });
                btn.closest('.thumb').remove();
                toast('已删除这张');
              } catch (e) {
                toast(e.message);
              }
            };
          });
        } catch (e) {
          box.innerHTML = `<div class="inline-hint">${esc(e.message)}</div>`;
        }
      };
      saveBtn.onclick = async () => {
        if (!upKeys.length) return;
        saveBtn.disabled = true;
        try {
          const r = await api(`/api/expenses/${exp.id}/files`, { method: 'POST', body: { keys: upKeys } });
          closeModal();
          toast(`已贴上 ${r.added || upKeys.length} 张`);
          after && after();
          renderExpenses();
        } catch (e) {
          saveBtn.disabled = false;
          toast(e.message);
        }
      };
    },
  });
}

async function openExpenseDetail(x) {
  if (!x) return;
  let files = [];
  try {
    const r = await api(`/api/expenses/${x.id}/files`);
    files = r.items || [];
  } catch {}
  sheet({
    title: '支出详情',
    body: `
      <div class="row" style="padding-top:0"><div class="grow"><div class="t" style="font-size:17px">${esc(x.item_name)}</div>
        <div class="s">${esc(x.entry_date)} · ${esc(x.category || '其他')}</div></div>
        <div class="amt out" style="font-size:20px">${money(x.total_cents)}</div></div>
      ${x.status === 'void' ? `<div class="notice red">该笔已作废${x.void_reason ? '：' + esc(x.void_reason) : ''}</div>` : ''}
      ${x.status === 'pending' ? `<div class="notice">该笔超过审批阈值，等待家属确认，暂不计入合计。</div>` : ''}
      ${x.status === 'rejected' ? `<div class="notice red">家属未通过该笔支出，不计入合计。</div>` : ''}
      <table class="print-table" style="margin-top:8px">
        <tr><th style="width:90px">单位/数量</th><td>${x.qty}${esc(x.unit || '')}</td></tr>
        <tr><th>单价</th><td>${money(x.unit_price_cents)}</td></tr>
        <tr><th>采购人</th><td>${esc(x.buyer || '—')}</td></tr>
        <tr><th>支付方式</th><td>${payLabel(x.pay_method)}</td></tr>
        <tr><th>备注</th><td>${esc(x.note || '—')}</td></tr>
      </table>
      ${
        files.length
          ? `<div class="thumbs">${files
              .map(
                (k) =>
                  `<img src="/api/file/${encodeURIComponent(k)}" style="width:88px;height:88px;cursor:pointer" onclick="showImage(this.src)">`
              )
              .join('')}</div>`
          : '<div class="inline-hint">还没有小票照片</div>'
      }
      ${
        isWriter() && x.status !== 'void'
          ? `<button class="btn btn-block" data-attach style="margin-top:10px">📷 ${files.length ? '再补小票' : '补拍小票'}</button>`
          : ''
      }
    `,
    foot: isWriter()
      ? `<button class="btn btn-block" data-edit>修改</button><button class="btn btn-danger btn-block" data-void>作废</button>`
      : `<button class="btn btn-block" data-c2>关闭</button>`,
    onMount: (el) => {
      const c2 = el.querySelector('[data-c2]');
      if (c2) c2.onclick = closeModal;
      const ed = el.querySelector('[data-edit]');
      if (ed)
        ed.onclick = () => {
          closeModal();
          openExpenseForm(x, () => renderExpenses());
        };
      const at = el.querySelector('[data-attach]');
      if (at) at.onclick = () => openAttachFiles(x, files.length, () => openExpenseDetail(x));
      const vd = el.querySelector('[data-void]');
      if (vd)
        vd.onclick = async () => {
          const y = await confirmSheet('作废这笔支出？', '作废后不计入合计，记录保留可查，不会真正删除。', '确认作废', true);
          if (!y) return;
          try {
            await api(`/api/expenses/${x.id}/void`, { method: 'POST', body: { reason: '记账人作废' } });
            closeModal();
            toast('已作废');
            renderExpenses();
          } catch (e) {
            toast(e.message);
          }
        };
    },
  });
}

/* ================= 收入（随礼） ================= */
async function renderGifts(silent) {
  if (!silent) await viewShell('收入 / 礼金');
  const content = $('#content');
  if (!content) return;
  let d;
  try {
    d = await api('/api/gifts');
  } catch (e) {
    return toast(e.message);
  }
  const items = d.items || [];
  const live = items.filter((x) => x.status === 'normal');
  const total = live.reduce((s, x) => s + x.total_cents, 0);
  const wreath = live.reduce((s, x) => s + (x.wreath_cents || 0), 0);
  const wreathN = live.reduce((s, x) => s + (x.wreath_flag ? (x.wreath_count || 1) : 0), 0);
  const cash = live.filter((x) => x.pay_method === 'cash').reduce((s, x) => s + x.total_cents, 0);
  const packets = live.reduce((s, x) => s + (x.packet_count || 0), 0);
  const personCount = live.reduce((s, x) => s + (x.members || []).length, 0);
  const wreathOnly = !!S.giftWreathOnly;                      // 从总览「花圈」卡点进来时只看送花圈的
  const shown = wreathOnly ? items.filter((x) => x.wreath_flag) : items;
  const wreathList = live.filter((x) => x.wreath_flag);
  const groups = dayGroup(shown);

  content.innerHTML = `
    <div class="card" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      <div style="flex:1;min-width:140px">
        <div class="muted">礼金合计</div>
        <div style="font-size:24px;font-weight:650;color:var(--green);font-variant-numeric:tabular-nums">${money(total)}</div>
        <div class="muted" style="margin-top:2px">${live.length} 笔 · ${personCount} 人 · 现金 ${money(cash)} · 微信 ${money(total - cash)}${wreathN ? ' · 花圈 ' + wreathN + ' 个' : ''}${wreath ? ' · 礼炮花圈 ' + money(wreath) + '（不计现金）' : ''}</div>
      </div>
      ${isWriter() ? `<button class="btn btn-green" data-add>＋ 记一笔礼金</button>` : ''}
    </div>

    ${
      wreathOnly
        ? `<div class="card" style="display:flex;align-items:center;gap:10px;background:var(--surface-2)">
            <div style="flex:1">
              <div class="t" style="font-weight:600">只看送花圈的 · ${wreathList.length} 人 / ${wreathN} 个</div>
              <div class="s muted">${wreathList.map((x) => esc(x.type === 'group' ? x.group_name : (x.members || []).map((m) => m.name).join('、')) + ' ' + (x.wreath_count || 1) + '个').join('，') || '还没有人登记花圈'}</div>
            </div>
            <button class="btn btn-sm" data-wclear>看全部</button>
          </div>`
        : ''
    }

    <div class="card">
      <input class="input" id="gift-q" placeholder="搜姓名 / 单位团体 / 成员 / 备注" value="${esc((S.q && S.q.gift) || '')}">
      <div class="muted" id="gift-filtertip" style="font-size:12.5px;margin-top:6px"></div>
    </div>
    <div id="gift-list"></div>
    <div style="height:10px"></div>`;

  const qEl = $('#gift-q');
  const listBox = $('#gift-list');
  const tipEl = $('#gift-filtertip');

  const renderList = () => {
    const kw = ((S.q && S.q.gift) || '').trim();
    const rows = shown.filter((x) => {
      if (!kw) return true;
      const names = (x.members || []).map((m) => m.name).join('、');
      return [x.group_name, names, x.note, x.entry_date, payLabel(x.pay_method)].some((t) => (t || '').includes(kw));
    });
    const sum = rows.filter((x) => x.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
    tipEl.textContent = kw
      ? `搜到 ${rows.length} 笔，合计 ${money(sum)}`
      : `全部 ${rows.length} 笔${wreathOnly ? '（只看送花圈）' : ''}，共 ${money(sum)}`;
    const gs = dayGroup(rows);
    listBox.innerHTML = gs.length
      ? gs
          .map(([day, list]) => {
            const s2 = list.filter((r) => r.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
            return `<div class="card">
              <div class="day-head"><span class="d">${esc(shortDate(day))}</span>
                <span style="margin-left:auto">收礼 <b style="color:var(--green)">${money(s2)}</b> · ${list.length} 笔</span></div>
              <div class="list">
                ${list
                  .map((x, ri) => {
                    const names = (x.members || []).map((m) => m.name).join('、');
                    const title = x.type === 'group' ? x.group_name : names || '—';
                    return `<div class="row" data-gift="${x.id}" style="cursor:pointer">
                      <span class="row-no">${ri + 1}</span>
                      <div class="grow">
                        <div class="t">${esc(title)} ${x.status === 'void' ? '<span class="tag void">已作废</span>' : ''}</div>
                        <div class="s">${[
                          x.type === 'group' ? `团体 ${x.members.length} 人` : payLabel(x.pay_method),
                          x.wreath_flag ? `花圈 ${x.wreath_count || 1} 个` : '',
                          x.wreath_cents ? `<span class="hl-wreath">礼炮花圈 ${money(x.wreath_cents)} 不计现金</span>` : '',
                          x.packet_count ? `回礼红包 ${x.packet_count} 个` : '',
                        ].filter(Boolean).map((t) => `<span style="white-space:nowrap">${t}</span>`).join('，')}</div>
                      </div>
                      <div class="amt in">${money(x.total_cents)}</div>
                    </div>`;
                  })
                  .join('')}
              </div>
            </div>`;
          })
          .join('')
      : `<div class="card"><div class="empty"><div class="big">＋</div>${kw ? '没有搜到记录' : `还没有随礼记录${isWriter() ? '<br>点上方按钮记第一笔' : ''}`}</div></div>`;
    $$('[data-gift]', listBox).forEach((el) => {
      el.onclick = () => openGiftDetail(items.find((x) => x.id === el.dataset.gift));
    });
  };

  qEl.oninput = () => {
    S.q = S.q || {};
    S.q.gift = qEl.value;
    renderList();
  };
  renderList();

  const add = $('[data-add]');
  if (add) add.onclick = () => openGiftForm(null, () => renderGifts());
  const wc = $('[data-wclear]');
  if (wc) wc.onclick = () => { S.giftWreathOnly = false; renderGifts(); };
}

function cnNum(str) {
  const dig = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const unit = { 十: 10, 百: 100, 千: 1000 };
  let section = 0;
  let num = 0;
  for (const ch of String(str)) {
    if (ch in dig) num = dig[ch];
    else if (ch in unit) {
      if (!num && unit[ch] === 10) num = 1;
      section += num * unit[ch];
      num = 0;
    }
  }
  return section + num;
}

function parseVoiceGift(text) {
  const t = String(text || '').replace(/\s+/g, '');
  let amount = 0;
  let name = '';
  let m = t.match(/(\d+(?:\.\d+)?)/);
  if (m) {
    amount = Number(m[1]);
    name = t.replace(m[0], '');
  } else {
    m = t.match(/([零一二两三四五六七八九十百千]+)/);
    if (m) {
      amount = cnNum(m[1]);
      name = t.replace(m[0], '');
    }
  }
  name = name.replace(/[，,。.:：、]/g, '').replace(/(随礼|礼金|给了|给的|元|块|钱)/g, '').trim();
  return { name, amount };
}

function startVoice(onResult, onError) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return onError && onError('这个浏览器不支持语音识别，请用手机 Chrome / Safari 打开，或手动输入');
  const rec = new SR();
  rec.lang = 'zh-CN';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  let done = false;
  rec.onresult = (ev) => {
    done = true;
    onResult(String(ev.results[0][0].transcript || ''));
  };
  rec.onerror = (e) => {
    done = true;
    onError && onError('没听清，再试一次（' + (e.error || 'error') + '）');
  };
  rec.onend = () => {
    if (!done) onError && onError('没有听到内容，请再说一次');
  };
  try {
    rec.start();
    toast('请说姓名和金额，例如「王建国 五百」');
  } catch {
    onError && onError('麦克风启动失败，请检查权限');
  }
}

async function openGiftForm(g, cb) {
  const isEdit = !!g;
  const base = g || { entry_date: todayStr(), type: 'individual', group_name: '', pay_method: 'cash', packet_count: 0, note: '', wreath_cents: 0, wreath_flag: 0, wreath_count: 1, wreath_money_flag: 0, amount_mode: 'each', total_cents: 0, members: [{ name: '', amount_cents: 0 }] };
  const quick = [100, 200, 300, 500, 1000];
  const initMode = base.amount_mode === 'total' ? 'total' : 'each';

  // 红包库存：总数未设（0）不做限制；编辑时把这笔原来已发的个数退回再比对
  let rp = { packets_total: 0, packets_left: 0 };
  try { rp = await api('/api/rp'); } catch (e) { rp = { packets_total: 0, packets_left: 0 }; }

  sheet({
    title: isEdit ? '修改随礼' : '记一笔礼金',
    wide: true,
    body: `
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" id="g-date" type="date" value="${esc(base.entry_date)}"></div>
        <div class="field"><label>随礼类型</label>
          <select class="select" id="g-type">
            <option value="individual" ${base.type === 'individual' ? 'selected' : ''}>个人</option>
            <option value="group" ${base.type === 'group' ? 'selected' : ''}>单位 / 团体（多人一个红包）</option>
          </select>
        </div>
      </div>
      <div class="field" id="g-gwrap" style="display:${base.type === 'group' ? 'block' : 'none'}">
        <label>单位 / 团体名称</label><input class="input" id="g-group" placeholder="如 城东村委会" value="${esc(base.group_name || '')}">
      </div>
      <div class="field" id="g-modewrap" style="display:${base.type === 'group' ? 'block' : 'none'}">
        <label>金额怎么记</label>
        <select class="select" id="g-mode">
          <option value="each" ${initMode === 'each' ? 'selected' : ''}>单金额 · 每人后面分别填</option>
          <option value="total" ${initMode === 'total' ? 'selected' : ''}>共金额 · 整包只填一个总数</option>
        </select>
        <div class="inline-hint">共金额：姓名只登记人，钱数在下面填一次；单金额：每个名字后面各填各的</div>
      </div>
      <div class="field"><label>随礼人<span id="g-mhint" class="muted"></span></label>
        <div id="g-members"></div>
        <button class="btn btn-sm" id="g-addm" style="margin-top:8px;display:none">＋ 添加一位</button>
      </div>
      <div class="field" id="g-totalbox" style="display:none">
        <label>礼金总额（整包 · 只填现金部分）</label>
        <input class="input" id="g-total" type="number" inputmode="decimal" placeholder="只填现金，如 800" value="${base.total_cents ? base.total_cents / 100 : ''}">
        <div class="inline-hint">这里<b>只填现金/转账收到的钱</b>。如果这一包里含买了鞭炮、花圈的钱（比如共 1000 里 200 买鞭炮），礼金填 800，200 请在下面勾选「礼炮花圈不计礼金」另外填。</div>
      </div>
      <div class="field">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
          <span style="font-size:13px;color:var(--ink-2);font-weight:500;flex:1">快捷金额</span>
          <button class="btn btn-sm" id="g-voice" type="button">🎤 语音登记</button>
        </div>
        <div class="quick" id="g-quick">${quick.map((v) => `<button data-q="${v}">${v}</button>`).join('')}</div>
        <div class="inline-hint" id="g-vhint" style="display:none"></div>
      </div>
      <div class="field"><label>收款方式</label>
        <select class="select" id="g-pay">${(() => {
          const keys = ['cash', 'wechat'];
          const extra = base.pay_method && !keys.includes(base.pay_method) ? [base.pay_method] : [];  // 老数据编辑时保留原值
          return [...keys, ...extra].map((k) => `<option value="${k}" ${k === base.pay_method ? 'selected' : ''}>${PAY[k] || k}</option>`).join('');
        })()}</select>
      </div>
      <div class="field">
        <label>回礼红包</label>
        <label class="chk"><input type="checkbox" id="g-back" ${base.packet_count ? 'checked' : ''}> 已回红包</label>
        <div id="g-packetbox" style="display:${base.packet_count ? 'flex' : 'none'};gap:8px;align-items:center;margin-top:8px">
          <button class="btn btn-sm" id="g-pminus" style="min-width:44px">−</button>
          <input class="input" id="g-packet" type="number" inputmode="numeric" min="1" value="${base.packet_count || 1}" style="text-align:center;max-width:92px">
          <button class="btn btn-sm" id="g-pplus" style="min-width:44px">＋</button>
          <span class="muted">个</span>
        </div>
        <div class="inline-hint" id="g-rphint" style="margin-top:6px"></div>
      </div>
      <div class="field">
        <label>花圈</label>
        <label class="chk"><input type="checkbox" id="g-wflag" ${base.wreath_flag ? 'checked' : ''}> 送了花圈</label>
        <div id="g-wbox" style="display:${base.wreath_flag ? 'block' : 'none'};margin-top:8px">
          <div style="display:flex;gap:8px;align-items:center">
            <span class="muted" style="white-space:nowrap">个数</span>
            <button class="btn btn-sm" id="g-wminus" type="button" style="min-width:44px">−</button>
            <input class="input" id="g-wcount" type="number" inputmode="numeric" min="1" value="${base.wreath_count || 1}" style="text-align:center;max-width:88px">
            <button class="btn btn-sm" id="g-wplus" type="button" style="min-width:44px">＋</button>
            <span class="muted">个</span>
          </div>
        </div>
        <div class="inline-hint">花圈只记个数，不涉及金额</div>
      </div>
      <div class="field">
        <label>礼炮花圈 / 鞭炮等实物（不计礼金）</label>
        <label class="chk"><input type="checkbox" id="g-wmflag" ${base.wreath_money_flag ? 'checked' : ''}> 礼炮花圈不计礼金</label>
        <div id="g-wmbox" style="display:${base.wreath_money_flag ? 'block' : 'none'};margin-top:8px">
          <input class="input" id="g-wreath" type="number" inputmode="decimal" placeholder="折价金额（元），如 200" value="${base.wreath_cents ? base.wreath_cents / 100 : ''}">
          <div class="inline-hint">这笔钱从礼金里扣出来另记，<b>不计入礼金合计</b>，也不进收支结余。例：共给 1000，其中 200 买了鞭炮，礼金填 800，这里勾上填 200。</div>
        </div>
      </div>
      <div class="field"><label>备注</label><textarea class="input" id="g-note" placeholder="选填">${esc(base.note || '')}</textarea></div>
      <div class="card" style="box-shadow:none;background:var(--surface-2);padding:12px 14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="muted">礼金合计</span>
          <b style="font-size:20px;color:var(--green)" id="g-sum">¥0</b>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:13px">
          <span class="muted" id="g-wlabel">礼炮花圈 ¥0（另计）</span>
          <span class="muted" id="g-netlabel">回礼红包 0 个</span>
        </div>
      </div>
    `,
    foot: `<button class="btn btn-block" data-close2>取消</button><button class="btn btn-green btn-block" data-save>保存</button>`,
    onMount: (el) => {
      let members = (base.members || []).map((m) => ({ name: m.name || '', amount: (m.amount_cents || 0) / 100 }));
      let lastIdx = 0;   // 快捷金额填到「刚点过的那位」随礼人
      if (!members.length) members = [{ name: '', amount: 0 }];
      if (base.type === 'group' && members.length === 1) members.push({ name: '', amount: 0 });

      const typeEl = el.querySelector('#g-type');
      const modeEl = el.querySelector('#g-mode');
      const totalEl = el.querySelector('#g-total');
      const wEl = el.querySelector('#g-wreath');

      const backEl = el.querySelector('#g-back');
      const packetBox = el.querySelector('#g-packetbox');
      const packetEl = el.querySelector('#g-packet');
      const rpHint = el.querySelector('#g-rphint');
      // 库存口径：rpTotal=总数；stockOn 为真才校验；availLeft 为本次可用余量（编辑退回旧个数）
      const rpTotal = Number(rp.packets_total) || 0;
      const rpLeft0 = Number(rp.packets_left) || 0;
      const oldPackets = Number(base.packet_count) || 0;
      const stockOn = rpTotal > 0;
      const availLeft = stockOn ? Math.max(0, rpLeft0 + oldPackets) : 0;
      const canPacket = stockOn && availLeft > 0;   // 能否勾选回红包：已设总数且有剩余
      const wflagEl = el.querySelector('#g-wflag');
      const wbox = el.querySelector('#g-wbox');
      const wcountEl = el.querySelector('#g-wcount');
      const wmflagEl = el.querySelector('#g-wmflag');
      const wmbox = el.querySelector('#g-wmbox');
      if (wmflagEl)
        wmflagEl.onchange = () => {
          if (wmbox) wmbox.style.display = wmflagEl.checked ? 'block' : 'none';
          if (wmflagEl.checked) setTimeout(() => wEl && wEl.focus(), 50);
          refresh();
        };
      if (wflagEl)
        wflagEl.onchange = () => {
          if (wbox) wbox.style.display = wflagEl.checked ? 'block' : 'none';
          if (wflagEl.checked && wcountEl && !Number(wcountEl.value)) wcountEl.value = 1;
        };
      const wm = el.querySelector('#g-wminus');
      const wp = el.querySelector('#g-wplus');
      if (wm) wm.onclick = () => { wcountEl.value = Math.max(1, (Number(wcountEl.value) || 1) - 1); };
      if (wp) wp.onclick = () => { wcountEl.value = Math.min(999, (Number(wcountEl.value) || 1) + 1); };

      const modeNow = () => (typeEl.value === 'group' ? modeEl.value : 'each');
      const totalNum = () => (modeNow() === 'total' ? Number(totalEl.value) || 0 : members.reduce((s, m) => s + (Number(m.amount) || 0), 0));
      const wreathNum = () => Number(wEl.value) || 0;
      const packetNum = () => (backEl.checked ? Math.max(1, Number(packetEl.value) || 1) : 0);

      const refreshRpHint = () => {
        if (!rpHint) return;
        if (!stockOn) {
          rpHint.textContent = '红包总数还没设，这笔先不记回礼红包，后续补设后可补勾';
          rpHint.style.color = '';
          return;
        }
        const cur = packetNum();
        if (backEl.checked && cur > availLeft) {
          rpHint.textContent = `红包不足：剩余 ${availLeft} 个，这笔先不记回礼红包，后续补发可补勾`;
          rpHint.style.color = 'var(--accent)';
        } else if (availLeft <= 20) {
          rpHint.textContent = `红包仅剩 ${availLeft} 个，请注意余量`;
          rpHint.style.color = 'var(--amber)';
        } else {
          rpHint.textContent = `红包剩余 ${availLeft} 个`;
          rpHint.style.color = '';
        }
      };

      const refresh = () => {
        const t = totalNum();
        const w = wreathNum();
        el.querySelector('#g-sum').textContent = money(Math.round(t * 100));
        el.querySelector('#g-wlabel').textContent =
          wmflagEl && wmflagEl.checked ? '礼炮花圈 ' + money(Math.round(w * 100)) + '（不计礼金）' : '礼炮花圈 未填';
        el.querySelector('#g-netlabel').textContent = backEl.checked ? '回礼红包 ' + packetNum() + ' 个' : '不回红包';
        refreshRpHint();
      };

      const renderMembers = () => {
        const isGroup = typeEl.value === 'group';
        const one = isGroup && modeEl.value === 'total';
        const box = el.querySelector('#g-members');
        box.innerHTML = members
          .map(
            (m, i) => `<div style="display:flex;gap:8px;margin-bottom:8px;align-items:center">
              <span class="row-no">${i + 1}</span>
              <input class="input" data-mn="${i}" placeholder="${isGroup ? '姓名' : '姓名，如 张三'}" value="${esc(m.name)}" style="flex:1.4">
              ${one ? '' : `<input class="input" data-ma="${i}" type="number" inputmode="decimal" placeholder="金额" value="${m.amount || ''}" style="flex:1">`}
              ${isGroup && members.length > 1 ? `<button class="btn btn-sm" data-mdel="${i}" style="min-width:44px">×</button>` : ''}
            </div>`
          )
          .join('');
        el.querySelector('#g-addm').style.display = isGroup ? 'inline-flex' : 'none';
        el.querySelector('#g-modewrap').style.display = isGroup ? 'block' : 'none';
        el.querySelector('#g-totalbox').style.display = one ? 'block' : 'none';
        el.querySelector('#g-mhint').textContent = isGroup ? '（一个红包里包了谁，逐行填）' : '';
        $$('[data-mn]', box).forEach((i2) => {
          i2.onfocus = () => { lastIdx = +i2.dataset.mn; };
          i2.oninput = (ev) => (members[+i2.dataset.mn].name = ev.target.value);
        });
        $$('[data-ma]', box).forEach((i2) => {
          i2.onfocus = () => { lastIdx = +i2.dataset.ma; };
          i2.oninput = (ev) => { members[+i2.dataset.ma].amount = Number(ev.target.value) || 0; refresh(); };
        });
        $$('[data-mdel]', box).forEach((b) => (b.onclick = () => { members.splice(+b.dataset.mdel, 1); renderMembers(); refresh(); }));
        refresh();
      };

      typeEl.onchange = (ev) => {
        el.querySelector('#g-gwrap').style.display = ev.target.value === 'group' ? 'block' : 'none';
        if (ev.target.value === 'group') {
          if (members.length === 1) members.push({ name: '', amount: 0 });
        } else {
          members = [{ name: members[0] ? members[0].name : '', amount: members[0] ? members[0].amount : 0 }];
        }
        renderMembers();
      };
      modeEl.onchange = () => renderMembers();
      totalEl.oninput = refresh;
      wEl.oninput = refresh;
      wflagEl.onchange = () => {
        if (wbox) wbox.style.display = wflagEl.checked ? 'block' : 'none';
        if (wflagEl.checked && wcountEl && !Number(wcountEl.value)) wcountEl.value = 1;

        refresh();
      };
      backEl.onchange = () => {
        if (backEl.checked && !canPacket) {
          backEl.checked = false;
          packetBox.style.display = 'none';
          toast(stockOn ? '红包不足，这笔先不记回礼红包，后续补发可补勾' : '红包总数还没设，这笔先不记回礼红包，后续补设后可补勾');
          refresh();
          return;
        }
        packetBox.style.display = backEl.checked ? 'flex' : 'none';
        if (backEl.checked && !Number(packetEl.value)) packetEl.value = 1;
        if (backEl.checked && stockOn) packetEl.value = Math.max(1, Math.min(availLeft, Number(packetEl.value) || 1));
        refresh();
      };
      packetEl.oninput = () => {
        if (stockOn) packetEl.value = Math.max(1, Math.min(availLeft, Number(packetEl.value) || 1));
        refresh();
      };

      const voiceBtn = el.querySelector('#g-voice');
      const vhint = el.querySelector('#g-vhint');
      voiceBtn.onclick = () => {
        startVoice(
          (text) => {
            const r = parseVoiceGift(text);
            vhint.style.display = 'block';
            vhint.textContent = '听到：「' + text + '」→ ' + (r.name || '未识别姓名') + ' ' + (r.amount ? r.amount + ' 元' : '未识别金额');
            if (r.amount) {
              if (typeEl.value === 'group' && modeEl.value === 'total') totalEl.value = r.amount;
              else members[0].amount = r.amount;
            }
            if (r.name) members[0].name = r.name;
            renderMembers();
          },
          (err) => {
            vhint.style.display = 'block';
            vhint.textContent = err;
          }
        );
      };
      el.querySelector('#g-addm').onclick = () => { members.push({ name: '', amount: 0 }); renderMembers(); };
      $$('[data-q]', el).forEach((b) => (b.onclick = () => {
        if (modeNow() === 'total') {
          totalEl.value = +b.dataset.q;
          renderMembers();
          return;
        }
        const idx = members[lastIdx] ? lastIdx : 0;
        members[idx].amount = +b.dataset.q;
        renderMembers();
        const back = $$('[data-ma]', el)[idx];   // 填完焦点回原位，方便接着改
        if (back) { back.focus(); back.select && back.select(); }
      }));
      el.querySelector('#g-pminus').onclick = () => {
        const i2 = el.querySelector('#g-packet');
        i2.value = Math.max(1, (Number(i2.value) || 1) - 1);
        refresh();
      };
      el.querySelector('#g-pplus').onclick = () => {
        const i2 = el.querySelector('#g-packet');
        const max = stockOn ? availLeft : 1;
        i2.value = Math.min(max, (Number(i2.value) || 1) + 1);
        refresh();
      };
      renderMembers();

      el.querySelector('[data-close2]').onclick = closeModal;
      const saveBtn = el.querySelector('[data-save]');
      saveBtn.onclick = async () => {
        if (saveBtn.disabled) return;
        const type = typeEl.value;
        const mode = type === 'group' ? modeEl.value : 'each';
        const body = {
          entry_date: el.querySelector('#g-date').value,
          type,
          amount_mode: mode,
          group_name: el.querySelector('#g-group').value.trim(),
          pay_method: el.querySelector('#g-pay').value,
          packet_count: packetNum(),
          note: el.querySelector('#g-note').value.trim(),
          total_cents: Math.round(totalNum() * 100),
          wreath_cents: wmflagEl && wmflagEl.checked ? Math.round(wreathNum() * 100) : 0,
          wreath_money_flag: wmflagEl && wmflagEl.checked ? 1 : 0,
          wreath_flag: wflagEl.checked ? 1 : 0,
          wreath_count: wflagEl.checked ? Math.max(1, Number(el.querySelector('#g-wcount').value) || 1) : 0,
          members: members
            .filter((m) => m.name.trim() || Number(m.amount))
            .map((m) => ({ name: m.name.trim(), amount_cents: mode === 'total' ? 0 : Math.round((Number(m.amount) || 0) * 100) })),
        };
        if (!body.members.length) return toast('请填写随礼人');
        if (body.type === 'group' && !body.group_name) return toast('请填写单位/团体名称');
        if (body.total_cents <= 0 && body.wreath_cents <= 0) return toast('请填写礼金金额');
        // 红包不足/总数未设都不拒收礼金：这笔按未回红包入账，后续补设/补发再编辑补勾
        let packetDropped = false;
        let dropReason = '';
        if (!stockOn) {
          if (!isEdit) { body.packet_count = 0; packetDropped = true; dropReason = 'nostock'; }
          // 编辑保留该笔历史个数，后端同口径，不误清旧记录
        } else if (packetNum() > availLeft) {
          body.packet_count = 0; packetDropped = true; dropReason = 'short';
        }
        try {
          saveBtn.disabled = true;
          if (isEdit) {
            await api(`/api/gifts/${g.id}`, { method: 'PUT', body });
          } else {
            const res = await api('/api/gifts', { method: 'POST', body });
            speakGift({ type, amount_mode: mode, group_name: body.group_name, members: body.members, total_cents: body.total_cents });
            markVoiceSeen(res && res.id);
          }
          closeModal();
          const dropMsg = dropReason === 'nostock'
            ? '已保存；红包总数还没设，这笔未记回礼红包，补设后可在编辑里补勾'
            : '已保存；红包不足，这笔未记回礼红包，后续补发可在编辑里补勾';
          toast(packetDropped ? dropMsg : '已保存');
          cb && cb();
        } catch (e) {
          saveBtn.disabled = false;
          toast(e.message);
        }
      };
    },
  });
}

async function openGiftDetail(x) {
  if (!x) return;
  const ms = x.members || [];
  sheet({
    title: '随礼详情',
    body: `
      <div class="row" style="padding-top:0"><div class="grow">
        <div class="t" style="font-size:17px">${esc(x.type === 'group' ? x.group_name : ms.map((m) => m.name).join('、'))}</div>
        <div class="s">${esc(x.entry_date)} · ${x.type === 'group' ? '单位/团体' : '个人'} · ${payLabel(x.pay_method)}</div></div>
        <div class="amt in" style="font-size:20px">${money(x.total_cents)}</div></div>
      ${x.status === 'void' ? '<div class="notice red">该笔已作废</div>' : ''}
      <table class="print-table" style="margin-top:8px">
        <tr><th style="width:80px">姓名</th><th>金额</th></tr>
        ${ms.map((m) => `<tr><td>${esc(m.name)}</td><td class="num">${m.amount_cents ? money(m.amount_cents) : '—'}</td></tr>`).join('')}
        <tr><th>礼金合计</th><td class="num"><b>${money(x.total_cents)}</b></td></tr>
        ${x.wreath_cents || x.wreath_flag ? `<tr><th>花圈 / 礼炮</th><td class="num">${x.wreath_flag ? `花圈 ${x.wreath_count || 1} 个` : ''} ${x.wreath_cents ? `<span class="hl-wreath">礼炮花圈 ${money(x.wreath_cents)} 不计现金</span>` : ''}</td></tr>` : ''}
      </table>
      <div class="inline-hint">回礼红包：${x.packet_count || '未回'}${x.packet_count ? ' 个' : ''}${x.note ? ' · 备注：' + esc(x.note) : ''}</div>
    `,
    foot: isWriter()
      ? `<button class="btn btn-block" data-edit>修改</button><button class="btn btn-danger btn-block" data-void>作废</button>`
      : `<button class="btn btn-block" data-c2>关闭</button>`,
    onMount: (el) => {
      const c2 = el.querySelector('[data-c2]');
      if (c2) c2.onclick = closeModal;
      const ed = el.querySelector('[data-edit]');
      if (ed)
        ed.onclick = () => {
          closeModal();
          openGiftForm(x, () => renderGifts());
        };
      const vd = el.querySelector('[data-void]');
      if (vd)
        vd.onclick = async () => {
          const y = await confirmSheet('作废这笔随礼？', '作废后不计入合计，记录保留可查。', '确认作废', true);
          if (!y) return;
          try {
            await api(`/api/gifts/${x.id}/void`, { method: 'POST' });
            closeModal();
            toast('已作废');
            renderGifts();
          } catch (e) {
            toast(e.message);
          }
        };
    },
  });
}

/* ================= 家属端 · 随礼显示屏（全屏大屏） ================= */
async function renderGiftScreen() {
  if (!isFamily()) { location.hash = '#/home'; S.route = 'home'; return renderHome(); }

  document.body.classList.add('screen-lock');
  $('#app').innerHTML = `
  <div class="screen-full">
    <div class="screen-ctrl" id="screen-ctrl">
      <button class="ctrl-btn" data-voice-toggle type="button">
        <span class="vt-ico">${voiceOn() ? '🔊' : '🔇'}</span><span class="vt-txt">播报：${voiceOn() ? '开' : '关'}</span>
      </button>
      <button class="ctrl-btn" data-screen-exit type="button">⛶ 退出全屏</button>
    </div>
    <div class="screen-title">吊唁礼簿</div>
    <div class="ledger-row" id="sf-grid"><div class="ledger-track" id="sf-track"></div></div>
  </div>`;

  let gifts = [];
  let cardsHtml = '';
  let trackDoubled = false;

  /* 单额团体（每人各填各的）拆成每人一张个人卡；共额团体仍一张卡：单位名 + 成员名并排 */
  const specsOf = (g) => {
    const ms = (g.members || []).filter((m) => m && m.name);
    const isEachGroup = g.type === 'group' && g.amount_mode === 'each' && ms.length > 1;
    if (isEachGroup) {
      return ms.map((m) => ({ g, name: m.name, cents: m.amount_cents, per: true }));
    }
    return [{ g, name: null, cents: g.total_cents, per: false }];
  };

  const nameChars = (name) =>
    String(name || '').split('').map((ch) => `<span class="lc">${esc(ch)}</span>`).join('');

  const nameCellHtml = (s) => {
    const g = s.g;
    if (s.per) {
      return `<div class="l-name-cell"><div class="l-name">${nameChars(s.name)}</div></div>`;
    }
    if (g.type === 'group' && g.group_name) {
      const members = (g.members || []).map((m) => (m && m.name) || '').filter(Boolean);
      const mem = members.map((n) => `<div class="l-name m">${nameChars(n)}</div>`).join('');
      return `<div class="l-name-cell"><div class="l-name h">${nameChars(g.group_name)}</div>${mem}</div>`;
    }
    const members = (g.members || []).map((m) => (m && m.name) || '').filter(Boolean);
    return `<div class="l-name-cell"><div class="l-name">${nameChars(members[0] || g.group_name || '—')}</div></div>`;
  };

  const knownIds = new Set();
  let lastKey = '';

  /* 名单没变化时不重建 DOM，避免走马灯每 3 秒回跳起点 */
  const draw = () => {
    if (S.route !== 'screen') return;
    const rows = gifts.filter((g) => g.status !== 'void');
    const key = rows.map((g) => g.id + (g.status || '')).join('|');
    if (key === lastKey) return;
    lastKey = key;
    const latestId = rows.length ? rows[0].id : null;
    const track = $('#sf-track');
    if (!rows.length) {
      track.innerHTML = '<div class="sf-empty">还没有随礼记录</div>';
      fitMarquee();
      return;
    }
    const specs = rows.flatMap(specsOf);
    cardsHtml = specs
      .map((s) => {
        const g = s.g;
        const upper = cnUpper(s.cents) || '送花圈';
        const num = s.cents > 0 ? money(s.cents) : '—';
        return `<div class="ledger ${g.id === latestId ? 'latest' : ''}" data-gift-id="${g.id}">
          ${nameCellHtml(s)}
          <div class="l-band-cell"><div class="l-band">奠仪</div></div>
          <div class="l-amount-cell"><div class="l-amount">${esc(upper)}</div></div>
          <div class="l-num-cell"><div class="l-num">${num}</div></div>
        </div>`;
      })
      .join('');
    /* 先只放一份，由 fitMarquee 按宽度决定是否复制一份循环滚动 */
    track.innerHTML = cardsHtml;
    trackDoubled = false;
    fitMarquee();
  };

  /* 始终从右往左循环滚动；按半份内容宽度和固定速度算一圈时长 */
  const fitMarquee = () => {
    const row = $('#sf-grid'), track = $('#sf-track');
    if (!row || !track || !cardsHtml) return;
    /* 先按单份内容判断宽度，避免上一次的双份影响测量 */
    if (trackDoubled) { track.innerHTML = cardsHtml; trackDoubled = false; }
    const one = track.scrollWidth;
    if (one <= 0) return;
    /* 一份内容就放得下：只显示一份、居中不滚动，避免出现重复名字 */
    if (one <= row.clientWidth) {
      track.classList.add('no-scroll');
      return;
    }
    track.classList.remove('no-scroll');
    track.innerHTML = cardsHtml + cardsHtml;
    trackDoubled = true;
    const half = track.scrollWidth / 2;
    track.style.setProperty('--sf-dur', (half / 45) + 's');
  };

  /* 复位滚动到开头，让新登记的礼卡在最左侧可见 */
  const resetScrollStart = () => {
    const track = $('#sf-track');
    if (!track) return;
    track.style.animation = 'none';
    void track.offsetWidth;
    track.style.animation = '';
  };

  /* 新登记后暂停走马灯停留 ms 毫秒，到时再继续滚动 */
  let pauseTimer = null;
  const pauseMarquee = (ms) => {
    const track = $('#sf-track');
    if (!track) return;
    track.style.animationPlayState = 'paused';
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => {
      if (track) track.style.animationPlayState = 'running';
    }, ms);
  };

  const jumpToFresh = (fresh) => {
    resetScrollStart();
    fresh.forEach((g) => {
      document.querySelectorAll(`[data-gift-id="${CSS.escape(g.id)}"]`).forEach((card) => {
        card.classList.add('flash');
        setTimeout(() => card.classList.remove('flash'), 6000);
      });
    });
    pauseMarquee(6000);
    speakGift(fresh[fresh.length - 1]);
  };

  const load = async (first) => {
    if (S.route !== 'screen') { clearInterval(S.screenTick); return; }
    try {
      const r = await api('/api/gifts');
      gifts = r.items || [];
      const fresh = [];
      for (const g of gifts) {
        if (!knownIds.has(g.id)) {
          knownIds.add(g.id);
          if (!first && g.status === 'normal') fresh.push(g);
        }
      }
      draw();
      if (fresh.length) jumpToFresh(fresh);
    } catch {}
  };

  // 悬浮控制：鼠标移动 / 触摸才出现，3 秒后自动隐藏
  const ctrl = $('#screen-ctrl');
  let ctrlTimer = null;
  const showCtrl = () => {
    ctrl.classList.add('show');
    clearTimeout(ctrlTimer);
    ctrlTimer = setTimeout(() => ctrl.classList.remove('show'), 3000);
  };
  document.addEventListener('mousemove', showCtrl);
  document.addEventListener('touchstart', showCtrl);
  window.addEventListener('resize', fitMarquee);

  const cleanup = () => {
    clearInterval(S.screenTick);
    clearTimeout(ctrlTimer);
    clearTimeout(pauseTimer);
    document.removeEventListener('mousemove', showCtrl);
    document.removeEventListener('touchstart', showCtrl);
    document.removeEventListener('touchend', retryFullscreen);
    window.removeEventListener('resize', fitMarquee);
    document.body.classList.remove('screen-lock');
  };

  // 进入全屏，并尝试锁定横屏（部分手机浏览器不允许锁方向，保持横屏布局即可）
  const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {}
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch {}
  };
  // 浏览器要求全屏必须来自用户手势：若自动进入失败，首次触摸屏幕时再补一次
  const retryFullscreen = () => {
    if (document.fullscreenElement) return;
    enterFullscreen();
  };
  await enterFullscreen();
  document.addEventListener('touchend', retryFullscreen, { once: true });

  $('[data-screen-exit]').onclick = async () => {
    cleanup();
    try { if (document.exitFullscreen && document.fullscreenElement) await document.exitFullscreen(); } catch {}
    location.hash = '#/home';
    S.route = 'home';
    renderHome();
  };

  const vtb = $('[data-voice-toggle]');
  if (vtb)
    vtb.onclick = () => {
      const on = !voiceOn();
      setVoiceOn(on);
      vtb.classList.toggle('on', on);
      vtb.classList.toggle('off', !on);
      const ico = vtb.querySelector('.vt-ico');
      const txt = vtb.querySelector('.vt-txt');
      if (ico) ico.textContent = on ? '🔊' : '🔇';
      if (txt) txt.textContent = '播报：' + (on ? '开' : '关');
      if (on) {
        voiceTest();
      } else if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };

  await load(true);
  /* 字体加载完成后卡片宽度可能变化，重新算一次滚动时长 */
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitMarquee());
  clearInterval(S.screenTick);
  S.screenTick = setInterval(() => load(false), 3000);
}
