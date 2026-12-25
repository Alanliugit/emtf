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
  // 回礼红包（随礼里勾选的）按 个数 × 单个金额 计入支出，单独列一行汇总
  const rpUnit = d.case?.rp_unit_cents || d.stats?.rp_unit_cents || 0;
  const rpPackets = d.stats?.packets_sent || 0;
  const rpMoney = rpPackets * rpUnit;
  if (rpMoney > 0) {
    eAoa.push(['', '（各日合计）', '回礼红包', `随礼勾选回礼红包 ${rpPackets} 个 × ${yuanNum(rpUnit)}`, '个', rpPackets, yuanNum(rpUnit), yuanNum(rpMoney), '', '现金', '无', '随礼时勾选，按单个金额计入支出', '正常']);
  }
  eAoa.push([]);
  eAoa.push(['', '合计（采购 + 回礼红包，不含作废/未通过）', '', '', '', '', '', yuanNum(eSum + rpMoney), '', '', '', '', '']);
  const ws1 = XLSX.utils.aoa_to_sheet(eAoa);
  ws1['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 10 }, { wch: 20 }, { wch: 8 }, { wch: 8 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, ws1, '支出明细');

  /* 收入明细 */
  const gAoa = [['序号', '日期', '类型', '单位/团体', '姓名', '礼金(元)', '礼炮花圈(元,另计)', '花圈(个)', '支付方式', '金额方式', '回礼红包(个)', '备注', '状态']];
  let gSum = 0;
  let gWreath = 0;
  let gWreathN = 0;
  let idx = 0;
  d.gifts.forEach((g) => {
    const ms = (g.members && g.members.length ? g.members : [{ name: '', amount_cents: g.total_cents }]);
    const isTotal = g.amount_mode === 'total';
    const wreath = g.wreath_cents || 0;
    if (g.status === 'normal') { gSum += g.total_cents; gWreath += wreath; if (g.wreath_flag) gWreathN += (g.wreath_count || 1); }
    // 共金额：整包只占一行，名字用括号括在同一格
    if (isTotal && g.type === 'group') {
      idx += 1;
      const who = ms.map((m) => m.name).filter(Boolean);
      gAoa.push([
        idx, g.entry_date, '单位/团体', g.group_name, `（${who.join('、')}）`, yuanNum(g.total_cents),
        wreath ? yuanNum(wreath) : '',
        g.wreath_flag ? (g.wreath_count || 1) : '',
        payLabel(g.pay_method), '共金额',
        g.packet_count || 0, g.note || '', statusLabel(g.status),
      ]);
      return;
    }
    ms.forEach((m, k) => {
      idx += 1;
      gAoa.push([
        idx, g.entry_date, g.type === 'group' ? '单位/团体' : '个人',
        g.type === 'group' ? g.group_name : '', m.name, yuanNum(m.amount_cents),
        k === 0 && wreath ? yuanNum(wreath) : '',
        k === 0 && g.wreath_flag ? (g.wreath_count || 1) : '',
        payLabel(g.pay_method), g.type === 'group' ? '单金额' : '单人',
        k === 0 ? g.packet_count || 0 : '', k === 0 ? g.note || '' : '', statusLabel(g.status),
      ]);
    });
  });
  gAoa.push([]);
  gAoa.push(['', '合计（不含作废，礼炮花圈不计入礼金）', '', '', '', yuanNum(gSum), yuanNum(gWreath), gWreathN ? gWreathN + ' 个' : '', '', '', '', '', '']);
  const ws2 = XLSX.utils.aoa_to_sheet(gAoa);
  ws2['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 11 }, { wch: 18 }, { wch: 12 }, { wch: 11 }, { wch: 17 }, { wch: 7 }, { wch: 10 }, { wch: 9 }, { wch: 13 }, { wch: 20 }, { wch: 9 }];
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
    o.wreath += x.wreath_cents || 0;   // 礼炮花圈，仅展示，不计入礼金/结余
    o.packets += x.packet_count || 0;
    if (x.pay_method === 'cash') o.cashIn += x.total_cents - (x.wreath_cents || 0);
  });
  const setts = {};
  (d.days || []).forEach((s) => (setts[s.day] = s));
  // 当天回礼红包 = 个数 × 单个金额，计入当天支出
  const rpUnit2 = d.case?.rp_unit_cents || d.stats?.rp_unit_cents || 0;
  map.forEach((o) => {
    const m = o.packets * rpUnit2;
    o.expense += m;
    o.cashOut += m;
    o.rpMoney = m;
  });
  const rows = [...map.values()].sort((a, b) => (a.day > b.day ? 1 : -1));
  const dAoa = [['日期', '礼金(元)', '礼炮花圈(元,另计)', '支出(元)', '当日差额(元)', '回礼红包(个)', '结余(元)', '核算状态', '家属确认时间']];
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
  const eSumAll = eSum + (d.stats?.expense_rp || 0);
  dAoa.push(['总计', yuanNum(gSum), yuanNum(gWreath), yuanNum(eSumAll), yuanNum(gSum - eSumAll), '', yuanNum(cash), '', '']);
  const ws3 = XLSX.utils.aoa_to_sheet(dAoa);
  ws3['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 15 }, { wch: 12 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, ws3, '每日汇总');

  /* 香烟台账 */
  if ((d.cigarettes || []).length) {
    const used = {};
    const waiting = {};
    (d.cigarette_logs || []).forEach((l) => {
      if (l.status === 'rejected') return;
      if (l.status === 'pending') return void (waiting[l.cig_id] = (waiting[l.cig_id] || 0) + (l.qty || 0));
      used[l.cig_id] = (used[l.cig_id] || 0) + (l.qty || 0);
    });
    const cAoa = [['品牌', '单位', '入库数量', '已领用', '待确认', '剩余', '入库日期', '入库人', '备注']];
    d.cigarettes.forEach((x) => {
      cAoa.push([
        x.name, x.unit || '包', x.qty, used[x.id] || 0, waiting[x.id] || 0,
        (x.qty || 0) - (used[x.id] || 0), x.entry_date || '', x.buyer || '', x.note || '',
      ]);
    });
    const ws4 = XLSX.utils.aoa_to_sheet(cAoa);
    ws4['!cols'] = [{ wch: 16 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, ws4, '香烟台账');

    const lAoa = [['日期', '品牌', '领用人', '数量', '用途', '状态']];
    (d.cigarette_logs || []).forEach((l) =>
      lAoa.push([
        l.entry_date, l.cig_name, l.person || '', l.qty, l.purpose || '',
        l.status === 'pending' ? '待家属确认' : l.status === 'rejected' ? '已驳回' : '已确认',
      ])
    );
    const ws5 = XLSX.utils.aoa_to_sheet(lAoa);
    ws5['!cols'] = [{ wch: 12 }, { wch: 16 }, { wch: 10 }, { wch: 8 }, { wch: 20 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws5, '香烟领用');
  }

  /* 分摊结算 */
  if ((d.settlement && d.settlement.items && d.settlement.items.length)) {
    const st = d.settlement;
    const sAoa = [['序号', '姓名', '垫付(元)', st.status === 'loss' ? '应摊缺口(元)' : '应分结余(元)', '最终应领(元)', '需补(元)', '说明']];
    st.items.forEach((x, i) =>
      sAoa.push([
        i + 1, x.name, yuanNum(x.pay_cents),
        st.status === 'loss' ? yuanNum(x.gap_cents) : yuanNum(x.share_cents),
        yuanNum(x.final_cents), yuanNum(x.need_pay),
        x.kind === 'pay' ? '需补现金' : '应领',
      ])
    );
    sAoa.push([]);
    sAoa.push(['合计', '', yuanNum(st.items.reduce((a, x) => a + x.pay_cents, 0)), '', '', '',
      `礼金 ${yuanNum(st.income_cents)} · 支出 ${yuanNum(st.expense_cents)} · ${st.status === 'loss' ? '缺口' : '结余'} ${yuanNum(st.net_cents)}`]);
    const ws6 = XLSX.utils.aoa_to_sheet(sAoa);
    ws6['!cols'] = [{ wch: 6 }, { wch: 14 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 10 }, { wch: 32 }];
    XLSX.utils.book_append_sheet(wb, ws6, '分摊结算');
  }

  const fn = `白事账务_${name}_${todayStr()}.xlsx`;
  XLSX.writeFile(wb, fn);
  toast('已导出：' + fn);
}

/* ---------- 打印 ---------- */
const PRINT_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 18px; font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111; background: #fff; }
  .wrap { max-width: 820px; margin: 0 auto; }
  .print-title { font-size: 22px; font-weight: 700; text-align: center; margin-bottom: 6px; }
  .print-sub { font-size: 12px; color: #666; text-align: center; margin-bottom: 14px; }
  table.print-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
  table.print-table th, table.print-table td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
  table.print-table th { background: #f2f2f2; font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .tip { font-size: 12px; color: #888; margin-top: 16px; }
  @media print { .tip { display: none; } body { padding: 0; } }
`;

/* 在点击的同步时机开窗，否则手机浏览器会把弹窗拦掉 */
function openPrintWindow(title = '打印') {
  const w = window.open('', '_blank');
  if (!w) {
    toast('浏览器拦住了打印窗口，请允许弹出窗口后再点一次');
    return null;
  }
  try {
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${PRINT_CSS}</style></head><body><div class="wrap" style="padding:40px 0;text-align:center;color:#888">正在生成…</div></body></html>`);
    w.document.close();
  } catch {}
  return w;
}

function doPrint(w, html) {
  if (!w) return;
  try {
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>打印</title><style>${PRINT_CSS}</style></head><body><div class="wrap">${html}<div class="tip">看不到打印对话框？点浏览器右上角菜单 →「打印」或「分享 → 打印」。</div></div></body></html>`);
    w.document.close();
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } catch {}
    }, 400);
  } catch (e) {
    toast('打印页生成失败：' + e.message);
  }
}

function printHead(title, c) {
  const d = new Date();
  return `<div class="print-title">${esc(title)}</div>
    <div class="print-sub">${esc(c.deceased_name || '')} · 事件码 ${esc(c.code || '')} · 打印时间 ${d.toLocaleString('zh-CN', { hour12: false })}</div>`;
}

async function printDay(day) {
  const w = openPrintWindow('当日收支明细');
  if (!w) return;
  try {
    const [e, g] = await Promise.all([
      api(`/api/expenses?from=${day}&to=${day}`),
      api(`/api/gifts?from=${day}&to=${day}`),
    ]);
    const es = (e.items || []).filter((x) => x.status !== 'void');
    const gs = (g.items || []).filter((x) => x.status !== 'void');
    const rpU = (S.caseInfo && S.caseInfo.rp_unit_cents) || 0;
    const dayPackets = gs.filter((x) => x.status === 'normal').reduce((s, x) => s + (x.packet_count || 0), 0);
    const dayRpMoney = dayPackets * rpU;
    const eSum = es.filter((x) => x.status === 'normal').reduce((s, x) => s + x.total_cents, 0) + dayRpMoney;
    const gSum = gs.filter((x) => x.status === 'normal').reduce((s, x) => s + x.total_cents, 0);
    const gWreath = gs.filter((x) => x.status === 'normal').reduce((s, x) => s + (x.wreath_cents || 0), 0);
    const html = `
      ${printHead('当日收支明细', S.caseInfo)}
      <div style="font-size:13px;margin-bottom:10px">日期：${esc(day)}</div>
      <div style="font-weight:600;margin:12px 0 6px">一、支出</div>
      <table class="print-table">
        <tr><th style="width:40px">序</th><th>物品名称</th><th>单位</th><th class="num">数量</th><th class="num">单价</th><th class="num">总价</th><th>采购人</th><th>备注</th></tr>
        ${dayRpMoney ? `<tr><td>+</td><td>回礼红包 ${dayPackets} 个 × ${money(rpU, false)}</td><td>个</td><td class="num">${dayPackets}</td><td class="num">${money(rpU, false)}</td><td class="num">${money(dayRpMoney, false)}</td><td>随礼勾选</td><td>按单个金额计入支出</td></tr>` : ''}
        ${es.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.item_name)}</td><td>${esc(x.unit || '')}</td><td class="num">${x.qty}</td><td class="num">${money(x.unit_price_cents, false)}</td><td class="num">${money(x.total_cents, false)}</td><td>${esc(x.buyer || '')}</td><td>${esc(x.note || '')}</td></tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#888">无</td></tr>'}
        <tr><th colspan="5">支出合计</th><th class="num">${money(eSum, false)}</th><th colspan="2"></th></tr>
      </table>
      <div style="font-weight:600;margin:16px 0 6px">二、收入（随礼）</div>
      <table class="print-table">
        <tr><th style="width:40px">序</th><th>姓名 / 单位</th><th>类型</th><th class="num">礼金</th><th class="num">礼炮花圈(另计)</th><th class="num">回礼</th><th>备注</th></tr>
        ${gs.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.type === 'group' ? x.group_name + '（' + (x.members || []).map((m) => m.name).join('、') + '）' : (x.members || []).map((m) => m.name).join('、'))}</td><td>${x.type === 'group' ? '单位' : '个人'}</td><td class="num">${money(x.total_cents, false)}</td><td class="num">${x.wreath_cents ? money(x.wreath_cents, false) : ''}</td><td class="num">${x.packet_count || 0}</td><td>${esc(x.note || '')}</td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#888">无</td></tr>'}
        <tr><th colspan="3">礼金合计（礼炮花圈不计入）</th><th class="num">${money(gSum, false)}</th><th class="num">${money(gWreath, false)}</th><th colspan="2"></th></tr>
      </table>
      <div style="display:flex;gap:60px;margin-top:40px;font-size:13px">
        <div>记账人签字：________________</div><div>家属签字：________________</div><div>日期：________________</div>
      </div>`;
    doPrint(w, html);
  } catch (e) {
    toast(e.message);
  }
}

async function printSummary() {
  const w = openPrintWindow('总结算单');
  if (!w) return;
  try {
    const d = await api('/api/export');
    const st = d.stats;
    const map = new Map();
    d.expenses.filter((x) => x.status === 'normal').forEach((x) => {
      if (!map.has(x.entry_date)) map.set(x.entry_date, { day: x.entry_date, income: 0, expense: 0 });
      map.get(x.entry_date).expense += x.total_cents;
    });
    d.gifts.filter((x) => x.status === 'normal').forEach((x) => {
      if (!map.has(x.entry_date)) map.set(x.entry_date, { day: x.entry_date, income: 0, expense: 0, wreath: 0, packets: 0 });
      map.get(x.entry_date).income += x.total_cents;
      map.get(x.entry_date).wreath += x.wreath_cents || 0;
      map.get(x.entry_date).packets = (map.get(x.entry_date).packets || 0) + (x.packet_count || 0);
    });
    const rpU = d.case?.rp_unit_cents || 0;
    map.forEach((r) => { r.expense += (r.packets || 0) * rpU; });
    const rows = [...map.values()].sort((a, b) => (a.day > b.day ? 1 : -1));
    const html = `
      ${printHead('白事收支总结算单', d.case)}
      <table class="print-table" style="margin-bottom:14px">
        <tr><th style="width:110px">支出合计</th><td class="num">${money(st.expense_cents)}</td><th style="width:110px">礼金合计</th><td class="num">${money(st.income_cents)}</td></tr>
        <tr><th>收支结余</th><td class="num"><b>${money(st.income_cents - st.expense_cents)}</b></td><th>微信礼金</th><td class="num">${money(st.income_online)}</td></tr>
        <tr><th>礼炮花圈（另计）</th><td class="num">${money(st.income_wreath || 0)}</td><th>现金礼金</th><td class="num">${money(st.income_cash)}</td></tr>
        <tr><th>香烟余量</th><td class="num">${(() => { const u = {}; (d.cigarette_logs || []).forEach((l) => (u[l.cig_id] = (u[l.cig_id] || 0) + (l.qty || 0))); return (d.cigarettes || []).reduce((s2, c) => s2 + ((c.qty || 0) - (u[c.id] || 0)), 0); })()} 包</td><th>回礼红包</th><td class="num">${st.packets_sent || 0} 个 · ${money(st.expense_rp || 0)}</td></tr>
        <tr><th>回礼红包进度</th><td class="num">已发 ${st.packets_sent} 个 · 剩余 ${Math.max(0, (st.packets_total || 0) - st.packets_sent)} 个 · 共 ${st.packets_total || '—'} 个${st.rp_unit_cents ? '（单个 ' + money(st.rp_unit_cents) + '）' : ''}</td><th>笔数</th><td class="num">支出 ${st.expense_count} 笔 · 收入 ${st.income_count} 笔</td></tr>
      </table>
      <div style="font-weight:600;margin:14px 0 6px">每日收支</div>
      <table class="print-table">
        <tr><th>日期</th><th class="num">礼金</th><th class="num">礼炮花圈(另计)</th><th class="num">支出</th><th class="num">当日差额</th></tr>
        ${rows.map((r) => `<tr><td>${esc(r.day)}</td><td class="num">${money(r.income, false)}</td><td class="num">${money(r.wreath || 0, false)}</td><td class="num">${money(r.expense, false)}</td><td class="num">${money(r.income - r.expense, false)}</td></tr>`).join('')}
        <tr><th>合计</th><th class="num">${money(st.income_cents, false)}</th><th class="num">${money(st.income_wreath || 0, false)}</th><th class="num">${money(st.expense_cents, false)}</th><th class="num">${money(st.income_cents - st.expense_cents, false)}</th></tr>
      </table>
      <div style="display:flex;gap:50px;margin-top:46px;font-size:13px">
        <div>记账人签字：________________</div><div>家属签字：________________</div><div>日期：________________</div>
      </div>`;
    doPrint(w, html);
  } catch (e) {
    toast(e.message);
  }
}

async function printExpenses() {
  const w = openPrintWindow('支出采购明细');
  if (!w) return;
  try {
    const d = await api('/api/export');
    const st = d.stats || {};
    const es = (d.expenses || []).filter((x) => x.status === 'normal');
    const rpUnit = d.case?.rp_unit_cents || st.rp_unit_cents || 0;
    const rpPackets = st.packets_sent || 0;
    const rpMoney = rpPackets * rpUnit;
    const buySum = es.reduce((s2, x) => s2 + x.total_cents, 0);
    const byDay = new Map();
    es.forEach((x) => {
      if (!byDay.has(x.entry_date)) byDay.set(x.entry_date, []);
      byDay.get(x.entry_date).push(x);
    });
    const body = [...byDay.entries()]
      .sort((a, b) => (a[0] > b[0] ? 1 : -1))
      .map(([day, list]) => {
        const pkt = (d.gifts || []).filter((g) => g.status === 'normal' && g.entry_date === day).reduce((s2, g) => s2 + (g.packet_count || 0), 0);
        const pktMoney = pkt * rpUnit;
        return `
        <div style="font-weight:600;margin:12px 0 6px">${esc(day)}</div>
        <table class="print-table">
          <tr><th style="width:40px">序</th><th>物品 / 用途</th><th style="width:80px">分类</th><th class="num" style="width:60px">数量</th><th class="num" style="width:70px">单价</th><th class="num" style="width:80px">总价</th><th style="width:80px">采购人</th></tr>
          ${list.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.item_name)}</td><td>${esc(x.category || '')}</td><td class="num">${x.qty}${esc(x.unit || '')}</td><td class="num">${money(x.unit_price_cents, false)}</td><td class="num">${money(x.total_cents, false)}</td><td>${esc(x.buyer || '')}</td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#888">无采购</td></tr>'}
          ${pkt ? `<tr><td>+</td><td>回礼红包 ${pkt} 个（随礼时勾选发放）</td><td>回礼红包</td><td class="num">${pkt}</td><td class="num">${money(rpUnit, false)}</td><td class="num">${money(pktMoney, false)}</td><td></td></tr>` : ''}
          <tr><th colspan="5">当日支出小计</th><th class="num">${money(list.reduce((s2, x) => s2 + x.total_cents, 0) + pktMoney, false)}</th><th></th></tr>
        </table>`;
      })
      .join('');
    doPrint(w, `
      ${printHead('白事支出采购明细', d.case)}
      <table class="print-table" style="margin-bottom:10px">
        <tr><th style="width:110px">采购支出</th><td class="num">${money(buySum)}</td><th style="width:120px">回礼红包数量</th><td class="num">${rpPackets} 个</td></tr>
        <tr><th>回礼红包总额</th><td class="num">${money(rpMoney)}${rpUnit ? `（${rpPackets} × ${money(rpUnit)}）` : ''}</td><th>支出合计</th><td class="num"><b>${money(buySum + rpMoney)}</b></td></tr>
      </table>
      ${body || '<div style="text-align:center;color:#888;padding:20px">还没有支出记录</div>'}
      <div style="margin-top:16px;font-size:15px;font-weight:700">支出合计：${money(buySum + rpMoney)}（采购 ${money(buySum)} + 回礼红包 ${money(rpMoney)}）</div>
      <div style="display:flex;gap:50px;margin-top:40px;font-size:13px">
        <div>记账人签字：________________</div><div>家属签字：________________</div><div>日期：________________</div>
      </div>`);
  } catch (e) {
    toast(e.message);
  }
}

async function printGiftList() {
  const w = openPrintWindow('礼单');
  if (!w) return;
  try {
    const d = await api('/api/export');
    const rows = [];
    d.gifts.filter((x) => x.status === 'normal').forEach((g) => {
      const wc = g.wreath_flag ? (g.wreath_count || 1) : 0;
      const wm = g.wreath_cents || 0;
      if (g.type === 'group' && g.amount_mode === 'total') {
        const who = (g.members || []).map((m) => m.name).filter(Boolean);
        rows.push({ day: g.entry_date, name: `${g.group_name}（${who.join('、')}）`, amount: g.total_cents, wc, wm });
        return;
      }
      (g.members.length ? g.members : [{ name: '', amount_cents: g.total_cents }]).forEach((m, i) => {
        rows.push({
          day: g.entry_date,
          name: g.type === 'group' ? `${g.group_name} · ${m.name}` : m.name,
          amount: m.amount_cents,
          wc: i === 0 ? wc : 0,
          wm: i === 0 ? wm : 0,
        });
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
          <tr><th style="width:44px">序</th><th>姓名 / 单位</th><th class="num" style="width:100px">礼金</th><th class="num" style="width:70px">花圈(个)</th><th class="num" style="width:110px">礼炮花圈(元)</th></tr>
          ${list.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td class="num">${money(r.amount, false)}</td><td class="num">${r.wc || ''}</td><td class="num">${r.wm ? money(r.wm, false) : ''}</td></tr>`).join('')}
          <tr><th colspan="2">小计</th><th class="num">${money(list.reduce((s, x) => s + x.amount, 0), false)}</th><th class="num">${list.reduce((s2, x) => s2 + (x.wc || 0), 0) || ''}</th><th class="num">${list.reduce((s2, x) => s2 + (x.wm || 0), 0) ? money(list.reduce((s2, x) => s2 + (x.wm || 0), 0), false) : ''}</th></tr>
        </table>`
      )
      .join('');
    doPrint(w, `
      ${printHead('礼单', d.case)}
      ${body}
      <div style="margin-top:16px;font-size:15px;font-weight:700">礼金合计：${money(total)}（共 ${rows.length} 格）</div>
      <div style="margin-top:6px;font-size:13px;color:#444">另：花圈 ${rows.reduce((s2, x) => s2 + (x.wc || 0), 0)} 个 · 礼炮花圈 ${money(rows.reduce((s2, x) => s2 + (x.wm || 0), 0))}（不计入礼金）</div>`);
  } catch (e) {
    toast(e.message);
  }
}

async function printSplitSettlement() {
  const w = openPrintWindow('分摊结算单');
  if (!w) return;
  try {
    const d = await api('/api/partners');
    const st = d.settlement || {};
    const items = st.items || [];
    const isLoss = st.status === 'loss';
    const un = st.unmatched || { count: 0, sum: 0 };
    const net = st.net_cents || 0;
    const rows = items
      .map(
        (x, i) => `<tr>
        <td>${i + 1}</td><td>${esc(x.name)}</td>
        <td class="num">${money(x.pay_cents, false)}</td>
        <td class="num">${isLoss ? money(x.gap_cents, false) : money(x.share_cents, false)}</td>
        <td class="num">${x.kind === 'pay' ? '需补 ' + money(x.need_pay, false) : money(x.final_cents, false)}</td>
      </tr>`
      )
      .join('') || '<tr><td colspan="5" style="text-align:center;color:#888">无分摊人</td></tr>';
    doPrint(w, `
      ${printHead('分摊结算单', S.caseInfo)}
      <table class="print-table" style="margin-bottom:12px">
        <tr><th style="width:110px">礼金合计</th><td class="num">${money(st.income_cents, false)}</td><th style="width:110px">支出合计</th><td class="num">${money(st.expense_cents, false)}</td></tr>
        <tr><th>${isLoss ? '亏损缺口' : '收支结余'}</th><td class="num">${money(Math.abs(net), false)}</td><th>分摊人数</th><td class="num">${st.partner_count || 0}</td></tr>
      </table>
      <table class="print-table">
        <tr><th style="width:40px">序</th><th>姓名</th><th class="num">垫付(元)</th><th class="num">${isLoss ? '应摊缺口(元)' : '应分结余(元)'}</th><th class="num">最终应领(元)</th></tr>
        ${rows}
      </table>
      ${un.count ? `<div class="tip" style="margin-top:10px">另有 ${un.count} 笔支出（${money(un.sum, false)} 元）采购人未标注，未计入垫付。</div>` : ''}
      <div style="display:flex;gap:50px;margin-top:46px;font-size:13px">
        <div>记账人签字：________________</div><div>家属签字：________________</div><div>日期：________________</div>
      </div>`);
  } catch (e) {
    toast(e.message);
  }
}
