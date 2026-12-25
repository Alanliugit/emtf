/* ================= 回礼红包 / 每日核算 / 导出 / 管理端 ================= */

const statusLabel = (s) => ({ normal: '正常', pending: '待审批', rejected: '未通过', void: '已作废' }[s] || s);
const dayStatus = (s) => ({ open: '记账中', submitted: '待家属确认', confirmed: '已确认', rejected: '家属有异议' }[s] || s);
const dayTagCls = (s) => ({ open: '', submitted: 'pending', confirmed: 'confirmed', rejected: 'rejected' }[s] || '');

/* ---------- 回礼红包 ---------- */
async function renderRedPacket(silent) {
  if (!silent) await viewShell('回礼 / 红包');
  const content = $('#content');
  if (!content) return;
  let d;
  try {
    d = await api('/api/rp');
  } catch (e) {
    return toast(e.message);
  }
  const total = d.packets_total || 0;
  const sent = d.packets_sent || 0;
  const left = Math.max(0, total - sent);
  const pct = total ? Math.min(100, (sent / total) * 100) : 0;
  const over = total > 0 && sent > total;
  const unit = d.rp_unit_cents || 0;

  content.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>回礼红包进度</h3><span class="badge ${over ? 'rejected' : ''}">共 ${total || '—'} 个</span></div>
      <div style="display:flex;align-items:flex-end;gap:22px;margin:2px 0 10px">
        <div>
          <div style="font-size:38px;font-weight:700;line-height:1;color:var(--accent);font-variant-numeric:tabular-nums">${sent}</div>
          <div class="muted" style="margin-top:4px">已发红包</div>
        </div>
        <div style="width:1px;height:46px;background:var(--line)"></div>
        <div>
          <div style="font-size:38px;font-weight:700;line-height:1;color:var(--green);font-variant-numeric:tabular-nums">${total ? left : '—'}</div>
          <div class="muted" style="margin-top:4px">剩余红包</div>
        </div>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="muted" style="margin-top:8px">单个红包 ${unit ? money(unit) : '—'} · 共 ${total || '—'} 个${unit && total ? ` · 合计 ${money(unit * total)}` : ''}</div>
      <div class="muted" style="margin-top:2px">已按回礼红包计入支出：<b style="color:var(--accent)">${money(d.rp_gift_money || 0)}</b>（${sent} 个 × ${unit ? money(unit) : '—'}）</div>
      ${
        over
          ? `<div class="notice red" style="margin-top:10px">已发 ${sent} 个，超过设定的 ${total} 个。把下面「红包总数」改大即可，数据会跟着对平。</div>`
          : ''
      }
    </div>

    ${
      isWriter()
        ? `<div class="card">
            <div class="card-head"><h3>回礼红包设置</h3><span class="muted">记账人填写</span></div>
            <div class="grid2">
              <div class="field"><label>单个红包金额（元）</label><input class="input" id="rp-unit" type="number" inputmode="decimal" value="${unit ? yuanNum(unit) : ''}" placeholder="如 20"></div>
              <div class="field"><label>红包总数（个）</label><input class="input" id="rp-count" type="number" inputmode="numeric" value="${total || ''}" placeholder="如 500"></div>
            </div>
            <div class="inline-hint" id="rp-calc">合计 —</div>
            <button class="btn btn-primary btn-block" id="rp-save" style="margin-top:12px">保存设置</button>
            <div class="inline-hint">红包不够了就把「红包总数」改大再保存，已发个数不变，进度会自动重算。</div>
          </div>`
        : ''
    }

    <div class="card">
      <div class="card-head"><h3>说明</h3></div>
      <div class="muted" style="font-size:13px;line-height:1.8">
        · 在「记一笔礼金」里勾选「已回红包」，填几个就消耗几个红包，并按单个金额计入<b>支出合计</b>。<br>
        · 已发 ${sent} 个 × ${unit ? money(unit) : '—'} = ${money(d.rp_gift_money || 0)}，已经算在支出里，不用重复记支出。<br>
        · 单独发红包的功能已取消，给帮忙人员的红包请直接记「支出/采购」，用途选「人情工资」。
      </div>
    </div>
    <div style="height:10px"></div>`;

  const calc = () => {
    const u = Number($('#rp-unit')?.value) || 0;
    const n = Number($('#rp-count')?.value) || 0;
    const el = $('#rp-calc');
    if (!el) return;
    el.innerHTML = u && n ? `合计 <b>${money(Math.round(u * n * 100))}</b>（${money(Math.round(u * 100))} × ${n} 个）` : '合计 —';
  };
  const ui = $('#rp-unit');
  const ci = $('#rp-count');
  if (ui) {
    ui.oninput = calc;
    ci.oninput = calc;
    calc();
    $('#rp-save').onclick = async () => {
      try {
        await api('/api/rp/settings', {
          method: 'PUT',
          body: { rp_unit_cents: Number(ui.value) || 0, rp_count: Number(ci.value) || 0 },
        });
        toast('已保存');
        renderRedPacket();
      } catch (e) {
        toast(e.message);
      }
    };
  }
}

async function renderDays(silent) {
  if (!silent) await viewShell('每日核算');
  const content = $('#content');
  if (!content) return;
  let d;
  try {
    d = await api('/api/days');
  } catch (e) {
    return toast(e.message);
  }
  const items = d.items || [];
  S.todo.days = items.filter((x) => x.status === 'submitted').length;

  content.innerHTML = `
    <div class="notice">
      每天记账结束，记账人提交当日核算 → 家属核对金额 → 点“确认无误”后当日锁定，之后修改需家属解锁。
    </div>
    ${
      items.length
        ? items
            .map((x) => {
              const canSubmit = isWriter() && (x.status === 'open' || x.status === 'rejected');
              const canConfirm = isFamily() && x.status === 'submitted';
              const canUnlock = isWriter() && x.status === 'confirmed';
              return `<div class="card">
                <div class="day-head">
                  <span class="d">${esc(shortDate(x.day))}</span>
                  <span class="tag ${dayTagCls(x.status)}">${dayStatus(x.status)}</span>
                  <span style="margin-left:auto">收 <b style="color:var(--green)">${money(x.income)}</b> · 支 <b style="color:var(--accent)">${money(x.expense)}</b></span>
                </div>
                <div class="muted" style="display:flex;gap:16px;flex-wrap:wrap">
                  ${x.wreath ? `<span>礼炮花圈 ${money(x.wreath)}</span>` : ''}
                  <span>当日结余 ${money(x.cash_balance)}</span>
                  <span>回礼 ${x.packets} 个</span>
                  ${x.confirmed_at ? `<span>确认于 ${localTime(x.confirmed_at)}</span>` : ''}
                </div>
                ${x.status === 'rejected' && x.reject_reason ? `<div class="notice red" style="margin:10px 0 0">家属意见：${esc(x.reject_reason)}</div>` : ''}
                <div class="btn-row" style="margin-top:12px">
                  ${canSubmit ? `<button class="btn btn-sm btn-primary" data-sub="${esc(x.day)}">提交核算</button>` : ''}
                  ${canConfirm ? `<button class="btn btn-sm btn-green" data-ok="${esc(x.day)}">确认无误</button><button class="btn btn-sm btn-danger" data-bad="${esc(x.day)}">有异议</button>` : ''}
                  ${canUnlock ? `<button class="btn btn-sm" data-unlock="${esc(x.day)}">申请解锁修改</button>` : ''}
                  <button class="btn btn-sm" data-print="${esc(x.day)}">打印当日</button>
                </div>
              </div>`;
            })
            .join('')
        : '<div class="card"><div class="empty"><div class="big">✓</div>还没有可核算的日期</div></div>'
    }
    <div style="height:10px"></div>`;

  $$('[data-sub]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet('提交当日核算？', '提交后家属会看到待确认提醒，确认前仍可修改。', '提交'))) return;
    try {
      await api(`/api/days/${b.dataset.sub}/submit`, { method: 'POST' });
      toast('已提交，等待家属确认');
      renderDays();
    } catch (e) {
      toast(e.message);
    }
  }));
  $$('[data-ok]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet('确认当日账目无误？', '确认后该日锁定，记账人如需修改要先向你申请解锁。', '确认无误'))) return;
    try {
      await api(`/api/days/${b.dataset.ok}/confirm`, { method: 'POST' });
      toast('已确认，当日锁定');
      renderDays();
    } catch (e) {
      toast(e.message);
    }
  }));
  $$('[data-bad]').forEach((b) => (b.onclick = () => {
    sheet({
      title: '对哪一笔有疑问？',
      body: `<div class="field"><label>说明</label><textarea class="input" id="rj-r" placeholder="如：烟酒支出金额对不上"></textarea></div>`,
      foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-danger btn-block" data-s>提交异议</button>`,
      onMount: (el) => {
        el.querySelector('[data-c]').onclick = closeModal;
        el.querySelector('[data-s]').onclick = async () => {
          try {
            await api(`/api/days/${b.dataset.bad}/reject`, { method: 'POST', body: { reason: el.querySelector('#rj-r').value } });
            closeModal();
            toast('已提交异议');
            renderDays();
          } catch (e) {
            toast(e.message);
          }
        };
      },
    });
  }));
  $$('[data-unlock]').forEach((b) => (b.onclick = () => {
    sheet({
      title: '申请解锁该日',
      body: `<div class="field"><label>修改原因</label><textarea class="input" id="ul-r" placeholder="如：漏记一笔烟钱"></textarea></div><div class="inline-hint">家属同意后，该日会重新变为可修改。</div>`,
      foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>提交申请</button>`,
      onMount: (el) => {
        el.querySelector('[data-c]').onclick = closeModal;
        el.querySelector('[data-s]').onclick = async () => {
          try {
            await api('/api/unlock-request', { method: 'POST', body: { day: b.dataset.unlock, reason: el.querySelector('#ul-r').value } });
            closeModal();
            toast('已提交申请');
            renderDays();
          } catch (e) {
            toast(e.message);
          }
        };
      },
    });
  }));
  $$('[data-print]').forEach((b) => (b.onclick = () => printDay(b.dataset.print)));
}

/* ---------- 审批 ---------- */
async function openApprovals() {
  let d;
  try {
    d = await api('/api/approvals');
  } catch (e) {
    return toast(e.message);
  }
  const pend = d.items.filter((x) => x.status === 'pending');
  sheet({
    title: '待处理申请',
    body: pend.length
      ? `<div class="list">${pend
          .map((x) => {
            let p = {};
            try {
              p = JSON.parse(x.payload || '{}');
            } catch {}
            const title =
              x.type === 'expense' ? '大额支出审批'
              : x.type === 'cig_out' ? '香烟领取审批'
              : x.type === 'cig_in_edit' ? '香烟入库修改'
              : x.type === 'partner_edit' ? '出资人信息修改'
              : x.type === 'partner_delete' ? '删除出资人'
              : x.type === 'contrib_edit' ? '出资记录修改'
              : x.type === 'contrib_delete' ? '删除出资记录'
              : '解锁已确认日期';
            let detail;
            if (x.type === 'expense') {
              detail = `${esc(p.item_name || '支出')} · ${money(p.total_cents || 0)}`;
            } else if (x.type === 'cig_out') {
              detail = `${esc(p.name || '香烟')} ${p.qty} ${esc(p.unit || '包')} · ${esc(p.person || '未记姓名')}${
                p.purpose ? ' · ' + esc(p.purpose) : ''
              } · ${esc(p.day || '')}`;
            } else if (x.type === 'cig_in_edit') {
              const b = p.before || {}, a = p.after || {};
              const diff = [];
              if (b.name !== a.name) diff.push(`品牌：${esc(b.name || '—')} → ${esc(a.name || '—')}`);
              if (b.qty !== a.qty || b.unit !== a.unit) diff.push(`数量：${b.qty} ${esc(b.unit || '包')} → ${a.qty} ${esc(a.unit || '包')}`);
              if (b.entry_date !== a.entry_date) diff.push(`日期：${esc(b.entry_date || '—')} → ${esc(a.entry_date || '—')}`);
              if (b.buyer !== a.buyer) diff.push(`入库人：${esc(b.buyer || '—')} → ${esc(a.buyer || '—')}`);
              if (b.note !== a.note) diff.push(`备注：${esc(b.note || '—')} → ${esc(a.note || '—')}`);
              detail = diff.length ? diff.join(' · ') : '内容无变化';
            } else if (x.type === 'partner_edit') {
              const b = p.before || {}, a = p.after || {};
              const diff = [];
              if (b.name !== a.name) diff.push(`称呼：${esc(b.name || '—')} → ${esc(a.name || '—')}`);
              if (b.note !== a.note) diff.push(`备注：${esc(b.note || '—')} → ${esc(a.note || '—')}`);
              detail = diff.length ? diff.join(' · ') : '内容无变化';
            } else if (x.type === 'partner_delete') {
              detail = `${esc(p.name || '')}${p.note ? ' · 备注 ' + esc(p.note) : ''}，将连同名下出资记录一起删除`;
            } else if (x.type === 'contrib_edit') {
              const b = p.before || {}, a = p.after || {};
              const diff = [];
              if (b.amount_cents !== a.amount_cents) diff.push(`金额：${money(b.amount_cents)} → ${money(a.amount_cents)}`);
              if (b.entry_date !== a.entry_date) diff.push(`日期：${esc(b.entry_date || '—')} → ${esc(a.entry_date || '—')}`);
              if (b.note !== a.note) diff.push(`备注：${esc(b.note || '—')} → ${esc(a.note || '—')}`);
              detail = `${esc(p.partner_name || '')} · ${diff.length ? diff.join(' · ') : '内容无变化'}`;
            } else if (x.type === 'contrib_delete') {
              const b = p.before || {};
              detail = `${esc(p.partner_name || '')} · ${esc(b.entry_date || '')} ${money(b.amount_cents)}${b.note ? ' · ' + esc(b.note) : ''}`;
            } else {
              detail = `${esc(p.day || '')} · ${esc(p.reason || '未填原因')}`;
            }
            return `<div class="card" style="box-shadow:none;margin-bottom:10px">
              <div style="font-weight:600">${title}</div>
              <div class="muted" style="margin:4px 0 10px">${detail}</div>
              <div class="btn-row">
                <button class="btn btn-sm btn-green" data-ap="${x.id}">同意</button>
                <button class="btn btn-sm btn-danger" data-rj="${x.id}">不同意</button>
              </div>
            </div>`;
          })
          .join('')}</div>`
      : '<div class="empty">没有待处理的申请</div>',
    foot: `<button class="btn btn-block" data-c>关闭</button>`,
    onMount: (el) => {
      el.querySelector('[data-c]').onclick = closeModal;
      $$('[data-ap]', el).forEach((b) => (b.onclick = async () => {
        try {
          await api(`/api/approvals/${b.dataset.ap}/decide`, { method: 'POST', body: { decision: 'approve' } });
          closeModal();
          toast('已同意');
          refreshCurrent();
        } catch (e) {
          toast(e.message);
        }
      }));
      $$('[data-rj]', el).forEach((b) => (b.onclick = async () => {
        try {
          await api(`/api/approvals/${b.dataset.rj}/decide`, { method: 'POST', body: { decision: 'reject' } });
          closeModal();
          toast('已拒绝');
          refreshCurrent();
        } catch (e) {
          toast(e.message);
        }
      }));
    },
  });
}

/* ---------- 导出与设置 ---------- */
async function renderExport(silent) {
  if (!silent) await viewShell('导出与设置');
  const content = $('#content');
  if (!content) return;
  const c = S.caseInfo || {};
  const isDemo = !!(S.me && S.me.demo);
  const canDelete = isWriter() && c.status !== 'delete_pending';
  content.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>事件信息</h3><span class="badge">${esc(c.code || '')}</span>${c.status === 'delete_pending' ? '<span class="tag rejected">待删除</span>' : ''}</div>
      <div class="list">
        <div class="row" style="border:none"><div class="grow"><div class="t">${esc(c.deceased_name || '')}</div><div class="s">联系人 ${esc(c.contact || '—')} · 开始 ${esc(c.start_date || '—')}</div></div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>导出 / 打印</h3></div>
      <div class="btn-row">
        <button class="btn btn-primary" data-xls>导出 Excel</button>
        <button class="btn" data-pall>打印总结算单</button>
        <button class="btn" data-pexp>打印支出采购</button>
        <button class="btn" data-pgift>打印礼单</button>
      </div>
      <div class="inline-hint">Excel 内含「支出明细」「收入明细」「每日汇总」「香烟台账」「香烟领用」，所有天数的数据各自合并在同一张表里。</div>
    </div>

    ${
      isWriter()
        ? `<div class="card">
            <div class="card-head"><h3>大额支出审批</h3></div>
            <div class="field" style="margin-bottom:8px"><label>阈值（元）</label>
              <input class="input" id="thr" type="number" inputmode="decimal" value="${c.threshold_cents ? yuanNum(c.threshold_cents) : ''}" placeholder="0 表示不启用">
              <div class="inline-hint">单笔支出 ≥ 该金额时，需家属在手机上同意后才计入合计</div>
            </div>
            <div class="field" style="margin:14px 0 8px;padding-top:14px;border-top:1px dashed var(--line)">
              <label>香烟领取审批</label>
              <label class="chk" style="margin-top:6px"><input type="checkbox" id="cig-appr" ${Number(c.cig_approval) === 1 ? 'checked' : ''}> 香烟领用需家属确认</label>
              <div class="inline-hint">打开后，记账人每次领用香烟都要家属在手机上同意，同意后才从余量里扣；关掉则领用即登记扣减。</div>
            </div>
            <button class="btn btn-block" id="thr-save">保存</button>
          </div>`
        : ''
    }

    <div class="card">
      <div class="card-head"><h3>登录密码</h3><span class="muted">当前账号 ${esc(S.me.username)}</span></div>
      <div class="grid2">
        <div class="field"><label>原密码</label><input class="input" id="pw-old" type="password" autocomplete="current-password"></div>
        <div class="field"><label>新密码（至少 6 位）</label><input class="input" id="pw-new" type="password" autocomplete="new-password"></div>
      </div>
      <button class="btn btn-block" id="pw-save">修改密码</button>
      <div class="inline-hint">忘了密码不用慌：找系统管理员，可以把两个账号的密码一键重置回账号本身。</div>
    </div>

    <div class="card">
      <div class="card-head"><h3>使用说明</h3><span class="badge">${APP_VER}</span></div>
      <div class="muted" style="line-height:1.7">不熟的地方看图文说明：怎么记礼金、怎么批量补小票、怎么提交日结、香烟怎么领。</div>
      <a class="btn btn-block" href="#/help" data-nav="help" style="margin-top:12px;display:block;text-align:center">📖 打开使用说明</a>
    </div>

    <div class="card" style="border-color:#f0d3d0">
      <div class="card-head"><h3 style="color:#a02121">危险区</h3></div>
      <div class="muted" style="line-height:1.7">
        ${
          isDemo
            ? '试用展示版是公开的演示数据，<b>不提供删除功能</b>。正式开通自己的账本后，可在这里一键删除全部数据。'
            : `白事办完后，可一键删除本案件的全部数据：账目、发票照片、账号、操作记录全部清除，删除后无法恢复。
        ${c.status === 'delete_pending' ? '<br><b style="color:#a02121">记账人已发起删除，等待家属确认。</b>' : ''}`
        }
      </div>
      <div class="btn-row" style="margin-top:12px">
        ${
          isDemo
            ? `<button class="btn btn-danger" data-del disabled>试用展示版不能删除数据</button>`
            : isWriter()
            ? `<button class="btn btn-danger" data-del ${c.status === 'delete_pending' ? 'disabled' : ''}>${c.status === 'delete_pending' ? '已发起，等待家属确认' : '发起删除全部数据'}</button>`
            : `<button class="btn btn-danger" data-del ${c.status === 'delete_pending' ? '' : 'disabled'}>${c.status === 'delete_pending' ? '确认删除（家属）' : '需记账人先发起删除'}</button>`
        }
      </div>
    </div>
    <div style="height:10px"></div>`;

  $('[data-xls]').onclick = () => exportExcel().catch((e) => toast(e.message));
  $('[data-pall]').onclick = () => printSummary();
  $('[data-pexp]').onclick = () => printExpenses();
  $('[data-pgift]').onclick = () => printGiftList();
  const ts = $('#thr-save');
  if (ts)
    ts.onclick = async () => {
      try {
        const cigAppr = $('#cig-appr').checked ? 1 : 0;
        await api('/api/case/meta', {
          method: 'PUT',
          body: { threshold_cents: Number($('#thr').value) || 0, cig_approval: cigAppr },
        });
        S.caseInfo.threshold_cents = Math.round((Number($('#thr').value) || 0) * 100);
        S.caseInfo.cig_approval = cigAppr;
        toast('已保存');
      } catch (e) {
        toast(e.message);
      }
    };
  const pws = $('#pw-save');
  if (pws)
    pws.onclick = async () => {
      const oldp = $('#pw-old').value;
      const newp = $('#pw-new').value;
      if (!oldp || !newp) return toast('请填写原密码与新密码');
      try {
        await api('/api/change-password', { method: 'POST', body: { old_password: oldp, new_password: newp } });
        $('#pw-old').value = '';
        $('#pw-new').value = '';
        toast('密码已修改，其它设备已退出登录');
      } catch (e) {
        toast(e.message);
      }
    };
  $('[data-del]').onclick = () => {
    if (isDemo) return toast('试用展示版不能删除数据，正式开通后可自行管理');
    openDeleteFlow();
  };
}

function openDeleteFlow() {
  const writer = isWriter();
  sheet({
    title: writer ? '发起删除 · 第一步' : '确认删除 · 第二步',
    body: `
      <div class="notice red">删除后账目、发票照片、账号全部消失，无法恢复。建议先导出 Excel 备份。</div>
      <div class="field"><label>请输入你的登录密码</label><input class="input" id="dl-pw" type="password" placeholder="${esc(S.me.username)}"></div>
      <div class="inline-hint">${writer ? '提交后需家属账号再次输入密码确认，才会真正删除。' : '记账人已发起删除，你确认后系统立即彻底清除。'}</div>
    `,
    foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-danger btn-block" data-s>${writer ? '提交' : '确认删除'}</button>`,
    onMount: (el) => {
      el.querySelector('[data-c]').onclick = closeModal;
      el.querySelector('[data-s]').onclick = async () => {
        const pw = el.querySelector('#dl-pw').value;
        if (!pw) return toast('请输入密码');
        try {
          await api(writer ? '/api/case/delete-request' : '/api/case/delete-confirm', { method: 'POST', body: { password: pw } });
          closeModal();
          if (writer) {
            toast('已提交，等待家属确认');
            renderExport();
          } else {
            alert('本案件数据已全部删除，感谢使用。');
            S.me = null;
            location.hash = '#/';
            renderLogin();
          }
        } catch (e) {
          toast(e.message);
        }
      };
    },
  });
}

/* ---------- 管理员端 ---------- */
async function renderAdmin(silent) {
  if (!silent) {
    $('#app').innerHTML = shellHtml('<div class="empty">加载中…</div>', '系统管理');
    bindShell();
  }
  const content = $('#content');
  if (!content) return;
  let st, inv, cs;
  try {
    [st, inv, cs] = await Promise.all([api('/api/admin/stats'), api('/api/admin/invites'), api('/api/admin/cases')]);
  } catch (e) {
    return toast(e.message);
  }

  content.innerHTML = `
    <div class="stats">
      <div class="stat"><div class="k">案件总数</div><div class="v">${st.cases}</div></div>
      <div class="stat"><div class="k">在用案件</div><div class="v" style="color:var(--green)">${st.active}</div></div>
      <div class="stat"><div class="k">可用推荐码</div><div class="v" style="color:var(--accent)">${st.available_invites}</div></div>
      <div class="stat"><div class="k">账务数据</div><div class="v" style="font-size:15px;color:var(--ink-3);padding-top:10px">不开放查看</div></div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head"><h3>修改管理员密码</h3><span class="muted">当前账号 ${esc(S.me.username)}</span></div>
      <div class="grid2">
        <div class="field"><label>原密码</label><input class="input" id="apw-old" type="password" autocomplete="current-password"></div>
        <div class="field"><label>新密码（至少 6 位）</label><input class="input" id="apw-new" type="password" autocomplete="new-password"></div>
      </div>
      <button class="btn btn-block" id="apw-save">修改密码</button>
      <div class="inline-hint">上线后请立刻改掉 admin/admin；忘记密码用 node reset-pw.mjs admin 重置。推荐码只发给真正要用的人。</div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="card-head"><h3>生成推荐码</h3><span class="muted">给对方后，对方才能开通</span></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <select class="select" id="iv-days" style="max-width:180px">
          <option value="7">7 天有效</option>
          <option value="30" selected>30 天有效</option>
          <option value="90">90 天有效</option>
          <option value="365">1 年有效</option>
        </select>
        <button class="btn btn-primary" id="iv-new">生成推荐码</button>
      </div>
      <div class="inline-hint">一个推荐码只能开通一个案件，开通后自动生成「记账人 + 家属」两个账号。</div>
    </div>

    <div class="card">
      <div class="card-head"><h3>推荐码记录</h3></div>
      <div class="list">
        ${
          inv.items.length
            ? inv.items
                .map((x) => {
                  const used = !!x.used_case_id;
                  const expired = x.expires_at && x.expires_at < new Date().toISOString();
                  return `<div class="row">
                    <div class="grow"><div class="t" style="font-family:ui-monospace,Menlo,monospace;letter-spacing:1px">${esc(x.code)}</div>
                    <div class="s">${used ? '已用于 ' + esc(x.deceased_name || x.case_code || '') : expired ? '已过期' : '有效期至 ' + x.expires_at.slice(0, 10)}</div></div>
                    ${used || expired ? `<span class="tag void">${used ? '已使用' : '已过期'}</span>` : `<button class="btn btn-sm" data-copy="${esc(x.code)}">复制</button>`}
                  </div>`;
                })
                .join('')
            : '<div class="empty" style="padding:24px">还没有生成过推荐码</div>'
        }
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>案件列表</h3><span class="muted">仅显示账号与状态，看不到金额</span></div>
      <div class="list">
        ${
          cs.items.length
            ? cs.items
                .map(
                  (x) => `<div class="card" style="box-shadow:none;margin-bottom:10px;background:var(--surface-2)">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <b style="font-size:15px">${esc(x.deceased_name)}</b>
                  <span class="badge">${esc(x.code)}</span>
                  <span class="tag ${x.status === 'active' ? 'confirmed' : 'void'}">${x.status === 'active' ? '在用' : x.status === 'closed' ? '已停用' : '待删除'}</span>
                  <span style="margin-left:auto" class="muted">${(x.created_at || '').slice(0, 10)}</span>
                </div>
                <div class="muted" style="margin:8px 0;font-family:ui-monospace,Menlo,monospace;font-size:12px">
                  ${(x.users || []).map((u) => `${u.username}`).join(' · ')}
                </div>
                <div class="btn-row">
                  <button class="btn btn-sm" data-toggle="${x.id}" data-st="${x.status}">${x.status === 'active' ? '停用账号' : '恢复使用'}</button>
                  <button class="btn btn-sm" data-reset="${x.id}">重置密码</button>
                </div>
              </div>`
                )
                .join('')
            : '<div class="empty" style="padding:24px">还没有案件</div>'
        }
      </div>
    </div>
    <div style="height:10px"></div>`;

  $('#iv-new').onclick = async () => {
    try {
      const r = await api('/api/admin/invites', { method: 'POST', body: { expires_days: Number($('#iv-days').value) } });
      await navigator.clipboard?.writeText(r.code).catch(() => {});
      toast('推荐码 ' + r.code + ' 已复制');
      renderAdmin();
    } catch (e) {
      toast(e.message);
    }
  };
  $$('[data-copy]').forEach((b) => (b.onclick = () => {
    navigator.clipboard?.writeText(b.dataset.copy).then(() => toast('已复制')).catch(() => toast(b.dataset.copy));
  }));
  const apw = $('#apw-save');
  if (apw)
    apw.onclick = async () => {
      const o = $('#apw-old').value;
      const n = $('#apw-new').value;
      if (!o || !n) return toast('请填写原密码与新密码');
      try {
        await api('/api/change-password', { method: 'POST', body: { old_password: o, new_password: n } });
        $('#apw-old').value = '';
        $('#apw-new').value = '';
        toast('密码已修改');
      } catch (e) {
        toast(e.message);
      }
    };
  $$('[data-reset]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet('重置该案件的密码？', '两个账号的密码都会恢复为账号本身（如 JZ-B7K3M-01），方便对方重新登录。', '重置'))) return;
    try {
      await api(`/api/admin/cases/${b.dataset.reset}/reset-passwords`, { method: 'POST' });
      toast('已重置为账号本身');
    } catch (e) {
      toast(e.message);
    }
  }));
  $$('[data-toggle]').forEach((b) => (b.onclick = async () => {
    const next = b.dataset.st === 'active' ? 'closed' : 'active';
    if (!(await confirmSheet(next === 'closed' ? '停用该案件？' : '恢复该案件？', next === 'closed' ? '停用后该案件两个账号都无法登录，数据保留。' : '恢复后账号可重新登录。', '确定'))) return;
    try {
      await api(`/api/admin/cases/${b.dataset.toggle}/status`, { method: 'POST', body: { status: next } });
      renderAdmin();
    } catch (e) {
      toast(e.message);
    }
  }));
}

/* ---------- 香烟台账 ---------- */
async function renderCigs(silent) {
  if (!silent) await viewShell('香烟台账');
  const content = $('#content');
  if (!content) return;
  let d;
  try {
    d = await api('/api/cigs');
  } catch (e) {
    return toast(e.message);
  }
  const items = d.items || [];
  const logs = d.logs || [];
  const totalLeft = items.reduce((s, x) => s + (x.left || 0), 0);
  const totalWait = items.reduce((s, x) => s + (x.waiting || 0), 0);
  const cigAppr = !!d.cig_approval;

  content.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>库存概览</h3>${isWriter() ? '<button class="btn btn-sm" data-addcig>＋ 入库</button>' : ''}</div>
      <div class="muted">合计还剩 <b style="color:var(--ink);font-size:16px">${totalLeft}</b> 包${
        totalWait ? `<span style="color:#b8791f"> · 另有 ${totalWait} 包待家属确认</span>` : ''
      }</div>
      <div class="list" style="margin-top:8px">
        ${
          items.length
            ? items
                .map(
                  (x) => `<div class="row" style="padding-left:0;padding-right:0">
              <div class="grow"><div class="t">${esc(x.name)}${x.edit_pending ? ' <span class="tag" style="background:#fbf1e0;color:#b8791f">修改待确认</span>' : ''}</div>
                <div class="s">入库 ${x.qty} ${esc(x.unit || '包')} · 已领 ${x.used} ${esc(x.unit || '包')}${x.waiting ? ` · <span style="color:#b8791f">待确认 ${x.waiting}</span>` : ''}${x.buyer ? ' · 入库人：' + esc(x.buyer) : ''}${x.entry_date ? ' · ' + esc(x.entry_date) : ''}${x.edit_pending ? '<br><span style="color:#b8791f">本次修改已提交家属确认，确认前暂未生效</span>' : ''}</div>
                <div class="bar" style="margin-top:6px"><i style="width:${x.qty ? Math.min(100, (x.used / x.qty) * 100) : 0}%"></i></div>
              </div>
              <div style="text-align:right">
                <div class="amt" style="font-size:17px">${x.left} <span class="muted" style="font-size:12px">${esc(x.unit || '包')}</span></div>
                ${isWriter() ? `<div style="margin-top:6px;display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">
                  <button class="btn btn-sm" data-edit="${x.id}">编辑</button>
                  <button class="btn btn-sm" data-out="${x.id}">领用</button>
                </div>` : ''}
              </div>
            </div>`
                )
                .join('')
            : '<div class="empty" style="padding:26px">还没有入库记录<br><span class="muted">先把买回来的烟登记进来，比如 1000 包芙蓉王</span></div>'
        }
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>领用记录</h3><span class="muted">${logs.length} 条</span></div>
      <div class="list">
        ${
          logs.length
            ? logs
                .map(
                  (x) => `<div class="row"><div class="grow"><div class="t">${esc(x.person || '未记姓名')} 领走 ${x.qty} ${esc(x.cig_unit || '包')} ${esc(x.cig_name)}${
                    x.status === 'pending'
                      ? ' <span class="tag" style="background:#fbf1e0;color:#b8791f">待确认</span>'
                      : x.status === 'rejected'
                      ? ' <span class="tag tag-void">已驳回</span>'
                      : ''
                  }</div>
              <div class="s">${esc(x.entry_date)}${x.purpose ? ' · ' + esc(x.purpose) : ''}</div></div></div>`
                )
                .join('')
            : '<div class="empty" style="padding:26px">还没有领用记录</div>'
        }
      </div>
    </div>
    <div style="height:10px"></div>`;

  const addcig = $('[data-addcig]');
  if (addcig)
    addcig.onclick = () => {
      sheet({
        title: '香烟入库',
        body: `
          <div class="field"><label>品牌</label><input class="input" id="cg-name" placeholder="如 芙蓉王 / 中华"></div>
          <div class="grid2">
            <div class="field"><label>数量</label><input class="input" id="cg-qty" type="number" inputmode="decimal" placeholder="如 1000"></div>
            <div class="field"><label>单位</label><input class="input" id="cg-unit" value="包"></div>
          </div>
          <div class="field"><label>入库日期</label><input class="input" id="cg-date" type="date" value="${todayStr()}"></div>
          <div class="grid2">
            <div class="field"><label>入库人</label><input class="input" id="cg-buyer" placeholder="选填"></div>
            <div class="field"><label>备注</label><input class="input" id="cg-note" placeholder="选填"></div>
          </div>`,
        foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>保存</button>`,
        onMount: (el) => {
          el.querySelector('[data-c]').onclick = closeModal;
          el.querySelector('[data-s]').onclick = async () => {
            try {
              await api('/api/cigs', {
                method: 'POST',
                body: {
                  name: el.querySelector('#cg-name').value.trim(),
                  qty: Number(el.querySelector('#cg-qty').value) || 0,
                  unit: el.querySelector('#cg-unit').value.trim() || '包',
                  entry_date: el.querySelector('#cg-date').value,
                  buyer: el.querySelector('#cg-buyer').value.trim(),
                  note: el.querySelector('#cg-note').value.trim(),
                },
              });
              closeModal();
              toast('已入库');
              renderCigs();
            } catch (e) {
              toast(e.message);
            }
          };
        },
      });
    };

  $$('[data-edit]').forEach((b) => {
    b.onclick = () => {
      const it = items.find((x) => x.id === b.dataset.edit);
      if (!it) return;
      if (it.edit_pending) return toast('这条香烟的修改正在等待家属确认');
      const used = it.used || 0, wait = it.waiting || 0;
      sheet({
        title: '编辑入库 · ' + it.name,
        body: `
          <div class="field"><label>品牌</label><input class="input" id="cg-name" value="${esc(it.name)}"></div>
          <div class="grid2">
            <div class="field"><label>数量</label><input class="input" id="cg-qty" type="number" inputmode="decimal" value="${it.qty}"></div>
            <div class="field"><label>单位</label><input class="input" id="cg-unit" value="${esc(it.unit || '包')}"></div>
          </div>
          <div class="field"><label>入库日期</label><input class="input" id="cg-date" type="date" value="${it.entry_date || todayStr()}"></div>
          <div class="grid2">
            <div class="field"><label>入库人</label><input class="input" id="cg-buyer" value="${esc(it.buyer || '')}"></div>
            <div class="field"><label>备注</label><input class="input" id="cg-note" value="${esc(it.note || '')}"></div>
          </div>
          <div class="inline-hint" id="cg-warn" style="display:none;color:#a02121;font-weight:600"></div>
          <div class="inline-hint">已领 ${used}${wait ? ` · 待确认 ${wait}` : ''} ${esc(it.unit || '包')}</div>`,
        foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>保存</button>`,
        onMount: (el) => {
          el.querySelector('[data-c]').onclick = closeModal;
          const qi = el.querySelector('#cg-qty');
          const warn = el.querySelector('#cg-warn');
          const check = () => {
            const v = Number(qi.value) || 0;
            if (v <= 0) { warn.style.display = 'block'; warn.textContent = '请填写数量'; return false; }
            if (v < used + wait) {
              warn.style.display = 'block';
              warn.textContent = '调小后库存不足：已领 ' + used + '、待确认 ' + wait + '，余量按 0 计，领用记录不会删除。';
            } else { warn.style.display = 'none'; }
            return true;
          };
          qi.oninput = check;
          qi.onchange = check;
          check();
          el.querySelector('[data-s]').onclick = async () => {
            if (!check()) return;
            try {
              const r = await api(`/api/cigs/${b.dataset.edit}`, {
                method: 'PUT',
                body: {
                  name: el.querySelector('#cg-name').value.trim(),
                  qty: Number(qi.value) || 0,
                  unit: el.querySelector('#cg-unit').value.trim() || '包',
                  entry_date: el.querySelector('#cg-date').value,
                  buyer: el.querySelector('#cg-buyer').value.trim(),
                  note: el.querySelector('#cg-note').value.trim(),
                },
              });
              closeModal();
              toast(r && r.pending ? '已提交，等待家属确认' : '已修改');
              renderCigs();
            } catch (e) {
              toast(e.message);
            }
          };
        },
      });
    };
  });

  $$('[data-out]').forEach((b) => {
    b.onclick = () => {
      const it = items.find((x) => x.id === b.dataset.out);
      const unit = (it && it.unit) || '包';
      const left = it ? it.left : 0;
      const wait = it ? it.waiting || 0 : 0;
      const avail = Math.max(0, left - wait);   // 可领 = 剩余 - 待家属确认
      sheet({
        title: '领用 · ' + (it ? it.name : ''),
        body: `
          <div class="field"><label>领用人</label><input class="input" id="co-person" placeholder="如 甲"></div>
          <div class="grid2">
            <div class="field"><label>数量（${esc(unit)}）</label><input class="input" id="co-qty" type="number" inputmode="decimal" placeholder="如 10"></div>
            <div class="field"><label>日期</label><input class="input" id="co-date" type="date" value="${todayStr()}"></div>
          </div>
          <div class="field"><label>用途</label><input class="input" id="co-purpose" placeholder="如 给客人抽 / 打牌的人 / 炒菜师傅"></div>
          <div class="inline-hint" id="co-warn" style="display:none;color:#a02121;font-weight:600"></div>
          <div class="inline-hint">当前还剩 <b>${left}</b> ${esc(unit)}${
            wait ? `，其中 ${wait} ${esc(unit)} 待家属确认` : ''
          } · 可领 <b style="color:#2f6b46">${avail}</b> ${esc(unit)}${
            cigAppr ? '<br><b style="color:#b8791f">已开启「香烟领取审批」：保存后要家属在手机上同意，同意后才从余量里扣。</b>' : ''
          }</div>`,
        foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s ${avail <= 0 ? 'disabled' : ''}>保存</button>`,
        onMount: (el) => {
          el.querySelector('[data-c]').onclick = closeModal;
          const qi = el.querySelector('#co-qty');
          const warn = el.querySelector('#co-warn');
          const sbtn = el.querySelector('[data-s]');
          const check = () => {
            const v = Number(qi.value) || 0;
            if (avail <= 0) {
              warn.style.display = 'block';
              warn.textContent = `这种烟${wait ? '还有待确认的领用，' : ''}已经没有可领的了，请先入库`;
              sbtn.disabled = true;
              return false;
            }
            if (v > avail) {
              warn.style.display = 'block';
              warn.textContent = `数量不够：最多只能领 ${avail} ${unit}，你填了 ${v} ${unit}`;
              sbtn.disabled = true;
              return false;
            }
            warn.style.display = 'none';
            sbtn.disabled = false;
            return true;
          };
          qi.oninput = check;
          qi.onchange = check;
          check();
          el.querySelector('[data-s]').onclick = async () => {
            if (!check()) return;
            try {
              const r = await api(`/api/cigs/${b.dataset.out}/logs`, {
                method: 'POST',
                body: {
                  person: el.querySelector('#co-person').value.trim(),
                  qty: Number(el.querySelector('#co-qty').value) || 0,
                  entry_date: el.querySelector('#co-date').value,
                  purpose: el.querySelector('#co-purpose').value.trim(),
                },
              });
              closeModal();
              toast(r && r.pending ? '已提交，等家属确认后扣余量' : '已登记领用');
              renderCigs();
            } catch (e) {
              toast(e.message);
            }
          };
        },
      });
    };
  });
}

