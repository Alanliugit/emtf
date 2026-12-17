/* ================= 各页面 ================= */
const CATS = ['棺木', '寿衣', '酒席', '烟酒', '乐队', '纸扎', '车费', '红包', '杂支', '其他'];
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
  if (!silent) await viewShell('支出');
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
  const groups = dayGroup(items);

  content.innerHTML = `
    <div class="card" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      <div style="flex:1;min-width:140px">
        <div class="muted">支出合计</div>
        <div style="font-size:24px;font-weight:650;color:var(--accent);font-variant-numeric:tabular-nums">${money(total)}</div>
        <div class="muted" style="margin-top:2px">${live.length} 笔 · 现金 ${money(cash)} · 线上 ${money(total - cash)}</div>
      </div>
      ${isWriter() ? `<button class="btn btn-primary" data-add>＋ 记一笔支出</button>` : ''}
    </div>

    ${
      groups.length
        ? groups
            .map(([day, rows]) => {
              const sum = rows.filter((r) => r.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
              return `<div class="card">
                <div class="day-head"><span class="d">${esc(shortDate(day))}</span>
                  <span style="margin-left:auto">支出 <b style="color:var(--accent)">${money(sum)}</b> · ${rows.length} 笔</span></div>
                <div class="list">
                  ${rows
                    .map(
                      (x) => `<div class="row" data-exp="${x.id}" style="cursor:pointer">
                        <div class="grow">
                          <div class="t">${esc(x.item_name)} ${x.status === 'void' ? '<span class="tag void">已作废</span>' : ''}${x.status === 'pending' ? '<span class="tag pending">待家属审批</span>' : ''}${x.status === 'rejected' ? '<span class="tag rejected">未通过</span>' : ''}</div>
                          <div class="s">${esc(x.category || '其他')} · ${x.qty}${esc(x.unit || '')} × ${money(x.unit_price_cents)}${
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
        : `<div class="card"><div class="empty"><div class="big">−</div>还没有支出记录${isWriter() ? '<br>点上方按钮记第一笔' : ''}</div></div>`
    }
    <div style="height:10px"></div>`;

  const add = $('[data-add]');
  if (add) add.onclick = () => openExpenseForm(null, () => renderExpenses());
  $$('[data-exp]').forEach((el) => {
    el.onclick = () => openExpenseDetail(items.find((x) => x.id === el.dataset.exp));
  });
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
  const e = exp || { entry_date: todayStr(), category: '其他', qty: 1, unit: '', pay_method: 'cash', item_name: '', buyer: '', note: '', unit_price_cents: 0, total_cents: 0 };

  sheet({
    title: isEdit ? '修改支出' : '记一笔支出',
    wide: true,
    body: `
      <div class="grid2">
        <div class="field"><label>日期</label><input class="input" id="f-date" type="date" value="${esc(e.entry_date)}"></div>
        <div class="field"><label>分类</label>
          <select class="select" id="f-cat">${CATS.map((c) => `<option ${c === e.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>物品名称</label><input class="input" id="f-name" placeholder="如 中华烟" value="${esc(e.item_name)}"></div>
      <div class="grid3">
        <div class="field"><label>单位</label><input class="input" id="f-unit" placeholder="条/箱/桌" value="${esc(e.unit || '')}"></div>
        <div class="field"><label>数量</label><input class="input" id="f-qty" type="number" inputmode="decimal" step="0.01" value="${e.qty}"></div>
        <div class="field"><label>单价（元）</label><input class="input" id="f-price" type="number" inputmode="decimal" step="0.01" value="${e.unit_price_cents ? yuanNum(e.unit_price_cents) : ''}"></div>
      </div>
      <div class="field"><label>总价（元）</label><input class="input" id="f-total" type="number" inputmode="decimal" step="0.01" value="${e.total_cents ? yuanNum(e.total_cents) : ''}">
        <div class="inline-hint">填数量与单价会自动算总价，也可直接改总价</div></div>
      <div class="grid2">
        <div class="field"><label>采购人</label><input class="input" id="f-buyer" placeholder="谁去买的" value="${esc(e.buyer || '')}"></div>
        <div class="field"><label>支付方式</label>
          <select class="select" id="f-pay">${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${k === e.pay_method ? 'selected' : ''}>${v}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>发票照片</label>
        <label class="upload-box" style="display:block">📷 拍照 / 选择照片<input type="file" accept="image/*" capture="environment" multiple id="f-file" style="display:none"></label>
        <div class="thumbs" id="f-thumbs">${files.map((k) => `<img src="/api/file/${encodeURIComponent(k)}" data-k="${esc(k)}">`).join('')}</div>
      </div>
      <div class="field"><label>备注</label><textarea class="input" id="f-note" placeholder="选填">${esc(e.note || '')}</textarea></div>
      ${S.caseInfo && S.caseInfo.threshold_cents ? `<div class="inline-hint">单笔 ≥ ${money(S.caseInfo.threshold_cents)} 将自动进入家属审批</div>` : ''}
    `,
    foot: `<button class="btn btn-block" data-close2>取消</button><button class="btn btn-primary btn-block" data-save>保存</button>`,
    onMount: (el) => {
      const keys = [...files];
      const qty = el.querySelector('#f-qty');
      const price = el.querySelector('#f-price');
      const total = el.querySelector('#f-total');
      let manual = false;
      const recalc = () => {
        if (manual) return;
        const t = (Number(qty.value) || 0) * (Number(price.value) || 0);
        total.value = t ? +t.toFixed(2) : '';
      };
      qty.oninput = recalc;
      price.oninput = recalc;
      total.oninput = () => (manual = true);

      el.querySelector('#f-file').onchange = async (ev) => {
        const fl = [...ev.target.files].slice(0, 4);
        ev.target.value = '';
        for (const f of fl) {
          try {
            const k = await uploadImage(f);
            keys.push(k);
            const img = document.createElement('img');
            img.src = `/api/file/${encodeURIComponent(k)}`;
            el.querySelector('#f-thumbs').appendChild(img);
          } catch (err) {
            toast('上传失败：' + err.message);
          }
        }
      };
      el.querySelector('[data-close2]').onclick = closeModal;
      el.querySelector('[data-save]').onclick = async () => {
        const body = {
          entry_date: el.querySelector('#f-date').value,
          category: el.querySelector('#f-cat').value,
          item_name: el.querySelector('#f-name').value.trim(),
          unit: el.querySelector('#f-unit').value.trim(),
          qty: Number(qty.value) || 1,
          unit_price: Number(price.value) || 0,
          total_cents: total.value ? Math.round(Number(total.value) * 100) : 0,
          buyer: el.querySelector('#f-buyer').value.trim(),
          pay_method: el.querySelector('#f-pay').value,
          note: el.querySelector('#f-note').value.trim(),
          files: keys,
        };
        if (!body.item_name) return toast('请填写物品名称');
        if (!body.total_cents) return toast('请填写金额');
        try {
          const r = isEdit
            ? await api(`/api/expenses/${exp.id}`, { method: 'PUT', body })
            : await api('/api/expenses', { method: 'POST', body });
          closeModal();
          toast(r.status === 'pending' ? '已保存，等待家属审批' : '已保存');
          cb && cb();
        } catch (err) {
          toast(err.message);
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
      ${files.length ? `<div class="thumbs">${files.map((k) => `<img src="/api/file/${encodeURIComponent(k)}" style="width:88px;height:88px;cursor:pointer" onclick="window.open(this.src)">`).join('')}</div>` : '<div class="inline-hint">无发票照片</div>'}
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
  if (!silent) await viewShell('收入 · 随礼');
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
  const cash = live.filter((x) => x.pay_method === 'cash').reduce((s, x) => s + x.total_cents - (x.wreath_cents || 0), 0);
  const packets = live.reduce((s, x) => s + (x.packet_count || 0), 0);
  const personCount = live.reduce((s, x) => s + (x.members || []).length, 0);
  const groups = dayGroup(items);

  content.innerHTML = `
    <div class="card" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      <div style="flex:1;min-width:140px">
        <div class="muted">礼金合计</div>
        <div style="font-size:24px;font-weight:650;color:var(--green);font-variant-numeric:tabular-nums">${money(total)}</div>
        <div class="muted" style="margin-top:2px">${live.length} 笔 · ${personCount} 人 · 现金 ${money(cash)}${wreath ? ' · 炮火花圈 ' + money(wreath) : ''} · 回礼 ${packets} 个</div>
      </div>
      ${isWriter() ? `<button class="btn btn-green" data-add>＋ 记一笔礼金</button>` : ''}
    </div>

    ${
      groups.length
        ? groups
            .map(([day, rows]) => {
              const sum = rows.filter((r) => r.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
              return `<div class="card">
                <div class="day-head"><span class="d">${esc(shortDate(day))}</span>
                  <span style="margin-left:auto">收礼 <b style="color:var(--green)">${money(sum)}</b> · ${rows.length} 笔</span></div>
                <div class="list">
                  ${rows
                    .map((x) => {
                      const names = (x.members || []).map((m) => m.name).join('、');
                      const title = x.type === 'group' ? x.group_name : names || '—';
                      return `<div class="row" data-gift="${x.id}" style="cursor:pointer">
                        <div class="grow">
                          <div class="t">${esc(title)} ${x.type === 'group' ? `<span class="tag">团体 ${x.members.length}人</span>` : ''} ${x.wreath_cents ? `<span class="tag">炮火花圈 ${money(x.wreath_cents)}</span>` : ''} ${x.status === 'void' ? '<span class="tag void">已作废</span>' : ''}</div>
                          <div class="s">${x.type === 'group' ? `团体 ${x.members.length} 人${x.amount_mode === 'total' ? ' · 共金额' : ' · 单金额'}` : payLabel(x.pay_method)} ${x.packet_count ? '· 回礼 ' + x.packet_count + ' 个' : ''}</div>
                        </div>
                        <div class="amt in">${money(x.total_cents)}</div>
                      </div>`;
                    })
                    .join('')}
                </div>
              </div>`;
            })
            .join('')
        : `<div class="card"><div class="empty"><div class="big">＋</div>还没有随礼记录${isWriter() ? '<br>点上方按钮记第一笔' : ''}</div></div>`
    }
    <div style="height:10px"></div>`;

  const add = $('[data-add]');
  if (add) add.onclick = () => openGiftForm(null, () => renderGifts());
  $$('[data-gift]').forEach((el) => {
    el.onclick = () => openGiftDetail(items.find((x) => x.id === el.dataset.gift));
  });
}

async function openGiftForm(g, cb) {
  const isEdit = !!g;
  const base = g || { entry_date: todayStr(), type: 'individual', group_name: '', pay_method: 'cash', packet_count: 1, note: '', wreath_cents: 0, amount_mode: 'each', total_cents: 0, members: [{ name: '', amount_cents: 0 }] };
  const quick = [100, 200, 300, 500, 1000];
  const initMode = base.amount_mode === 'total' ? 'total' : 'each';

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
        <label>礼金总额（整包）</label>
        <input class="input" id="g-total" type="number" inputmode="decimal" placeholder="如 1000" value="${base.total_cents ? base.total_cents / 100 : ''}">
      </div>
      <div class="field"><label>快捷金额</label><div class="quick" id="g-quick">${quick.map((v) => `<button data-q="${v}">${v}</button>`).join('')}</div></div>
      <div class="grid2">
        <div class="field"><label>收款方式</label>
          <select class="select" id="g-pay">${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${k === base.pay_method ? 'selected' : ''}>${v}</option>`).join('')}</select>
        </div>
        <div class="field"><label>回礼红包（个）</label>
          <div style="display:flex;gap:8px;align-items:center">
            <button class="btn btn-sm" id="g-pminus" style="min-width:44px">−</button>
            <input class="input" id="g-packet" type="number" inputmode="numeric" min="0" value="${base.packet_count || 0}" style="text-align:center">
            <button class="btn btn-sm" id="g-pplus" style="min-width:44px">＋</button>
          </div>
        </div>
      </div>
      <div class="field"><label>其中炮火花圈（折价）</label>
        <input class="input" id="g-wreath" type="number" inputmode="decimal" placeholder="没有就留空，如 200" value="${base.wreath_cents ? base.wreath_cents / 100 : ''}">
        <div class="inline-hint">炮火、花圈这类实物折成钱，算在礼金里；这部分不计入现金实收</div>
      </div>
      <div class="field"><label>备注</label><textarea class="input" id="g-note" placeholder="选填">${esc(base.note || '')}</textarea></div>
      <div class="card" style="box-shadow:none;background:var(--surface-2);padding:12px 14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="muted">礼金合计</span>
          <b style="font-size:20px;color:var(--green)" id="g-sum">¥0</b>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:13px">
          <span class="muted" id="g-wlabel">其中炮火花圈 ¥0</span>
          <span class="muted" id="g-netlabel">现金实收 ¥0</span>
        </div>
      </div>
    `,
    foot: `<button class="btn btn-block" data-close2>取消</button><button class="btn btn-green btn-block" data-save>保存</button>`,
    onMount: (el) => {
      let members = (base.members || []).map((m) => ({ name: m.name || '', amount: (m.amount_cents || 0) / 100 }));
      if (!members.length) members = [{ name: '', amount: 0 }];
      if (base.type === 'group' && members.length === 1) members.push({ name: '', amount: 0 });

      const typeEl = el.querySelector('#g-type');
      const modeEl = el.querySelector('#g-mode');
      const totalEl = el.querySelector('#g-total');
      const wEl = el.querySelector('#g-wreath');

      const modeNow = () => (typeEl.value === 'group' ? modeEl.value : 'each');
      const totalNum = () => (modeNow() === 'total' ? Number(totalEl.value) || 0 : members.reduce((s, m) => s + (Number(m.amount) || 0), 0));
      const wreathNum = () => Number(wEl.value) || 0;

      const refresh = () => {
        const t = totalNum();
        const w = wreathNum();
        el.querySelector('#g-sum').textContent = money(Math.round(t * 100));
        el.querySelector('#g-wlabel').textContent = '其中炮火花圈 ' + money(Math.round(w * 100));
        const net = el.querySelector('#g-netlabel');
        net.textContent = '现金实收 ' + money(Math.round((t - w) * 100));
        net.style.color = w > t ? 'var(--accent)' : '';
      };

      const renderMembers = () => {
        const isGroup = typeEl.value === 'group';
        const one = isGroup && modeEl.value === 'total';
        const box = el.querySelector('#g-members');
        box.innerHTML = members
          .map(
            (m, i) => `<div style="display:flex;gap:8px;margin-bottom:8px">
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
        $$('[data-mn]', box).forEach((i2) => (i2.oninput = (ev) => (members[+i2.dataset.mn].name = ev.target.value)));
        $$('[data-ma]', box).forEach((i2) => (i2.oninput = (ev) => { members[+i2.dataset.ma].amount = Number(ev.target.value) || 0; refresh(); }));
        $$('[data-mdel]', box).forEach((b) => (b.onclick = () => { members.splice(+b.dataset.mdel, 1); renderMembers(); refresh(); }));
        refresh();
      };

      typeEl.onchange = (ev) => {
        el.querySelector('#g-gwrap').style.display = ev.target.value === 'group' ? 'block' : 'none';
        if (ev.target.value === 'group' && members.length === 1) members.push({ name: '', amount: 0 });
        renderMembers();
      };
      modeEl.onchange = () => renderMembers();
      totalEl.oninput = refresh;
      wEl.oninput = refresh;
      el.querySelector('#g-addm').onclick = () => { members.push({ name: '', amount: 0 }); renderMembers(); };
      $$('[data-q]', el).forEach((b) => (b.onclick = () => {
        if (modeNow() === 'total') totalEl.value = +b.dataset.q;
        else members[0].amount = +b.dataset.q;
        renderMembers();
      }));
      el.querySelector('#g-pminus').onclick = () => {
        const i2 = el.querySelector('#g-packet');
        i2.value = Math.max(0, (Number(i2.value) || 0) - 1);
      };
      el.querySelector('#g-pplus').onclick = () => {
        const i2 = el.querySelector('#g-packet');
        i2.value = Math.max(0, (Number(i2.value) || 0) + 1);
      };
      renderMembers();

      el.querySelector('[data-close2]').onclick = closeModal;
      el.querySelector('[data-save]').onclick = async () => {
        const type = typeEl.value;
        const mode = type === 'group' ? modeEl.value : 'each';
        const body = {
          entry_date: el.querySelector('#g-date').value,
          type,
          amount_mode: mode,
          group_name: el.querySelector('#g-group').value.trim(),
          pay_method: el.querySelector('#g-pay').value,
          packet_count: Math.max(0, Number(el.querySelector('#g-packet').value) || 0),
          note: el.querySelector('#g-note').value.trim(),
          total_cents: Math.round(totalNum() * 100),
          wreath_cents: Math.round(wreathNum() * 100),
          members: members
            .filter((m) => m.name.trim() || Number(m.amount))
            .map((m) => ({ name: m.name.trim(), amount_cents: mode === 'total' ? 0 : Math.round((Number(m.amount) || 0) * 100) })),
        };
        if (!body.members.length) return toast('请填写随礼人');
        if (body.type === 'group' && !body.group_name) return toast('请填写单位/团体名称');
        if (body.total_cents <= 0) return toast('请填写礼金金额');
        if (body.wreath_cents > body.total_cents) return toast('炮火花圈不能大于礼金合计');
        try {
          if (isEdit) await api(`/api/gifts/${g.id}`, { method: 'PUT', body });
          else await api('/api/gifts', { method: 'POST', body });
          closeModal();
          toast('已保存');
          cb && cb();
        } catch (e) {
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
        ${x.wreath_cents ? `<tr><th>其中炮火花圈</th><td class="num">${money(x.wreath_cents)}</td></tr>
        <tr><th>现金实收</th><td class="num"><b style="color:var(--green)">${money(x.total_cents - x.wreath_cents)}</b></td></tr>` : ''}
      </table>
      <div class="inline-hint">回礼红包：${x.packet_count} 个${x.note ? ' · 备注：' + esc(x.note) : ''}</div>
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
