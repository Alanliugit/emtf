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
  const left = Math.max(0, d.packets_total - d.packets_sent);
  const pct = d.packets_total ? Math.min(100, (d.packets_sent / d.packets_total) * 100) : 0;
  const over = d.packets_total && d.packets_sent > d.packets_total;

  content.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>红包进度</h3><span class="badge ${over ? 'rejected' : ''}">${d.packets_total ? '共 ' + d.packets_total + ' 个' : '未设置'}</span></div>
      <div style="display:flex;align-items:flex-end;gap:10px">
        <div style="font-size:34px;font-weight:700;color:var(--accent);line-height:1;font-variant-numeric:tabular-nums">${d.packets_sent}</div>
        <div class="muted" style="padding-bottom:4px">/ ${d.packets_total || '—'} 个已发</div>
        <div style="margin-left:auto;text-align:right" class="muted">剩余 <b style="color:var(--ink);font-size:16px">${d.packets_total ? left : '—'}</b> 个</div>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="muted">只算随礼里勾选的「回礼红包」${d.packets_from_gifts} 个${
        over ? ' · <span style="color:#a02121">已超出预算</span>' : ''
      }</div>
      <div class="inline-hint">单个红包 ${d.rp_unit_cents ? money(d.rp_unit_cents) : '—'} · 预算总额 ${d.rp_total_cents ? money(d.rp_total_cents) : '—'}
        ${d.rp_unit_cents ? ` · 应发 ${Math.floor(d.rp_total_cents / d.rp_unit_cents)} 个` : ''}</div>
    </div>

    ${
      isWriter()
        ? `<div class="card">
            <div class="card-head"><h3>红包设置</h3><span class="muted">记账人填写</span></div>
            <div class="grid2">
              <div class="field"><label>红包总金额（元）</label><input class="input" id="rp-total" type="number" inputmode="decimal" value="${d.rp_total_cents ? yuanNum(d.rp_total_cents) : ''}" placeholder="如 10000"></div>
              <div class="field"><label>每个红包金额（元）</label><input class="input" id="rp-unit" type="number" inputmode="decimal" value="${d.rp_unit_cents ? yuanNum(d.rp_unit_cents) : ''}" placeholder="如 20"></div>
            </div>
            <div class="inline-hint" id="rp-calc">应发 — 个</div>
            <button class="btn btn-primary btn-block" id="rp-save" style="margin-top:12px">保存设置</button>
          </div>`
        : ''
    }

    <div class="card">
      <div class="card-head"><h3>单独发放红包</h3>${isWriter() ? '<button class="btn btn-sm" data-addrp>＋ 登记</button>' : ''}</div>
      <div style="display:flex;align-items:flex-end;gap:14px;margin-bottom:6px">
        <div>
          <div class="muted" style="font-size:12px">共发放</div>
          <div style="font-size:22px;font-weight:650;color:var(--accent)">${d.packets_extra_money || 0 ? money(d.packets_extra_money) : '¥0'}</div>
        </div>
        <div class="muted">${d.packets_extra || 0} 个 · 已计入支出合计</div>
      </div>
      <div class="list">
        ${
          d.items.length
            ? d.items
                .map((x) => {
                  const q = x.qty || x.count || 1;
                  const unit = q ? Math.round((x.amount_cents || 0) / q) : 0;
                  const moneyTxt = x.amount_cents ? `<span class="amt out">${money(x.amount_cents)}</span>` : '';
                  const detail = x.amount_cents ? `${money(unit)} × ${q} 个` : `${q} 个`;
                  return `<div class="row"><div class="grow"><div class="t">${esc(x.name || '未署名')} ${moneyTxt}</div>
                <div class="s">${esc(x.entry_date)} · ${detail}${x.purpose ? ' · ' + esc(x.purpose) : x.note ? ' · ' + esc(x.note) : ''}</div></div>
                ${isWriter() ? `<button class="btn btn-sm" data-delrp="${x.id}">删除</button>` : ''}</div>`;
                })
                .join('')
            : '<div class="empty" style="padding:26px">还没有单独发放记录<br><span class="muted">（给帮忙的邻居、司机、厨师等，跟随礼回礼是两套数据，分开统计）</span></div>'
        }
      </div>
      <div class="inline-hint">这一块与上面「回礼红包」进度<b>互不相干</b>：单独发放的金额<b>立即计入支出合计</b>，不计入红包进度。</div>
    </div>
    <div style="height:10px"></div>`;

  const calc = () => {
    const t = Number($('#rp-total')?.value) || 0;
    const u = Number($('#rp-unit')?.value) || 0;
    const el = $('#rp-calc');
    if (!el) return;
    if (!t || !u) return (el.textContent = '应发 — 个');
    const n = t / u;
    el.innerHTML = Number.isInteger(n) ? `应发 <b>${n}</b> 个（${money(t * 100)} ÷ ${money(u * 100)}）` : `<span style="color:#a02121">除不尽：${t} ÷ ${u} = ${n.toFixed(2)}，请调整金额</span>`;
  };
  const ti = $('#rp-total');
  const ui = $('#rp-unit');
  if (ti) {
    ti.oninput = calc;
    ui.oninput = calc;
    calc();
    $('#rp-save').onclick = async () => {
      try {
        await api('/api/rp/settings', { method: 'PUT', body: { rp_total_cents: Number(ti.value) || 0, rp_unit_cents: Number(ui.value) || 0 } });
        toast('已保存');
        renderRedPacket();
      } catch (e) {
        toast(e.message);
      }
    };
  }
  const addrp = $('[data-addrp]');
  if (addrp)
    addrp.onclick = () => {
      sheet({
        title: '登记单独发放',
        body: `
          <div class="field"><label>日期</label><input class="input" id="rd-date" type="date" value="${todayStr()}"></div>
          <div class="field"><label>姓名</label><input class="input" id="rd-name" placeholder="谁领的红包，如 王师傅"></div>
          <div class="grid2">
            <div class="field"><label>每个红包金额（元）</label><input class="input" id="rd-amount" type="number" inputmode="decimal" placeholder="如 200"></div>
            <div class="field"><label>数量</label><input class="input" id="rd-qty" type="number" inputmode="numeric" min="1" value="1"></div>
          </div>
          <div class="card" style="box-shadow:none;background:var(--surface-2);padding:10px 14px;margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="muted">这一笔合计（计入支出）</span>
              <b style="font-size:18px;color:var(--accent)" id="rd-sum">¥0</b>
            </div>
          </div>
          <div class="field"><label>用途</label><input class="input" id="rd-purpose" placeholder="如 炒菜师傅 / 司机 / 抬棺"></div>`,
        foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>保存</button>`,
        onMount: (el) => {
          el.querySelector('[data-c]').onclick = closeModal;
          const aEl = el.querySelector('#rd-amount');
          const qEl = el.querySelector('#rd-qty');
          const sumEl = el.querySelector('#rd-sum');
          const calcSum = () => {
            const a = Number(aEl.value) || 0;
            const q = Math.max(1, Number(qEl.value) || 1);
            sumEl.textContent = money(Math.round(a * q * 100));
          };
          aEl.oninput = calcSum;
          qEl.oninput = calcSum;
          el.querySelector('[data-s]').onclick = async () => {
            try {
              await api('/api/rp/distributions', {
                method: 'POST',
                body: {
                  entry_date: el.querySelector('#rd-date').value,
                  name: el.querySelector('#rd-name').value.trim(),
                  unit_cents: Math.round((Number(aEl.value) || 0) * 100),
                  qty: Math.max(1, Number(qEl.value) || 1),
                  purpose: el.querySelector('#rd-purpose').value.trim(),
                },
              });
              closeModal();
              toast('已登记');
              renderRedPacket();
            } catch (e) {
              toast(e.message);
            }
          };
        },
      });
    };
  $$('[data-delrp]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmSheet('删除该条发放记录？', '仅删除这一条登记。', '删除', true))) return;
    try {
      await api(`/api/rp/distributions/${b.dataset.delrp}`, { method: 'DELETE' });
      toast('已删除');
      renderRedPacket();
    } catch (e) {
      toast(e.message);
    }
  }));
}