/* ================= 分摊结算 ================= */
function openPartnerForm(p) {
  sheet({
    title: p ? '修改出资人' : '添加出资人',
    body: `
      <div class="field"><label>姓名 / 称呼</label><input class="input" id="pt-name" placeholder="如 老大 / 老二 / 张三" value="${p ? esc(p.name) : ''}"></div>
      <div class="field"><label>备注（选填）</label><input class="input" id="pt-note" placeholder="如 长子 / 次子" value="${p ? esc(p.note || '') : ''}"></div>`,
    foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>保存</button>`,
    onMount: (el) => {
      el.querySelector('[data-c]').onclick = closeModal;
      el.querySelector('[data-s]').onclick = async () => {
        const name = el.querySelector('#pt-name').value.trim();
        const note = el.querySelector('#pt-note').value.trim();
        if (!name) return toast('请填写姓名');
        try {
          let r;
          if (p) r = await api(`/api/partners/${p.id}`, { method: 'PUT', body: { name, note } });
          else r = await api('/api/partners', { method: 'POST', body: { name, note } });
          closeModal();
          toast(r && r.pending ? '已提交，等家属确认后生效' : '已保存');
          renderSplit();
        } catch (e) {
          toast(e.message);
        }
      };
    },
  });
}

function openContribForm(partner, entry) {
  sheet({
    title: entry ? '修改出资' : '记一笔出资',
    body: `
      <div class="field"><label>金额（元）</label><input class="input" id="ct-amount" type="number" inputmode="decimal" step="0.01" placeholder="如 500" value="${entry ? entry.amount_cents / 100 : ''}"></div>
      <div class="field"><label>日期</label><input class="input" id="ct-date" type="date" value="${entry ? entry.entry_date : todayStr()}"></div>
      <div class="field"><label>备注（选填）</label><input class="input" id="ct-note" placeholder="如 酒席钱 / 香烟 / 抬工" value="${entry ? esc(entry.note || '') : ''}"></div>`,
    foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>保存</button>`,
    onMount: (el) => {
      el.querySelector('[data-c]').onclick = closeModal;
      el.querySelector('[data-s]').onclick = async () => {
        const amount_cents = Math.round((parseFloat(el.querySelector('#ct-amount').value) || 0) * 100);
        if (amount_cents <= 0) return toast('请填写出资金额');
        const entry_date = el.querySelector('#ct-date').value || todayStr();
        const note = el.querySelector('#ct-note').value.trim();
        try {
          let r;
          if (entry) r = await api(`/api/partners/${partner.id}/contributions/${entry.id}`, { method: 'PUT', body: { amount_cents, entry_date, note } });
          else r = await api(`/api/partners/${partner.id}/contributions`, { method: 'POST', body: { amount_cents, entry_date, note } });
          closeModal();
          toast(r && r.pending ? '已提交，等家属确认后生效' : '已保存');
          renderSplit();
        } catch (e) {
          toast(e.message);
        }
      };
    },
  });
}

