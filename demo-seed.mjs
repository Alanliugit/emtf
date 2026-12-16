/* 演示数据：本地跑一遍，生成一个完整案件（张老太） */
const B = process.env.BASE || 'http://127.0.0.1:8787';
const jar = new Map();

async function req(path, { method = 'GET', body, who } = {}) {
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (who && jar.get(who)) headers.cookie = jar.get(who);
  const r = await fetch(B + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (who && sc) jar.set(who, sc.split(';')[0]);
  const txt = await r.text();
  let data;
  try { data = JSON.parse(txt); } catch { data = txt; }
  if (!r.ok) throw new Error(path + ' -> ' + (data.error || txt));
  return data;
}
const money = (y) => Math.round(y * 100);

(async () => {
  await req('/api/login', { method: 'POST', body: { username: 'admin', password: 'admin' }, who: 'admin' });
  const inv = await req('/api/admin/invites', { method: 'POST', body: { expires_days: 30 }, who: 'admin' });
  const reg = await req('/api/register', {
    method: 'POST',
    body: { invite_code: inv.code, deceased_name: '张老太', contact: '张建国', start_date: '2026-12-15', threshold: 2000 },
  });
  const JZ = reg.accounts[0].username, JS = reg.accounts[1].username;
  await req('/api/login', { method: 'POST', body: { username: JZ, password: JZ }, who: 'jz' });
  await req('/api/login', { method: 'POST', body: { username: JS, password: JS }, who: 'js' });

  const exp = [
    ['2026-12-15', '棺木', '柏木寿材', '口', 1, 4800, '张建国', 'wechat', '南街寿材铺，含运费'],
    ['2026-12-15', '寿衣', '全套寿衣', '套', 1, 860, '张建国', 'cash', ''],
    ['2026-12-15', '酒席', '流水席定金', '桌', 20, 380, '张建军', 'cash', '每桌 380，含四凉四热'],
    ['2026-12-15', '烟酒', '中华烟', '条', 6, 650, '张建军', 'cash', ''],
    ['2026-12-15', '烟酒', '白云边白酒', '箱', 8, 168, '张建军', 'cash', ''],
    ['2026-12-15', '车费', '灵车租用', '趟', 2, 400, '张建华', 'cash', ''],
    ['2026-12-16', '纸扎', '纸扎楼房、纸马', '套', 2, 260, '张建军', 'cash', ''],
    ['2026-12-16', '乐队', '锣鼓队', '班', 1, 1800, '张建军', 'cash', '两天，早上 7 点到位'],
    ['2026-12-16', '杂支', '矿泉水、纸巾、雨棚', '批', 1, 320, '张丽', 'wechat', ''],
    ['2026-12-16', '红包', '帮忙人员红包', '个', 12, 50, '张建国', 'cash', '抬棺、挖坑 12 人'],
  ];
  for (const [d, c, n, u, q, p, b, pm, note] of exp) {
    await req('/api/expenses', {
      method: 'POST', who: 'jz',
      body: { entry_date: d, category: c, item_name: n, unit: u, qty: q, unit_price: p, total_cents: money(q * p), buyer: b, pay_method: pm, note },
    });
  }

  const gifts = [
    ['2026-12-15', 'individual', '', [['李大山', 500]], 'cash', 1, ''],
    ['2026-12-15', 'individual', '', [['王有福', 300]], 'cash', 1, ''],
    ['2026-12-15', 'individual', '', [['赵小军', 200]], 'wechat', 1, '微信转账'],
    ['2026-12-15', 'individual', '', [['陈美兰', 500]], 'cash', 1, ''],
    ['2026-12-15', 'group', '城东村委会', [['刘主任', 200], ['陈会计', 300], ['孙组长', 200]], 'cash', 3, '村委一班人合包一个红包'],
    ['2026-12-15', 'individual', '', [['周大勇', 1000]], 'cash', 1, '表弟'],
    ['2026-12-16', 'individual', '', [['周阿姨', 100]], 'cash', 1, ''],
    ['2026-12-16', 'individual', '', [['吴老三', 1000]], 'cash', 1, ''],
    ['2026-12-16', 'individual', '', [['郑文斌', 500]], 'wechat', 1, ''],
    ['2026-12-16', 'individual', '', [['冯小刚', 300]], 'cash', 1, ''],
    ['2026-12-16', 'individual', '', [['许春花', 200]], 'cash', 1, ''],
    ['2026-12-16', 'group', '老同事群体', [['黄工', 300], ['徐工', 300], ['马工', 500], ['钱工', 200]], 'wechat', 5, '父亲厂里的老同事'],
    ['2026-12-16', 'individual', '', [['林志强', 600]], 'cash', 1, ''],
    ['2026-12-16', 'individual', '', [['何秀英', 300]], 'cash', 1, ''],
    ['2026-12-16', 'individual', '', [['邓国平', 400]], 'cash', 1, ''],
  ];
  for (const [d, t, g, ms, pm, pk, note] of gifts) {
    await req('/api/gifts', {
      method: 'POST', who: 'jz',
      body: { entry_date: d, type: t, group_name: g, pay_method: pm, packet_count: pk, note, members: ms.map(([name, y]) => ({ name, amount_cents: money(y) })) },
    });
  }

  await req('/api/rp/settings', { method: 'PUT', who: 'jz', body: { rp_total_cents: money(10000), rp_unit_cents: money(20) } });
  await req('/api/rp/distributions', { method: 'POST', who: 'jz', body: { entry_date: '2026-12-16', count: 8, note: '给帮忙的邻居 8 人' } });
  await req('/api/rp/distributions', { method: 'POST', who: 'jz', body: { entry_date: '2026-12-16', count: 12, note: '厨房帮工 12 人' } });

  // 家属逐笔审批大额支出
  const appr = await req('/api/approvals', { who: 'js' });
  for (const a of appr.items.filter((x) => x.status === 'pending')) {
    await req('/api/approvals/' + a.id + '/decide', { method: 'POST', who: 'js', body: { decision: 'approve' } });
  }

  // 15 日：提交 + 家属确认（锁定）；16 日：提交待确认
  await req('/api/days/2026-12-15/submit', { method: 'POST', who: 'jz' });
  await req('/api/days/2026-12-15/confirm', { method: 'POST', who: 'js' });
  await req('/api/days/2026-12-16/submit', { method: 'POST', who: 'jz' });

  const ov = await req('/api/overview', { who: 'js' });
  console.log('案件', reg.case_code, JZ, JS);
  console.log('收入', ov.stats.income_cents / 100, '支出', ov.stats.expense_cents / 100, '现金结余', ov.stats.cash_balance / 100);
  console.log('红包', ov.stats.packets_sent, '/', ov.stats.packets_total);
  console.log('待确认日', ov.todo_days.length, '待审批', ov.todo_approvals.length);
})().catch((e) => { console.error('失败:', e.message); process.exit(1); });
