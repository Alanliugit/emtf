/* ================= Excel 导出 & 打印 ================= */

/* ---------- Excel ---------- */
async function exportExcel() {
  toast('正在生成 Excel…');
  const d = await api('/api/export');
  const wb = XLSX.utils.book_new();
  const name = d.case.deceased_name || '案件';

  /* 支出明细 */
  const eAoa = [['序号', '日期', '分类', '物品名称', '单位', '数量', '单价(元)', '总价(元)', '采购人', '支付方式', '发票', '备注', '状态']];
  let eSum = 0;
  d.expenses.forEach((x, i) => {
    if (x.status === 'normal') eSum += x.total_cents;
    eAoa.push([
      i + 1, x.entry_date, x.category || '其他', x.item_name, x.unit || '', x.qty || 0,
      yuanNum(x.unit_price_cents), yuanNum(x.total_cents), x.buyer || '', payLabel(x.pay_method),
      x.file_count ? '有 ' + x.file_count + ' 张' : '无', x.note || '', statusLabel(x.status),
    ]);
  });
  eAoa.push([]);
  eAoa.push(['', '合计（不含作废/未通过）', '', '', '', '', '', yuanNum(eSum), '', '', '', '', '']);
  const ws1 = XLSX.utils.aoa_to_sheet(eAoa);
  ws1['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 10 }, { wch: 20 }, { wch: 8 }, { wch: 8 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, ws1, '支出明细');

  /* 收入明细 */
  const gAoa = [['序号', '日期', '类型', '单位/团体', '姓名', '礼金(元)', '其中炮火花圈(元)', '实收(元)', '支付方式', '金额方式', '回礼红包(个)', '备注', '状态']];
  let gSum = 0;
  let gWreath = 0;
  let idx = 0;
  d.gifts.forEach((g) => {
    const ms = (g.members && g.members.length ? g.members : [{ name: '', amount_cents: g.total_cents }]);
    const isTotal = g.amount_mode === 'total';
    const wreath = g.wreath_cents || 0;
    if (g.status === 'normal') { gSum += g.total_cents; gWreath += wreath; }
    ms.forEach((m, k) => {
      idx += 1;
      const amt = isTotal ? (k === 0 ? yuanNum(g.total_cents) : '') : yuanNum(m.amount_cents);
      gAoa.push([
        idx, g.entry_date, g.type === 'group' ? '单位/团体' : '个人',
        g.type === 'group' ? g.group_name : '', m.name, amt,
        k === 0 && wreath ? yuanNum(wreath) : '',
        k === 0 ? yuanNum(g.total_cents - wreath) : '',
        payLabel(g.pay_method), g.type === 'group' ? (isTotal ? '共金额' : '单金额') : '单人',
        k === 0 ? g.packet_count || 0 : '', k === 0 ? g.note || '' : '', statusLabel(g.status),
      ]);
    });
  });
  gAoa.push([]);
  gAoa.push(['', '合计（不含作废）', '', '', '', yuanNum(gSum), yuanNum(gWreath), yuanNum(gSum - gWreath), '', '', '', '', '']);
  const ws2 = XLSX.utils.aoa_to_sheet(gAoa);
  ws2['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 11 }, { wch: 18 }, { wch: 12 }, { wch: 11 }, { wch: 15 }, { wch: 10 }, { wch: 10 }, { wch: 9 }, { wch: 13 }, { wch: 20 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, ws2, '收入明细');

  /* 每日汇总 */
  const map = new Map();
  const hit = (day) => {
    if (!map.has(day)) map.set(day, { day, income: 0, wreath: 0, expense: 0, packets: 0, cashIn: 0, cashOut: 0 });
    return map.get(day);
  };
  d.expenses.filter((x) => x.status === 'normal').forEach((x) => {
    const o = hit(x.entry_date);
    o.expense += x.total_cents;
    if (x.pay_method === 'cash') o.cashOut += x.total_cents;
  });
  d.gifts.filter((x) => x.status === 'normal').forEach((x) => {
    const o = hit(x.entry_date);
    o.income += x.total_cents;
    o.wreath += x.wreath_cents || 0;
    o.packets += x.packet_count || 0;
    if (x.pay_method === 'cash') o.cashIn += x.total_cents - (x.wreath_cents || 0);
  });
  const setts = {};
  (d.days || []).forEach((s) => (setts[s.day] = s));
  (d.distributions || []).forEach((x) => {
    const o = hit(x.entry_date);
    o.packets += x.count || 0;
  });
  const rows = [...map.values()].sort((a, b) => (a.day > b.day ? 1 : -1));
  const dAoa = [['日期', '礼金(元)', '其中炮火花圈(元)', '支出(元)', '当日差额(元)', '回礼红包(个)', '结余(元)', '核算状态', '家属确认时间']];
  let cash = 0;
  rows.forEach((r) => {
    cash += r.cashIn - r.cashOut;
    const s = setts[r.day];
    dAoa.push([
      r.day, yuanNum(r.income), r.wreath ? yuanNum(r.wreath) : '', yuanNum(r.expense), yuanNum(r.income - r.expense),
      r.packets, yuanNum(cash), s ? dayStatus(s.status) : '未提交', s && s.confirmed_at ? s.confirmed_at.replace('T', ' ').slice(0, 16) : '',
    ]);
  });
  dAoa.push([]);
  dAoa.push(['总计', yuanNum(gSum), yuanNum(gWreath), yuanNum(eSum), yuanNum(gSum - eSum), '', yuanNum(cash), '', '']);
  const ws3 = XLSX.utils.aoa_to_sheet(dAoa);
  ws3['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 15 }, { wch: 12 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, ws3, '每日汇总');

  const fn = `白事账务_${name}_${todayStr()}.xlsx`;
  XLSX.writeFile(wb, fn);
  toast('已导出：' + fn);
}

/* ---------- 打印 ---------- */
function doPrint(html) {
  const root = document.createElement('div');
  root.className = 'print-root';
  root.innerHTML = html;
  document.body.appendChild(root);
  setTimeout(() => {
    window.print();
    setTimeout(() => root.remove(), 1200);
  }, 60);
}

function printHead(title, c) {
  const d = new Date();
  return `<div class="print-title">${esc(title)}</div>
    <div class="print-sub">${esc(c.deceased_name || '')} · 案件码 ${esc(c.code || '')} · 打印时间 ${d.toLocaleString('zh-CN', { hour12: false })}</div>`;
}

async function printDay(day) {
  try {
    const [e, g] = await Promise.all([
      api(`/api/expenses?from=${day}&to=${day}`),
      api(`/api/gifts?from=${day}&to=${day}`),
    ]);
    const es = (e.items || []).filter((x) => x.status !== 'void');
    const gs = (g.items || []).filter((x) => x.status !== 'void');
    const eSum = es.filter((x) => x.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
    const gSum = gs.filter((x) => x.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
    const gWreath = gs.filter((x) => x.status === 'normal').reduce((s, x) => s + (x.wreath_cents || 0), 0);
    const html = `
      ${printHead('当日收支明细', S.caseInfo)}
      <div style="font-size:13px;margin-bottom:10px">日期：${esc(day)}</div>
      <div style="font-weight:600;margin:12px 0 6px">一、支出</div>
      <table class="print-table">
        <tr><th style="width:40px">序</th><th>物品名称</th><th>单位</th><th class="num">数量</th><th class="num">单价</th><th class="num">总价</th><th>采购人</th><th>备注</th></tr>
        ${es.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.item_name)}</td><td>${esc(x.unit || '')}</td><td class="num">${x.qty}</td><td class="num">${money(x.unit_price_cents, false)}</td><td class="num">${money(x.total_cents, false)}</td><td>${esc(x.buyer || '')}</td><td>${esc(x.note || '')}</td></tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#888">无</td></tr>'}
        <tr><th colspan="5">支出合计</th><th class="num">${money(eSum, false)}</th><th colspan="2"></th></tr>
      </table>
      <div style="font-weight:600;margin:16px 0 6px">二、收入（随礼）</div>
      <table class="print-table">
        <tr><th style="width:40px">序</th><th>姓名 / 单位</th><th>类型</th><th class="num">礼金</th><th class="num">炮火花圈</th><th class="num">实收</th><th class="num">回礼</th><th>备注</th></tr>
        ${gs.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.type === 'group' ? x.group_name + '（' + (x.members || []).map((m) => m.name).join('、') + '）' : (x.members || []).map((m) => m.name).join('、'))}</td><td>${x.type === 'group' ? '单位' : '个人'}</td><td class="num">${money(x.total_cents, false)}</td><td class="num">${x.wreath_cents ? money(x.wreath_cents, false) : ''}</td><td class="num">${money(x.total_cents - (x.wreath_cents || 0), false)}</td><td class="num">${x.packet_count || 0}</td><td>${esc(x.note || '')}</td></tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#888">无</td></tr>'}
        <tr><th colspan="3">礼金合计</th><th class="num">${money(gSum, false)}</th><th class="num">${money(gWreath, false)}</th><th class="num">${money(gSum - gWreath, false)}</th><th colspan="2"></th></tr>
      </table>
      <div style="display:flex;gap:60px;margin-top:40px;font-size:13px">
        <div>记账人签字：________________</div><div>家属签字：________________</div><div>日期：________________</div>
      </div>`;
    doPrint(html);
  } catch (e) {
    toast(e.message);
  }
}

async function printSummary() {
  try {
    const d = await api('/api/export');
    const st = d.stats;
    const map = new Map();
    d.expenses.filter((x) => x.status === 'normal').forEach((x) => {
      if (!map.has(x.entry_date)) map.set(x.entry_date, { day: x.entry_date, income: 0, expense: 0 });
      map.get(x.entry_date).expense += x.total_cents;
    });
    d.gifts.filter((x) => x.status === 'normal').forEach((x) => {
      if (!map.has(x.entry_date)) map.set(x.entry_date, { day: x.entry_date, income: 0, expense: 0 });
      map.get(x.entry_date).income += x.total_cents;
    });
    const rows = [...map.values()].sort((a, b) => (a.day > b.day ? 1 : -1));
    const html = `
      ${printHead('白事收支总结算单', d.case)}
      <table class="print-table" style="margin-bottom:14px">
        <tr><th style="width:110px">支出合计</th><td class="num">${money(st.expense_cents)}</td><th style="width:110px">礼金合计</th><td class="num">${money(st.income_cents)}</td></tr>
        <tr><th>收支结余</th><td class="num"><b>${money(st.income_cents - st.expense_cents)}</b></td><th>微信礼金</th><td class="num">${money(st.income_online)}</td></tr>
        <tr><th>其中炮火花圈</th><td class="num">${money(st.income_wreath || 0)}</td><th>现金实收礼金</th><td class="num">${money(st.income_cash)}</td></tr>
        <tr><th>回礼红包</th><td class="num">已发 ${st.packets_sent} / 应发 ${st.packets_total || '—'} 个</td><th>笔数</th><td class="num">支出 ${st.expense_count} 笔 · 收入 ${st.income_count} 笔</td></tr>
      </table>
      <div style="font-weight:600;margin:14px 0 6px">每日收支</div>
      <table class="print-table">
        <tr><th>日期</th><th class="num">收入</th><th class="num">支出</th><th class="num">当日差额</th></tr>
        ${rows.map((r) => `<tr><td>${esc(r.day)}</td><td class="num">${money(r.income, false)}</td><td class="num">${money(r.expense, false)}</td><td class="num">${money(r.income - r.expense, false)}</td></tr>`).join('')}
        <tr><th>合计</th><th class="num">${money(st.income_cents, false)}</th><th class="num">${money(st.expense_cents, false)}</th><th class="num">${money(st.income_cents - st.expense_cents, false)}</th></tr>
      </table>
      <div style="display:flex;gap:50px;margin-top:46px;font-size:13px">
        <div>记账人签字：________________</div><div>家属签字：________________</div><div>日期：________________</div>
      </div>`;
    doPrint(html);
  } catch (e) {
    toast(e.message);
  }
}

async function printGiftList() {
  try {
    const d = await api('/api/export');
    const rows = [];
    d.gifts.filter((x) => x.status === 'normal').forEach((g) => {
      if (g.type === 'group' && g.amount_mode === 'total') {
        const who = (g.members || []).map((m) => m.name).filter(Boolean);
        rows.push({ day: g.entry_date, name: `${g.group_name}${who.length ? '（' + who.join('、') + '）' : ''}`, amount: g.total_cents });
        return;
      }
      (g.members.length ? g.members : [{ name: '', amount_cents: g.total_cents }]).forEach((m) => {
        rows.push({ day: g.entry_date, name: g.type === 'group' ? `${g.group_name} · ${m.name}` : m.name, amount: m.amount_cents });
      });
    });
    const total = rows.reduce((s, x) => s + x.amount, 0);
    const byDay = new Map();
    rows.forEach((r) => {
      if (!byDay.has(r.day)) byDay.set(r.day, []);
      byDay.get(r.day).push(r);
    });
    const body = [...byDay.entries()]
      .sort((a, b) => (a[0] > b[0] ? 1 : -1))
      .map(
        ([day, list]) => `
        <div style="font-weight:600;margin:12px 0 6px">${esc(day)}</div>
        <table class="print-table">
          <tr><th style="width:44px">序</th><th>姓名 / 单位</th><th class="num" style="width:120px">礼金</th></tr>
          ${list.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td class="num">${money(r.amount, false)}</td></tr>`).join('')}
          <tr><th colspan="2">小计</th><th class="num">${money(list.reduce((s, x) => s + x.amount, 0), false)}</th></tr>
        </table>`
      )
      .join('');
    doPrint(`
      ${printHead('礼单', d.case)}
      ${body}
      <div style="margin-top:16px;font-size:15px;font-weight:700">合计：${money(total)}（共 ${rows.length} 人）</div>`);
  } catch (e) {
    toast(e.message);
  }
}