async function renderSplit(silent) {
  if (!silent) await viewShell('分摊结算');
  const content = $('#content');
  if (!content) return;
  let d;
  try {
    d = await api('/api/partners');
  } catch (e) {
    return toast(e.message);
  }
  const st = d.settlement || {};
  const items = st.items || [];
  const isLoss = st.status === 'loss';
  const net = st.net_cents || 0;
  const n = st.partner_count || 0;
  const perExp = st.per_expense_cents || 0;

  content.innerHTML = `
    <div class="stats">
      <div class="stat income"><div class="k">礼金合计</div><div class="v">${money(st.income_cents)}</div><div class="d">全部进公账</div></div>
      <div class="stat expense"><div class="k">支出合计</div><div class="v">${money(st.expense_cents)}</div><div class="d">含回礼红包 ${money(st.rp_money || 0)}</div></div>
      <div class="stat ${isLoss ? '' : 'balance'}"><div class="k">${isLoss ? '亏损缺口' : '收支结余'}</div><div class="v">${money(Math.abs(net))}</div><div class="d">${isLoss ? `不足部分由 ${n} 人平摊` : `结余由 ${n} 人平分`}</div></div>
      <div class="stat"><div class="k">分摊人数</div><div class="v">${n}</div><div class="d">人均应摊 ${money(perExp)}</div></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>出资人</h3>${isWriter() ? '<button class="btn btn-sm" data-add>＋ 添加出资人</button>' : ''}</div>
      ${items.length
        ? `<div class="list">
        ${items.map((x) => `
          <div class="row" style="padding-left:0;padding-right:0;flex-wrap:wrap;gap:8px">
            <div class="grow">
              <div class="t">${esc(x.name)}${x.note ? ` <span class="muted">· ${esc(x.note)}</span>` : ''}</div>
              <div class="s">已出资 ${money(x.pay_cents)} · ${x.contribution_count || 0} 笔</div>
              ${(x.contributions || []).map((c) => `
                <div class="s" style="margin-top:4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <span>${c.entry_date}</span><span>${money(c.amount_cents)}</span>${c.note ? `<span class="muted">${esc(c.note)}</span>` : ''}
                  ${isWriter() ? `<span style="margin-left:auto;display:flex;gap:6px">
                    <button class="btn btn-sm" data-cedit="${c.id}">改</button>
                    <button class="btn btn-sm" data-cdel="${c.id}">删</button>
                  </span>` : ''}
                </div>`).join('')}
              ${!x.contribution_count ? `<div class="s muted" style="margin-top:4px">还没有记出资</div>` : ''}
            </div>
            <div style="text-align:right;min-width:120px">
              <div class="amt" style="color:${x.kind === 'pay' ? '#a02121' : 'var(--ink)'}">${x.kind === 'pay' ? '需补 ' + money(x.need_pay) : '应领 ' + money(x.final_cents)}</div>
              <div class="s" style="margin-top:2px">${isLoss ? '应摊缺口 ' + money(x.gap_cents) : '应分结余 ' + money(x.share_cents)}</div>
            </div>
            ${isWriter() ? `<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
              <button class="btn btn-sm" data-cadd="${x.id}">＋ 记一笔出资</button>
              <div style="display:flex;gap:6px">
                <button class="btn btn-sm" data-edit="${x.id}">编辑</button>
                <button class="btn btn-sm" data-del="${x.id}">删除</button>
              </div>
            </div>` : ''}
          </div>`).join('')}
      </div>`
        : `<div class="empty" style="padding:26px">还没有出资人<br><span class="muted">把共同出钱操办的兄弟/子女登记进来，再在每人名下记出资</span></div>`}
    </div>

    <div class="card">
      <div class="card-head"><h3>结算说明</h3></div>
      <div class="muted" style="line-height:1.8">
        ${isLoss
          ? `礼金不够办丧事，缺口 ${money(Math.abs(net))} 由 ${n} 人平摊；每人先收回自己的出资，再扣掉应摊缺口。`
          : `结余 ${money(net)} 由 ${n} 人平分；每人先收回自己的出资，再分得一份结余。`}
        <br>支出默认按人头平分；每人名下的出资可记多笔，记多了退、记少了补。
      </div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn" data-psplit>打印分摊结算单</button>
      </div>
    </div>
    <div style="height:10px"></div>`;

  const addBtn = $('[data-add]');
  if (addBtn) addBtn.onclick = () => openPartnerForm(null);
  $$('[data-edit]').forEach((b) => (b.onclick = () => openPartnerForm(items.find((x) => x.id === b.dataset.edit))));
  $$('[data-del]').forEach((b) => (b.onclick = async () => {
    const it = items.find((x) => x.id === b.dataset.del);
    const okd = await confirmSheet('删除出资人', `确定把 <b>${esc(it.name)}</b> 从名单里删掉吗？名下的出资记录也会一并删除，需家属确认后生效。`, '删除', true);
    if (!okd) return;
    try {
      const r = await api(`/api/partners/${it.id}`, { method: 'DELETE' });
      toast(r && r.pending ? '已提交，等家属确认后删除' : '已删除');
      renderSplit();
    } catch (e) {
      toast(e.message);
    }
  }));
  $$('[data-cadd]').forEach((b) => (b.onclick = () => openContribForm(items.find((x) => x.id === b.dataset.cadd), null)));
  $$('[data-cedit]').forEach((b) => {
    const it = items.find((x) => (x.contributions || []).some((c) => c.id === b.dataset.cedit));
    const entry = (it?.contributions || []).find((c) => c.id === b.dataset.cedit);
    b.onclick = () => openContribForm(it, entry);
  });
  $$('[data-cdel]').forEach((b) => {
    const it = items.find((x) => x.contributions.some((c) => c.id === b.dataset.cdel));
    const entry = (it.contributions || []).find((c) => c.id === b.dataset.cdel);
    b.onclick = async () => {
      const okd = await confirmSheet('删除出资记录', `确定删除这笔 ${entry.entry_date} ${money(entry.amount_cents)} 的出资吗？需家属确认后生效。`, '删除', true);
      if (!okd) return;
      try {
        const r = await api(`/api/partners/${it.id}/contributions/${entry.id}`, { method: 'DELETE' });
        toast(r && r.pending ? '已提交，等家属确认后删除' : '已删除');
        renderSplit();
      } catch (e) {
        toast(e.message);
      }
    };
  });
  const pb = $('[data-psplit]');
  if (pb) pb.onclick = () => printSplitSettlement();
}