/* ---------- 每日核算 ---------- */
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
                  <span>回礼 ${x.packets + x.extra_packets} 个</span>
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
            return `<div class="card" style="box-shadow:none;margin-bottom:10px">
              <div style="font-weight:600">${x.type === 'expense' ? '大额支出审批' : '解锁已确认日期'}</div>
              <div class="muted" style="margin:4px 0 10px">${
                x.type === 'expense'
                  ? `${esc(p.item_name || '支出')} · ${money(p.total_cents || 0)}`
                  : `${esc(p.day || '')} · ${esc(p.reason || '未填原因')}`
              }</div>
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

    <div class="card" style="border-color:#f0d3d0">
      <div class="card-head"><h3 style="color:#a02121">危险区</h3></div>
      <div class="muted" style="line-height:1.7">
        白事办完后，可一键删除本案件的全部数据：账目、发票照片、账号、操作记录全部清除，删除后无法恢复。
        ${c.status === 'delete_pending' ? '<br><b style="color:#a02121">记账人已发起删除，等待家属确认。</b>' : ''}
      </div>
      <div class="btn-row" style="margin-top:12px">
        ${
          isWriter()
            ? `<button class="btn btn-danger" data-del ${c.status === 'delete_pending' ? 'disabled' : ''}>${c.status === 'delete_pending' ? '已发起，等待家属确认' : '发起删除全部数据'}</button>`
            : `<button class="btn btn-danger" data-del ${c.status === 'delete_pending' ? '' : 'disabled'}>${c.status === 'delete_pending' ? '确认删除（家属）' : '需记账人先发起删除'}</button>`
        }
      </div>
    </div>
    <div style="height:10px"></div>`;

  $('[data-xls]').onclick = () => exportExcel().catch((e) => toast(e.message));
  $('[data-pall]').onclick = () => printSummary();
  $('[data-pgift]').onclick = () => printGiftList();
  const ts = $('#thr-save');
  if (ts)
    ts.onclick = async () => {
      try {
        await api('/api/case/meta', { method: 'PUT', body: { threshold_cents: Number($('#thr').value) || 0 } });
        S.caseInfo.threshold_cents = Math.round((Number($('#thr').value) || 0) * 100);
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
  $('[data-del]').onclick = () => openDeleteFlow();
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

  content.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>库存概览</h3>${isWriter() ? '<button class="btn btn-sm" data-addcig>＋ 入库</button>' : ''}</div>
      <div class="muted">合计还剩 <b style="color:var(--ink);font-size:16px">${totalLeft}</b> 包</div>
      <div class="list" style="margin-top:8px">
        ${
          items.length
            ? items
                .map(
                  (x) => `<div class="row" style="padding-left:0;padding-right:0">
              <div class="grow"><div class="t">${esc(x.name)}</div>
                <div class="s">入库 ${x.qty} ${esc(x.unit || '包')} · 已领 ${x.used} ${esc(x.unit || '包')}${x.entry_date ? ' · ' + esc(x.entry_date) : ''}</div>
                <div class="bar" style="margin-top:6px"><i style="width:${x.qty ? Math.min(100, (x.used / x.qty) * 100) : 0}%"></i></div>
              </div>
              <div style="text-align:right">
                <div class="amt" style="font-size:17px">${x.left} <span class="muted" style="font-size:12px">${esc(x.unit || '包')}</span></div>
                ${isWriter() ? `<button class="btn btn-sm" data-out="${x.id}" style="margin-top:6px">领用</button>` : ''}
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
                  (x) => `<div class="row"><div class="grow"><div class="t">${esc(x.person || '未记姓名')} 领走 ${x.qty} ${esc(x.cig_unit || '包')} ${esc(x.cig_name)}</div>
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
          <div class="grid2">
            <div class="field"><label>入库日期</label><input class="input" id="cg-date" type="date" value="${todayStr()}"></div>
            <div class="field"><label>金额（元，可留空）</label><input class="input" id="cg-amount" type="number" inputmode="decimal" placeholder="填了就自动记一笔支出"></div>
          </div>
          <div class="field"><label>采购人</label><input class="input" id="cg-buyer" placeholder="选填"></div>`,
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
                  amount_cents: Math.round((Number(el.querySelector('#cg-amount').value) || 0) * 100),
                  buyer: el.querySelector('#cg-buyer').value.trim(),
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

  $$('[data-out]').forEach((b) => {
    b.onclick = () => {
      const it = items.find((x) => x.id === b.dataset.out);
      sheet({
        title: '领用 · ' + (it ? it.name : ''),
        body: `
          <div class="field"><label>领用人</label><input class="input" id="co-person" placeholder="如 甲"></div>
          <div class="grid2">
            <div class="field"><label>数量（${esc((it && it.unit) || '包')}）</label><input class="input" id="co-qty" type="number" inputmode="decimal" placeholder="如 10"></div>
            <div class="field"><label>日期</label><input class="input" id="co-date" type="date" value="${todayStr()}"></div>
          </div>
          <div class="field"><label>用途</label><input class="input" id="co-purpose" placeholder="如 给客人抽 / 打牌的人 / 炒菜师傅"></div>
          <div class="inline-hint">当前还剩 ${it ? it.left : '—'} ${esc((it && it.unit) || '包')}</div>`,
        foot: `<button class="btn btn-block" data-c>取消</button><button class="btn btn-primary btn-block" data-s>保存</button>`,
        onMount: (el) => {
          el.querySelector('[data-c]').onclick = closeModal;
          el.querySelector('[data-s]').onclick = async () => {
            try {
              await api(`/api/cigs/${b.dataset.out}/logs`, {
                method: 'POST',
                body: {
                  person: el.querySelector('#co-person').value.trim(),
                  qty: Number(el.querySelector('#co-qty').value) || 0,
                  entry_date: el.querySelector('#co-date').value,
                  purpose: el.querySelector('#co-purpose').value.trim(),
                },
              });
              closeModal();
              toast('已登记领用');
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
