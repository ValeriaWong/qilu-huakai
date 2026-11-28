'use strict';
// v1.4.4 tests (V20-xx): r6+r7+r8+r8.1 全量实现。
//   §1 压力重标定（基线 +3、难度恢复 −6/−4/−2/0、行动值）；§2 健身/
//     就医拆分（体育锻炼 −8/+6、体检/就医 −4/+8/−0.2 万、稳档被动
//     恢复 +1 上限 85）；§3 住房（删 T4 翻转、签 B 才租房、ev-rent
//     minTurn 5 + housing 门禁、迁移 flags.rentMigrationDone）；§4 家
//     庭（E 档权重 20/32/30/13/5、常驻行拆分、打钱事件、NPD+E4 −1、
//     T9 cap 显式）；§5 OSS 变现（50→+2 万、80→+4 万、max 取高、维
//     护封存、六步时序）；§6 AI 订阅（0.5 万/年、+20%、600h、2023
//     年代门禁、P0-F/P1-D）；§7 交叉 + §9 模拟；Q9 助学贷款（查表、
//     Debt +1、Debt≥4 不触发、Debt=3 警告）；时序与幂等（P0-5/P0-D/
//     P0-E/r8.1 §1）；Q4 分组 + Q7 例外。
//   Harness: same vm sandbox + DOM stub as test-v19.
//   r6 P0-5 验收注记：原文“种子年打钱 0.5 万”在最终规则下不可实现
//     （打钱触发须 supportCash ≥ 1，min(2, ·) 的最小可实现打钱是 1.0
//     万）；V20-05h 用 1.0 万测同一条逻辑（续费按打钱后现金判定）。
//   §9 模拟基准（/tmp/v144-sims.js 跑出，200–300 局固定种子）：
//     学生年现金中位数——满打工（3× 兼职）29 万；典型（1× 加班 +
//     学习 + 社交）5 万；不打工 2 万。>5 万的分支（就医提到 0.3–0.4
//     万）只作待 Allen 定的开放问题，0.2 万价位本版不动。
//     孤儿崩档率——硬肝策略全出身 100%、中等策略全出身 0%，均未触
//     发 P0-8（孤儿 > 其他组均值 +15pp 或 >1.5 倍）；孤儿缺口只见于
//     压力轨迹（中等策略 2 年后孤儿 20、非孤儿 16）。
//     出生年份 T16 通过率——中等策略 1992 与 2008 均为 1.0，差 0pp，
//     P1-A 门（合计 >10pp 升 P0）未触发。
//   页脚约定：页脚只写大版本.小版本，v1.4.4 的页脚仍是 v1.4，不改。
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const REPO = path.join(__dirname, '..');

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { failures += 1; console.log('FAIL  ' + name + (extra !== undefined ? ' :: ' + String(extra).slice(0, 300) : '')); }
}

const els = new Map();
function makeEl(sel) {
  const el = {
    _html: '', _value: '', disabled: false, textContent: '',
    listeners: {},
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    get value() { return this._value; },
    set value(v) { this._value = String(v); },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
  };
  els.set(sel, el);
  return el;
}
let clickHandler = null;
const sandbox = {
  console,
  setTimeout: () => 0, clearTimeout: () => {},
  document: {
    querySelector(sel) { return els.get(sel) || makeEl(sel); },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { if (type === 'click') clickHandler = fn; },
  },
  window: { scrollTo() {} },
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  alert(msg) { sandbox.__alerts.push(String(msg)); },
  __alerts: [],
  confirm(msg) { sandbox.__confirms.push(String(msg)); return true; },
  __confirms: [],
  localStorage: (() => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
    };
  })(),
};
vm.createContext(sandbox);
for (const f of ['rng.js', 'data.js', 'interpersonal.js', 'stocks.js', 'gaokao-lines.js', 'era-events.js', 'era.js', 'engine.js', 'ai-review.js', 'analytics.js', 'game.js']) {
  vm.runInContext(fs.readFileSync(path.join(REPO, 'js', f), 'utf8'), sandbox, { filename: f });
}
const ctx = (code) => vm.runInContext(code, sandbox);
const screenHtml = () => (els.get('#screen') ? els.get('#screen')._html : '');
function click(act, id) {
  clickHandler({ target: { closest: () => ({ dataset: { act, id: id === undefined ? '' : String(id) } }) } });
}
function minRng() {
  return {
    next: () => 0.5, int: (a) => a, chance: () => false,
    float: (a) => a, pick: (arr) => arr[0],
    weighted: (e) => e[0][0], shuffle: (a) => a.slice(),
    getState: () => 0, setState: () => {},
  };
}
function maxRng() {
  return {
    next: () => 0.5, int: (a, b) => b, chance: () => true,
    float: (a, b) => b, pick: (arr) => arr[0],
    weighted: (e) => e[0][0], shuffle: (a) => a.slice(),
    getState: () => 0, setState: () => {},
  };
}
function freshState(o) {
  const opts = Object.assign({ difficulty: 'normal', obsessions: ['money', 'health'] }, o || {});
  ctx(`G = { state: newRun(12345, { difficulty: '${opts.difficulty}', obsessions: ${JSON.stringify(opts.obsessions)} }), rng: makeRng(12345), meta: loadMeta(), pickedObsessions: new Set(), pickedDifficulty: 'normal', pickedSlot: 1 };`);
}
// Era state (from test-v11/v14/v15/v19).
function eraState(o) {
  const opts = Object.assign({
    birthYear: 1995, examYear: 2013, familyKey: 'model', homeRegion: 'jilin',
    econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2 · 8–30万' },
    bg: { locale: 'city', urban: true, soe: true, stocks: true, trading: true, selfHouse: false, medical: false },
    attrs: null, turn: 0,
  }, o || {});
  ctx(`G = { state: newRun(12345, { difficulty: 'normal' }), rng: makeRng(12345), meta: loadMeta(), pickedObsessions: new Set(), pickedDifficulty: 'normal', pickedSlot: 1 };
    G.state.turn = ${opts.turn};
    G.state.origin = { familyKey: '${opts.familyKey}', familyName: '模范父母', card: { family: 'f', parents: 'p', money: 'm', city: 'c', verdict: 'v' }, fragments: ['片段一', '片段二', '片段三'], counter: false, attrs: { money: 5, health: 85, stress: 10, skill: 20, express: 20, network: 20, influence: 20, family: 0, debt: 0 }, homeRegion: '${opts.homeRegion}', econ: ${JSON.stringify(opts.econ)}, bg: ${JSON.stringify(opts.bg)} };
    G.state.flags.era = { birthYear: ${opts.birthYear}, examYear: ${opts.examYear} };
    G.state.flags.familyEcon = G.state.origin.econ;
    G.state.flags.familyBg = G.state.origin.bg;
    G.state.flags.familySafety = '家里能接住你一次，但只有一次。';
    G.state.yearActions = [];`);
  if (opts.attrs) ctx(`Object.assign(G.state.attrs, ${JSON.stringify(opts.attrs)});`);
}
// Post-slice state (from test-v12/v15/v19).
function t9State(o) {
  const opts = Object.assign({
    attrs: { money: 40, health: 70, skill: 70, express: 50, network: 60, influence: 20, stress: 20, debt: 0, family: 0 },
    obsessions: ['money', 'health'],
    laidOff: true, hrTransfer: true,
  }, o || {});
  ctx(`G = { state: newRun(12345, { difficulty: 'normal', obsessions: ${JSON.stringify(opts.obsessions)} }), rng: makeRng(12345), meta: loadMeta(), pickedObsessions: new Set(), pickedDifficulty: 'normal', pickedSlot: 1 };
    G.state.turn = 9;
    G.state.origin = { familyKey: 'model', familyName: '模范父母', card: { family: 'f', parents: 'p', money: 'm', city: 'c', verdict: 'v' }, fragments: ['片段一'], counter: false, attrs: { money: 5, health: 85, stress: 10, skill: 20, express: 20, network: 20, influence: 20, family: 0, debt: 0 }, homeRegion: 'shandong', econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2 · 8–30万' }, bg: { locale: 'city', urban: true, soe: true, stocks: false, trading: false, selfHouse: false, medical: false } };
    G.state.flags.familyEcon = G.state.origin.econ;
    G.state.flags.familyBg = G.state.origin.bg;
    G.state.flags.employment = 'employed';
    G.state.flags.housing = 'rent';
    G.state.flags.jobIndustry = '互联网';
    G.state.flags.jobProfile = { employerType: 'bigtech', sector: 'internet', sectorName: '互联网', subsector: null, policyExposure: false, salaryAnnual: 18, startTurn: 5 };
    G.state.flags.t9Crisis = { id: 'double-reduction', label: '双减', crisisYear: 2021, examYear: 2013, fictional: false };
    G.state.flags.h2 = { chance: 35, roll: 20, laidOff: ${opts.laidOff} };
    G.state.flags.t9Branch = 'laid-off';
    G.state.decisions['call-laochen'] = { text: '打电话给老陈', seal: '你拨通了老陈的电话。' };
    G.state.decisions['hr-talk'] = { text: '${opts.hrTransfer ? '争取内部转岗' : '先了解解除依据和补偿方案'}', seal: 'x' };
    G.state.decisions['borrow-home'] = { text: '不借，自己扛', seal: '你没开口。' };
    G.state.commitments.A = { text: '志愿：计算机', signedAt: 'T1', dueTurn: 4, snapshot: {} };
    G.state.commitments.B = { text: '第一份工作：大厂', signedAt: 'T5', dueTurn: 6, snapshot: {} };
    Object.assign(G.state.attrs, ${JSON.stringify(opts.attrs)});`);
  ctx('G.rng = (' + minRng.toString() + ')()');
  ctx('delete G.state.flags.era;');
}
// Roll the origin the way startRun does (newRun leaves origin null).
function setupOrigin(seed, difficulty) {
  ctx(`G = { state: newRun(${seed}, { difficulty: '${difficulty}' }), rng: makeRng(${seed}), meta: loadMeta(), pickedObsessions: new Set(), pickedDifficulty: 'normal', pickedSlot: 1 };`);
  ctx(`G.state.origin = rollOrigin(makeRng(${seed}), '${difficulty}');`);
  ctx(`Object.assign(G.state.attrs, G.state.origin.attrs);`);
  ctx(`G.state.flags.familyEcon = G.state.origin.econ; G.state.flags.familyBg = G.state.origin.bg;`);
}
function settle() { ctx('settleYear(G.state, DIFFICULTIES[G.state.difficulty]);'); }
function stress() { return ctx('G.state.attrs.stress'); }
function health() { return ctx('G.state.attrs.health'); }
function money() { return ctx('G.state.attrs.money'); }
function debt() { return ctx('G.state.attrs.debt'); }
function actFx(id) { return ctx(`ACTIONS.find((a) => a.id === '${id}')`); }

// ---------- A: §1 压力与恢复重标定 ----------
check('V20-01a difficulty recovery', ctx('DIFFICULTIES.easy.recovery') === -6 && ctx('DIFFICULTIES.normal.recovery') === -4 && ctx('DIFFICULTIES.hard.recovery') === -2 && ctx('DIFFICULTIES.nightmare.recovery') === 0,
  JSON.stringify(ctx('DIFFICULTIES')));
check('V20-01b action stress values', actFx('study').stress === 3 && actFx('social').stress === 4 && actFx('overtime').stress === 6 && actFx('sidejob').stress === 5 && actFx('opensrc').stress === 2 && actFx('family').stress === -10 && actFx('rest').stress === -6);
check('V20-01c settle baseline +3', (() => { freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 80;'); settle(); return stress() === 19 && health() === 81; })());
// 3 个生产性行动（学习+社交+加班 = +13/年）：第 2 年紧绷，第 5 年崩。
check('V20-01d 3 productive net +12/yr', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;');
  const ends = [];
  for (let y = 1; y <= 5; y++) { ctx('G.state.attrs.stress += 13;'); settle(); ends.push(stress()); }
  return ends[0] === 32 && ends[1] === 44 && ends[2] === 56 && ends[3] === 68 && ends[4] === 80;
})(), 'ends=' + (() => { freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;'); const e = []; for (let y = 1; y <= 5; y++) { ctx('G.state.attrs.stress += 13;'); settle(); e.push(stress()); } return e.join(','); })());
check('V20-01e 3 productive tier path', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;');
  ctx('G.state.attrs.stress += 13;'); settle(); const y1 = ctx('pressureTier(G.state.attrs.stress).id');
  ctx('G.state.attrs.stress += 13;'); settle(); const y2 = ctx('pressureTier(G.state.attrs.stress).id');
  for (let y = 3; y <= 5; y++) { ctx('G.state.attrs.stress += 13;'); settle(); }
  const y5 = ctx('pressureTier(G.state.attrs.stress).id');
  return y1 === 'calm' && y2 === 'tense' && y5 === 'break';
})());
// 2 个生产性 + 陪家人净 −4/年；3× 加班净 +17（37 稳、54 紧绷、71 崩）；2× 加班 + 锻炼净 +3。
check('V20-01f 2 productive + family net -4/yr', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;');
  ctx('G.state.attrs.stress += 3 + 4 - 10;'); settle();
  const y1 = stress(); ctx('G.state.attrs.stress += 3 + 4 - 10;'); settle();
  return y1 === 16 && stress() === 12;
})());
check('V20-01g 3x overtime net +17 (37/54/71)', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;');
  const ends = [];
  for (let y = 1; y <= 3; y++) { ctx('G.state.attrs.stress += 18;'); settle(); ends.push(stress()); }
  return ends[0] === 37 && ends[1] === 54 && ends[2] === 71
    && ctx('pressureTier(37).id') === 'calm' && ctx('pressureTier(54).id') === 'tense' && ctx('pressureTier(71).id') === 'break';
})(), 'ends=' + (() => { freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;'); const e = []; for (let y = 1; y <= 3; y++) { ctx('G.state.attrs.stress += 18;'); settle(); e.push(stress()); } return e.join(','); })());
check('V20-01h 2x overtime + exercise net +3/yr', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 100;');
  ctx('G.state.attrs.stress += 12 - 8;'); settle(); const y1 = stress();
  ctx('G.state.attrs.stress += 12 - 8;'); settle();
  return y1 === 23 && stress() === 26;
})());
// 断亲后陪伴侣/朋友 −10，年终断亲 +3 另行结算（不叠加进动作）。
check('V20-01i estranged companion -10 + annual +3', (() => {
  eraState({ turn: 2, attrs: { stress: 30, network: 20, family: 0, money: 5 } });
  ctx('G.state.flags.estranged = true;');
  ctx('startYear(2)'); // startYear 只跑金钱结算，不跑压力结算（settleYear 在 endYear）
  ctx(`applyAction('family')`);
  const afterAction = stress() === 20 && ctx('G.state.attrs.network') === 22 && ctx('G.state.attrs.family') === 0;
  settle();
  return afterAction && stress() === 22; // 20 +3 基线 −4 恢复 +3 断亲
})(), 'stress=' + stress());
// T16 +25/+45 不变：抗压判定（三选二）成立 → 压力 +25，否则 +45、健康 −15。
check('V20-01j T16 stress +25/+45 unchanged', (() => {
  eraState({ turn: 16, attrs: { money: 50, health: 80, stress: 20, family: 2, network: 20 } });
  // H5 账已结过（h5Applied），避免进屏时 applyH5 再扣一次账单。
  ctx(`G.state.sealed.H5 = { value: 2 }; G.state.flags.sealedCareSubject = 'parents'; G.state.flags.h5Applied = true; G.state.flags.h5Result = { level: 2, checkup: false, base: 2 };`);
  ctx('screenT16()');
  click('t16-pick', 'fund');
  const passOk = stress() === 45 && money() === 40; // 20+25，50−10
  eraState({ turn: 16, attrs: { money: 5, health: 50, stress: 20, family: 0, network: 20 } });
  ctx(`G.state.sealed.H5 = { value: 2 }; G.state.flags.sealedCareSubject = 'parents'; G.state.flags.h5Applied = true; G.state.flags.h5Result = { level: 2, checkup: false, base: 2 };`);
  ctx('screenT16()');
  click('t16-pick', 'fund');
  return passOk && stress() === 65 && money() === -5 && health() === 35; // 20+45，5−10，50−15
})(), 'stress=' + stress() + ' money=' + money() + ' health=' + health());

// ---------- B: §2 健身/就医拆分 ----------
check('V20-02a exercise/medical split', (() => {
  const ex = actFx('exercise'); const md = actFx('health');
  return ex && ex.name === '体育锻炼' && ex.ap === 1 && ex.stress === -8 && ex.fx.health === 6 && !ex.cash
    && md && md.name === '体检 / 就医' && md.ap === 1 && md.cash === -0.2 && md.stress === -4 && md.fx.health === 8
    && !ctx(`ACTIONS.some((a) => a.name === '健身 / 就医')`);
})());
check('V20-02b exercise +6, medical +8/-0.2w', (() => {
  eraState({ turn: 2, attrs: { stress: 40, health: 70, money: 5 } });
  ctx('startYear(2)'); // 只为进年（设 currentEvent）；压力结算不在 startYear
  ctx(`applyAction('exercise')`);
  const a = stress() === 32 && health() === 76 && money() === 5 && ctx('G.state.ap') === 2;
  ctx(`applyAction('health')`);
  return a && stress() === 28 && health() === 84 && money() === 4.8 && ctx('G.state.ap') === 1;
})(), 'stress=' + stress() + ' health=' + health() + ' money=' + money());
check('V20-02c medical blocked when cash < 0.2w', (() => {
  eraState({ turn: 2, attrs: { stress: 40, health: 70, money: 0.1 } });
  ctx('startYear(2)'); // 只为进年；健康不变
  ctx(`applyAction('health')`);
  return money() === 0.1 && health() === 70 && ctx('G.state.ap') === 3;
})());
check('V20-02d tense -2 / break -6', (() => {
  freshState(); ctx('G.state.attrs.stress = 50; G.state.attrs.health = 80;'); settle();
  const tense = stress() === 49 && health() === 78;
  freshState(); ctx('G.state.attrs.stress = 90; G.state.attrs.health = 80;'); settle();
  return tense && stress() === 89 && health() === 74;
})());
check('V20-02e steady passive +1, cap 85', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 80;'); settle();
  const a = stress() === 19 && health() === 81;
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 85;'); settle();
  const b = health() === 85;
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 84;'); settle();
  return a && b && health() === 85;
})());
// 85 先扣后补：健康 85、Debt 3，稳档结算先扣 Debt −6 再被动 +1 → 80。
check('V20-02f 85 then deduct then recover', (() => {
  freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 85; G.state.attrs.debt = 3;'); settle();
  return health() === 80 && debt() === 3;
})(), 'health=' + health());
check('V20-02g exercise not capped by 85', (() => {
  eraState({ turn: 2, attrs: { stress: 40, health: 84, money: 5 } });
  ctx('startYear(2)'); // 只为进年；健康不变
  ctx(`applyAction('exercise')`);
  return health() === 90; // 锻炼 +6 不受 85 上限约束
})());
check('V20-02h old copy gone', (() => {
  const fam = actFx('family');
  const os = actFx('opensrc');
  return !fam.desc.includes('恢复斜率') && fam.desc.includes('关系线 +1')
    && !os.desc.includes('反向给钱') && os.desc.includes('影响力 ≥50')
    && actFx('health').desc.includes('全面健康管理');
})());
// 健康 100 不免疫 T16 照护危机：T16 仍出照护卡。
check('V20-02i health 100 does not immunize T16', (() => {
  eraState({ turn: 16, attrs: { health: 100, money: 50, stress: 20, family: 2, network: 20 } });
  ctx(`G.state.sealed.H5 = { value: 2 }; G.state.flags.sealedCareSubject = 'parents';`);
  ctx('screenT16()');
  return screenHtml().includes('的病') && !screenHtml().includes('这一年没有人需要你照顾');
})());

// ---------- C: §3 住房 / 房东 ----------
check('V20-03a T4 no forced flip', (() => {
  eraState({ turn: 3, attrs: { money: 5, stress: 20, health: 85 } });
  ctx('G.state.flags.housing = "dorm";');
  ctx('startYear(4)');
  return ctx('G.state.flags.housing') === 'dorm' && screenHtml().includes('宿舍');
})());
check('V20-03b signT5 job -> rent, grad -> dorm', (() => {
  eraState({ turn: 5 });
  ctx(`signT5(T5_JOBS.find((j) => j.id === 'bigtech'), SECTORS.find((x) => x.id === 'internet'), null)`);
  const job = ctx('G.state.flags.housing') === 'rent';
  eraState({ turn: 5 });
  ctx(`signT5(T5_JOBS.find((j) => j.id === 'grad'), SECTORS.find((x) => x.id === 'internet'), null)`);
  return job && ctx('G.state.flags.housing') === 'dorm';
})());
check('V20-03c abroad -> overseas', (() => {
  eraState({ turn: 5 });
  ctx(`confirmAbroadFunding('loan')`);
  return ctx('G.state.flags.housing') === 'overseas' && ctx('housingDisplay(G.state)') === '海外住宿';
})());
check('V20-03d ev-rent minTurn 5 + housing gate', (() => {
  const ev = ctx(`YEAR_EVENTS.find((e) => e.id === 'ev-rent')`);
  const minOk = ev.minTurn === 5 && ev.requires && ev.requires.housing === 'rent';
  eraState({ turn: 5 }); ctx('G.state.flags.housing = "dorm";');
  const dormBlocked = ctx(`meetsRequires({ housing: 'rent' }, G.state)`) === false;
  ctx('G.state.flags.housing = "rent";');
  return minOk && dormBlocked && ctx(`meetsRequires({ housing: 'rent' }, G.state)`) === true;
})());
check('V20-03e migration whitelist + idempotent note', (() => {
  // 旧存档：T4、在读、未签 B、housing rent、无迁移标记。
  eraState({ turn: 4, attrs: { money: 5 } });
  ctx(`G.state.flags.housing = 'rent'; G.state.yearlyLog = ['T1 开局'];`);
  ctx('migrateSave(G.state)');
  const once = ctx('G.state.flags.housing') === 'dorm' && ctx('G.state.flags.rentMigrationDone') === true
    && ctx('G.state.yearlyLog.length') === 2
    && ctx('G.state.yearlyLog[1].text') === 'T4 迁移：住房状态由租房恢复为宿舍（旧存档房东事件已结算，不追溯）。';
  ctx('migrateSave(G.state)');
  const twice = ctx('G.state.yearlyLog.length') === 2;
  // 不合格：已签 B。
  eraState({ turn: 4 }); ctx(`G.state.flags.housing = 'rent'; G.state.commitments.B = { text: '大厂', signedAt: 'T5' }; G.state.yearlyLog = ['T1'];`);
  ctx('migrateSave(G.state)');
  const signed = ctx('G.state.flags.housing') === 'rent' && ctx('G.state.yearlyLog.length') === 1 && !ctx('G.state.flags.rentMigrationDone');
  // 不合格：出国。
  eraState({ turn: 4 }); ctx(`G.state.flags.housing = 'rent'; G.state.flags.abroad = { funding: 'loan' }; G.state.yearlyLog = ['T1'];`);
  ctx('migrateSave(G.state)');
  const abroad = ctx('G.state.flags.housing') === 'rent' && ctx('G.state.yearlyLog.length') === 1;
  return once && twice && signed && abroad;
})());
check('V20-03f gap display five paths', (() => {
  const disp = (setup) => { eraState({ turn: 7 }); ctx(setup); return ctx('housingDisplay(G.state)'); };
  const a = disp(`G.state.flags.housing = 'dorm';`); // 本科毕业待业，上一住房 dorm
  const b = (() => { eraState({ turn: 5 }); ctx(`G.state.flags.clinicalPath = true; G.state.flags.housing = 'dorm';`); return ctx('housingDisplay(G.state)'); })();
  const c1 = (() => { eraState({ turn: 5 }); ctx(`G.state.flags.gradSchool = true; G.state.flags.housing = 'dorm';`); return ctx('housingDisplay(G.state)'); })();
  const c2 = (() => { eraState({ turn: 6 }); ctx(`G.state.flags.gradSchool = true; G.state.flags.housing = 'dorm';`); return ctx('housingDisplay(G.state)'); })();
  const d1 = disp(`G.state.flags.housing = 'rent';`); // 毕业待业，上一住房 rent
  const e = (() => { eraState({ turn: 6 }); ctx(`G.state.flags.abroad = { funding: 'loan' }; G.state.flags.housing = 'overseas';`); return ctx('housingDisplay(G.state)'); })();
  return a === '暂住家里' && b === '宿舍' && c1 === '宿舍' && c2 === '宿舍' && d1 === '继续租房' && e === '海外住宿';
})(), 'a=' + (() => { eraState({ turn: 7 }); ctx(`G.state.flags.housing = 'dorm';`); return ctx('housingDisplay(G.state)'); })());
check('V20-03g overseas is not domestic dorm, no ev-rent', (() => {
  eraState({ turn: 6 });
  ctx(`G.state.flags.abroad = { funding: 'loan' }; G.state.flags.housing = 'overseas';`);
  return ctx(`meetsRequires({ housing: 'rent' }, G.state)`) === false
    && ctx(`meetsRequires({ housing: 'dorm' }, G.state)`) === false
    && ctx('housingDisplay(G.state)') === '海外住宿';
})());
check('V20-03h P0-C migrated then signed -> rent -> ev-rent fires', (() => {
  eraState({ turn: 4 });
  ctx(`G.state.flags.housing = 'rent'; G.state.yearlyLog = [];`);
  ctx('migrateSave(G.state)');
  ctx('G.state.turn = 5;');
  const noRent = ctx(`meetsRequires({ housing: 'rent' }, G.state)`) === false;
  ctx(`signT5(T5_JOBS.find((j) => j.id === 'bigtech'), SECTORS.find((x) => x.id === 'internet'), null)`);
  return noRent && ctx('G.state.flags.housing') === 'rent' && ctx(`meetsRequires({ housing: 'rent' }, G.state)`) === true;
})());
check('V20-03i Q7 moved-out grad shows rent', (() => {
  eraState({ turn: 6 });
  ctx(`G.state.flags.gradSchool = true; G.state.flags.housing = 'rent';`);
  return ctx('housingDisplay(G.state)') === '租房';
})());

// ---------- D: §4 家庭支持 ----------
// P0-1：代码权重表与文档表逐项一致（静态比对）+ 模拟 5/93 ± 3pp + NPD 只在 hard。
check('V20-04a econ tiers sum 100', (() => {
  const t = ctx('FAMILY_ECON_TIERS');
  const w = ctx('FAMILY_ECON_WEIGHTS');
  const weight = (tier) => t.find((x) => x.tier === tier).weight;
  return weight('E0') === 20 && weight('E1') === 32 && weight('E2') === 30 && weight('E3') === 13 && weight('E4') === 5
    && (weight('E0') + weight('E1') + weight('E2') + weight('E3') + weight('E4')) === 100
    && w.E0 === 20 && w.E1 === 32 && w.E2 === 30 && w.E3 === 13 && w.E4 === 5;
})());
check('V20-04b P0-1 origin weights static + sim', (() => {
  const f = ctx('FAMILIES');
  const tableOk = f.model.weight === 5 && f.absentFather.weight === 30 && f.absentMother.weight === 30
    && f.absentBoth.weight === 20 && f.orphan.weight === 8 && f.npd.weight === 7 && f.npd.hardOnly === true;
  let modelN = 0; let npdN = 0; const N = 2000;
  for (let s = 1; s <= N; s++) {
    const k = ctx(`rollOrigin(makeRng(${s}), 'normal').familyKey`);
    if (k === 'model') modelN++;
    if (k === 'npd') npdN++;
  }
  const rate = modelN / N; // 文档：5/93 ≈ 0.0538
  let npdHard = 0;
  for (let s = 1; s <= 200; s++) { if (ctx(`rollOrigin(makeRng(${s}), 'hard').familyKey`) === 'npd') npdHard++; }
  return tableOk && npdN === 0 && Math.abs(rate - 5 / 93) < 0.03 && npdHard > 0;
})(), 'model rate should be ~0.0538');
// P0-2：同一局 T2 与 T9 supportCash 相等（断亲除外）；断亲读 0 走同一分支。
check('V20-04c P0-2 supportCash constant', (() => {
  eraState({ familyKey: 'model', econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2' } });
  ctx('G.state.turn = 2;');
  const t2 = ctx('supportCashFor(G.state)');
  ctx('G.state.turn = 9;');
  const t9 = ctx('supportCashFor(G.state)');
  ctx('G.state.flags.estranged = true;');
  const estr = ctx('supportCashFor(G.state)');
  return t2 === 18 && t9 === 18 && estr === 0 && ctx('supportCash({ cash: 20 }, "model", true)') === 0;
})());
// P0-H：常驻行拆成两项；<2 按实际值；<1 显示“不适用”；断亲显示已断亲。
check('V20-04d P0-H standing line split', (() => {
  eraState({ turn: 2, familyKey: 'model', econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2 · 8–30万' } });
  const a = ctx('familySupportLineHtml(G.state)');
  eraState({ turn: 2, familyKey: 'orphan', econ: { tier: 'E1', cash: 5, min: 2, max: 8, label: 'E1 · 2–8万' } });
  const b = ctx('familySupportLineHtml(G.state)'); // 5×0.5×0.6 = 1.5
  eraState({ turn: 2, familyKey: 'orphan', econ: { tier: 'E0', cash: 1, min: 0, max: 2, label: 'E0 · 0–2万' } });
  const c = ctx('familySupportLineHtml(G.state)'); // 1×0.5×0.6 = 0.3
  eraState({ turn: 2, familyKey: 'model', econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2' } });
  ctx('G.state.flags.estranged = true;');
  const d = ctx('familySupportLineHtml(G.state)');
  return a.includes('E2 · 8–30万') && a.includes('一次性打钱：约 2 万元（单次，需满足条件）')
    && b.includes('一次性打钱：约 1.5 万元') && c.includes('一次性打钱：不适用')
    && d.includes('已断亲：家里不再兜底') && !a.includes('初始支持能力参考');
})());
// T9 借钱选项显 cap；断亲 cap 0。
check('V20-04e T9 borrow cap note + estranged 0', (() => {
  t9State({ attrs: { money: 0.5, health: 70, skill: 70, express: 50, network: 60, influence: 20, stress: 20, debt: 0, family: 0 } });
  const opts = ctx('sliceBorrowOptions(G.state)');
  const a = opts[0].text === '跟家里借 2.3 万' && opts.capNote === '按当前家庭关系和本局规则，这次最多可以借到 2.3 万元。'; // min(4, 2.5)×0.9 = 2.25，四舍五入到 1 位小数 = 2.3
  ctx('G.state.flags.estranged = true;');
  const opts2 = ctx('sliceBorrowOptions(G.state)');
  return a && opts2.length === 1 && opts2[0].text === '不借，自己扛'
    && opts2.capNote === '按当前家庭关系和本局规则，这次最多可以借到 0 万元。';
})(), 'cap=' + (() => { t9State({ attrs: { money: 0.5, health: 70, skill: 70, express: 50, network: 60, influence: 20, stress: 20, debt: 0, family: 0 } }); return ctx('sliceBorrowOptions(G.state)')[0].text; })());
// 打钱事件：种子年固定（seed 12345 → T3），接受 +2 万、家庭线 +1，拒绝无变化，均不重发。
check('V20-04f family gift event accept/decline', (() => {
  eraState({ birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 0 } });
  const seedOk = ctx('familyGiftTurn(12345)') === 3;
  ctx('startYear(3)');
  const cardShown = screenHtml().includes('家里打钱') && screenHtml().includes('接受：现金+2万元，家庭线+1。');
  click('gift-accept');
  const accepted = money() === 7 && ctx('G.state.attrs.family') === 1 && ctx('G.state.flags.familyGiftStatus') === 'accepted';
  ctx('startYear(3)');
  const noReshow = !screenHtml().includes('data-act="gift-accept"'); // 结算卡会提及“家里打钱”，只查决策按钮是否重现
  eraState({ birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 0 } });
  ctx('startYear(3)');
  click('gift-decline');
  const declined = money() === 5 && ctx('G.state.attrs.family') === 0 && ctx('G.state.flags.familyGiftStatus') === 'declined';
  ctx('startYear(3)');
  return seedOk && cardShown && accepted && noReshow && declined && !screenHtml().includes('data-act="gift-accept"');
})(), 'screen=' + screenHtml().slice(0, 120));
// Q1：NPD+E4 接受 → 现金 +2、家庭线 −1，卡面预告在先；拒绝不变；非 E4 不触发；断亲不触发。
check('V20-04g Q1 NPD+E4 -1', (() => {
  eraState({ familyKey: 'npd', econ: { tier: 'E4', cash: 150, min: 100, max: 300, label: 'E4 · 100–300万' }, birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 2 } });
  ctx('startYear(3)');
  const cardOk = screenHtml().includes('家里愿意拿出一笔钱，但这份支持附带要求。你知道，收下它不代表关系会变得更轻松。')
    && screenHtml().includes('接受：现金+2万元，家庭线−1。')
    && screenHtml().includes('拒绝：不收这笔钱，家庭线不变。');
  click('gift-accept');
  const accepted = money() === 7 && ctx('G.state.attrs.family') === 1;
  eraState({ familyKey: 'npd', econ: { tier: 'E4', cash: 150, min: 100, max: 300, label: 'E4' }, birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 2 } });
  ctx('startYear(3)');
  click('gift-decline');
  const declined = money() === 5 && ctx('G.state.attrs.family') === 2;
  eraState({ familyKey: 'npd', econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2' }, birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 0 } });
  ctx('startYear(3)');
  const noE2 = !screenHtml().includes('家里打钱');
  eraState({ familyKey: 'npd', econ: { tier: 'E4', cash: 150, min: 100, max: 300, label: 'E4' }, birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 2 } });
  ctx('G.state.flags.estranged = true;');
  ctx('startYear(3)');
  const noEstr = !screenHtml().includes('家里打钱');
  return cardOk && accepted && declined && noE2 && noEstr;
})());
// P0-B：接受 NPD 支持后 famCap 不变；家庭线 1→0 时 home 指标 OR 门行为。
check('V20-04h P0-B famCap unchanged, home OR-gate', (() => {
  eraState({ familyKey: 'npd', econ: { tier: 'E4', cash: 150, min: 100, max: 300, label: 'E4' }, birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 0.5, stress: 20, health: 85, family: 2, network: 0 } });
  const capBefore = ctx('sliceBorrowOptions(G.state)')[0].text;
  ctx('startYear(3)');
  click('gift-accept'); // family 2 -> 1，money 0.5 -> 2.5（缺口变了，cap 的钱口径也变）
  ctx('G.state.attrs.money = 0.5;'); // 把现金拨回原值，只隔离家庭线的影响
  const capAfter = ctx('sliceBorrowOptions(G.state)')[0].text;
  // home 指标 OR 门：family 1 -> 0 掉分，network >= 50 补回。
  ctx(`G.state.obsessions = ['home']; G.state.attrs.money = 5; G.state.attrs.debt = 0; G.state.flags.housing = 'rent'; G.state.attrs.network = 0; G.state.attrs.family = 1;`);
  const per1 = ctx('obsessionScore(G.state).per.home');
  ctx('G.state.attrs.family = 0;');
  const per0 = ctx('obsessionScore(G.state).per.home');
  ctx('G.state.attrs.network = 50;');
  const perNet = ctx('obsessionScore(G.state).per.home');
  return capBefore === capAfter && per1 === 3 && per0 === 2 && perNet === 3;
})(), 'cap=' + (() => { eraState({ familyKey: 'npd', econ: { tier: 'E4', cash: 150, min: 100, max: 300, label: 'E4' }, turn: 2, attrs: { money: 0.5 } }); return ctx('sliceBorrowOptions(G.state)')[0].text; })());

// ---------- E: §5 OSS 变现 ----------
check('V20-05a OSS tiers + max', (() => {
  return ctx('ossTierFor(49)') === 0 && ctx('ossTierFor(50)') === 1 && ctx('ossTierFor(79)') === 1 && ctx('ossTierFor(80)') === 2
    && ctx('ossTierIncome(1).total') === 2 && ctx('ossTierIncome(1).consulting') === 2 && ctx('ossTierIncome(1).sponsorship') === 0
    && ctx('ossTierIncome(2).total') === 4 && ctx('ossTierIncome(2).sponsorship') === 2 && ctx('ossTierIncome(2).consulting') === 2
    && ctx('ossMaxTopUp(2, 4)') === 2 && ctx('ossMaxTopUp(2, 1)') === 0 && ctx('ossMaxTopUp(2, 0)') === 0 && ctx('ossMaxTopUp(0, 4)') === 4
    && ctx(`ossIncomeKindWord('opensrc')`).includes('赞助') && ctx(`ossIncomeKindWord('content')`).includes('稿酬') && ctx(`ossIncomeKindWord('community')`).includes('合作');
})());
// 先达标、后做项目才出现机会卡；机会卡在当前影响力档位。
check('V20-05b OSS offer needs project record', (() => {
  eraState({ turn: 2, attrs: { influence: 55, money: 5, stress: 20 } });
  ctx('startYear(2); G.state.flags.ossCount = 0;');
  const before = ctx('ossOfferHtml(G.state)') === '';
  ctx(`applyAction('opensrc')`);
  const after = ctx('ossOfferHtml(G.state)').includes('变现机会');
  return before && after && ctx('G.state.flags.ossCount') === 1;
})());
// 建源不补发，下一结算点起按年付；种子年打钱卡在 OSS 之后（P0-D 序）。
check('V20-05c OSS establish, no retro pay, income next year', (() => {
  eraState({ birthYear: 1992, examYear: 2010, turn: 2, attrs: { influence: 55, money: 5, stress: 20 } });
  ctx('startYear(2);');
  ctx(`applyAction('opensrc')`);
  const m0 = money();
  click('oss-offer-accept', 'opensrc');
  const established = ctx('G.state.flags.ossIncome.tier') === 1 && ctx('G.state.flags.ossIncome.baseKind') === 'opensrc' && money() === m0;
  ctx('startYear(3)'); // ④ 发 OSS +2（卡面是打钱卡，钱已到账）
  const paid = money() === m0 + 2 && ctx('G.state.flags.annualMoneyLines[3].join(" ")').includes('开源变现');
  click('gift-accept'); // 打钱卡接受，继续进 T3
  return established && paid;
})(), 'money=' + money());
check('V20-05d OSS upgrade to tier 2', (() => {
  eraState({ birthYear: 1992, examYear: 2010, turn: 3, attrs: { influence: 80, money: 5, stress: 20 } });
  ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: { 3: { sponsorship: 0, consulting: 2, total: 2, paused: false, reasons: [] } } }; G.state.flags.annualMoneyTurn = 3;`);
  ctx('startYear(4)'); // T4 无打钱卡（giftTurn=3），年屏出升级卡
  const offered = screenHtml().includes('升级') && ctx('ossUpgradeHtml(G.state)').includes('升级');
  click('oss-upgrade-accept');
  const upgraded = ctx('G.state.flags.ossIncome.tier') === 2;
  const mBefore = money();
  ctx('startYear(5)'); // T5 特殊年：结算仍跑，+4
  // 断言付讫记录与结算行（不直接断言最终现金：H9 随机事件“修车花掉 1 万”
  // 可能在进 T5 时再扣 1 万，属 v1.4.3 已有随机事件，与 OSS 无关）。
  const paid5 = ctx('G.state.flags.ossIncome.paid[5]');
  const lines5 = ctx('G.state.flags.annualMoneyLines[5]');
  return offered && upgraded && paid5 && paid5.total === 4 && lines5.join(' ').includes('+4 万')
    && (money() === mBefore + 4 || money() === mBefore + 3);
})(), 'money=' + money() + ' paid5=' + JSON.stringify(ctx('G.state.flags.ossIncome && G.state.flags.ossIncome.paid[5]')));
// 档位跟随当前影响力；<50 暂停（源保留）；回 80 恢复 +4。
check('V20-05e OSS tier follows current influence', (() => {
  eraState({ turn: 7, attrs: { influence: 85 } });
  ctx(`G.state.flags.ossIncome = { tier: 2, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {} };`);
  const hi = ctx('ossIncomeForYear(G.state, 7)');
  ctx('G.state.attrs.influence = 60;');
  const mid = ctx('ossIncomeForYear(G.state, 7)');
  ctx('G.state.attrs.influence = 40;');
  const low = ctx('ossIncomeForYear(G.state, 7)');
  ctx('G.state.attrs.influence = 85;');
  const back = ctx('ossIncomeForYear(G.state, 7)');
  return hi.total === 4 && mid.total === 2 && low.total === 0 && low.paused === true && low.reasons.includes('influence') && back.total === 4;
})());
// 维护封存：T7 无动作 → 1；T8 → 2；T9 无入口 → 2；T10 → 3，T11 起暂停；
// 特殊年也封存；重复封存不重计；T11 恢复动作后清零。
check('V20-05f OSS maintenance seal T7-T11 example', (() => {
  eraState({ turn: 6, attrs: { influence: 60 } });
  ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 6, lastActiveTurn: 6, idleActionableYears: 0, paid: {} };
    G.state.flags.actionableYears = { 6: true, 7: true, 8: true, 9: false, 10: true, 11: true };
    G.state.flags.ossActionTurns = { 6: true };`);
  ctx('sealOssMaintenance(G.state, 7)');
  const s6 = ctx('G.state.flags.ossIdleActionableYears') === 0;
  ctx('sealOssMaintenance(G.state, 8)');
  const s7 = ctx('G.state.flags.ossIdleActionableYears') === 1 && ctx('ossIncomeForYear(G.state, 8).paused') === false;
  ctx('sealOssMaintenance(G.state, 9)');
  const s8 = ctx('G.state.flags.ossIdleActionableYears') === 2;
  ctx('sealOssMaintenance(G.state, 10)');
  const s9 = ctx('G.state.flags.ossIdleActionableYears') === 2 && ctx('G.state.flags.ossMaintenanceSettledTurn') === 9;
  ctx('sealOssMaintenance(G.state, 11)');
  const s10 = ctx('G.state.flags.ossIdleActionableYears') === 3 && ctx('ossIncomeForYear(G.state, 11).paused') === true
    && ctx('ossIncomeForYear(G.state, 11).reasons').includes('idle');
  const again = ctx('sealOssMaintenance(G.state, 11)');
  const idem = again.already === true && ctx('G.state.flags.ossIdleActionableYears') === 3;
  ctx('G.state.flags.ossActionTurns[11] = true;');
  ctx('sealOssMaintenance(G.state, 12)');
  const resume = ctx('G.state.flags.ossIdleActionableYears') === 0 && ctx('ossIncomeForYear(G.state, 12).paused') === false;
  return s6 && s7 && s8 && s9 && s10 && idem && resume;
})(), 'idle=' + ctx('G.state.flags.ossIdleActionableYears'));
// 两暂停原因独立并列。
check('V20-05g OSS pause reasons independent', (() => {
  eraState({ turn: 7, attrs: { influence: 40 } });
  ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, paid: {} };
    G.state.flags.ossIdleActionableYears = 3;`);
  const r = ctx('ossIncomeForYear(G.state, 7)');
  return r.paused === true && r.reasons.includes('influence') && r.reasons.includes('idle') && r.total === 0;
})());
// max 规则：同项目同种同年取高，后建补差；双向绑定结果一致；不同项目不补；
// 创业关闭后 OSS 恢复全额；不可拆分走先建渠道、不重复结算。
check('V20-05h OSS max top-up both orders + close + unsplittable', (() => {
  const mk = (projectId, arch, status) => ctx(`G.state.ventures = [{ id: 'v1', projectId: '${projectId}', name: 'AI 助手', archetype: '${arch}', status: '${status}', stage: 1, createdTurn: 2 }];
    G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, projectId: '${projectId}', incomeChannel: 'oss-first', paid: { 7: { sponsorship: 0, consulting: 2, total: 2, paused: false, reasons: [] } } };`);
  // OSS 先建：ai-tool 实际到账 3，OSS 咨询已付 2 → 补差 1。
  eraState({ turn: 7, attrs: { money: 10 } }); mk('p1', 'ai-tool', 'running');
  const lines1 = ctx('ossTopUpForVentures(G.state, 7)');
  const a = money() === 11 && lines1.length === 1 && lines1[0].includes('补差额 1 万');
  // 创业先建（venture-first 绑定）→ 同样补差 1。
  eraState({ turn: 7, attrs: { money: 10 } }); mk('p1', 'ai-tool', 'running');
  ctx(`G.state.flags.ossIncome.incomeChannel = 'venture-first';`);
  const lines2 = ctx('ossTopUpForVentures(G.state, 7)');
  const b = money() === 11 && lines2.length === 1 && lines2[0].includes('补差额 1 万');
  // 不同项目 → 不补。
  eraState({ turn: 7, attrs: { money: 10 } }); mk('p1', 'ai-tool', 'running');
  ctx(`G.state.ventures[0].projectId = 'other';`);
  const lines3 = ctx('ossTopUpForVentures(G.state, 7)');
  const c = money() === 10 && lines3.length === 0;
  // 实际到账 ≤ 已付 → 不补（content 实际 2，OSS 赞助 tier2 已付 2）。
  eraState({ turn: 7, attrs: { money: 10 } });
  ctx(`G.state.ventures = [{ id: 'v1', projectId: 'p1', name: '内容号', archetype: 'content', status: 'running', stage: 1, createdTurn: 2 }];
    G.state.flags.ossIncome = { tier: 2, source: 'x', baseKind: 'content', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, projectId: 'p1', incomeChannel: 'oss-first', paid: { 7: { sponsorship: 2, consulting: 2, total: 4, paused: false, reasons: [] } } };`);
  const lines4 = ctx('ossTopUpForVentures(G.state, 7)');
  const d = money() === 10 && lines4.length === 0;
  // 创业关闭 → 不补；下一年 OSS 恢复全额（无创业可补差）。
  eraState({ turn: 7, attrs: { money: 10, influence: 60 } }); mk('p1', 'ai-tool', 'closed');
  const lines5 = ctx('ossTopUpForVentures(G.state, 7)');
  const e = money() === 10 && lines5.length === 0 && ctx('ossIncomeForYear(G.state, 8).total') === 2;
  // 不可拆分（电商）→ 先建渠道结算，不重复付。
  eraState({ turn: 7, attrs: { money: 10 } }); mk('p1', 'ecommerce', 'running');
  const lines6 = ctx('ossTopUpForVentures(G.state, 7)');
  const f = money() === 10 && lines6.length === 1 && lines6[0].includes('暂按先建立渠道计算');
  return a && b && c && d && e && f;
})(), 'money=' + money());
// 创业绑定：改名不改 projectId；先建渠道警告文案。
check('V20-05i OSS bind + rename + warning', (() => {
  eraState({ turn: 7 });
  ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, projectId: 'proj-1', incomeChannel: 'oss-first', paid: {} };`);
  const w = ctx(`ossOverlapWarningFor(G.state, 'ai-tool')`);
  const warnOk = w && w.includes('当前无法独立核算两条业务的重叠收益。为防止重复结算，同源收益暂按先建立渠道计算；后续业务可能产生的额外收益不会自动叠加。');
  ctx(`G.state.ventures = [{ id: 'v1', projectId: 'proj-1', name: '旧名', archetype: 'ai-tool', status: 'running', stage: 1, createdTurn: 2 }];`);
  ctx(`G.state.ventures[0].name = '新名';`);
  const sameId = ctx('G.state.ventures[0].projectId') === 'proj-1';
  return warnOk && sameId;
})());

// ---------- F: §6 AI 订阅 / 外网 ----------
check('V20-06a internet copy rewrites', (() => {
const plot = ctx(`HIDDEN_PLOTS.find((p) => p.id === 'internet')`);
const a = plot.desc.includes('AI 助手选项') && plot.desc.includes('2023 年起可用') &&!plot.desc.includes('信息渠道：外网');
eraState({ turn: 2, attrs: { money: 5}});
ctx(`G.state.flags.hiddenPlots = { internet: { unlocked: true}};`);
const unlocked = ctx('hiddenPlotHtml(G.state)');
const b = unlocked.includes('工具渠道') &&!unlocked.includes('墙外的信息是另一条线');
const chans = ctx('infoChannelsHtml(G.state)');
return a && b &&!chans.includes('外网');
})());
check('V20-06b AI era gate by birth year', (() => {
const open = (by, t) => { eraState({ birthYear: by, examYear: by + 18, turn: t}); return ctx(`aiSubEraOpen(G.state, ${t})`) && ctx(`gameYearForTurn(G.state, ${t})`) >= 2023;};
eraState({ birthYear: 1992, examYear: 2010, turn: 13});
const a = ctx('aiSubEraOpen(G.state, 13)') === false && ctx('gameYearForTurn(G.state, 13)') === 2022;
eraState({ birthYear: 1992, examYear: 2010, turn: 14});
const b = ctx('aiSubEraOpen(G.state, 14)') === true && ctx('gameYearForTurn(G.state, 14)') === 2023;
eraState({ birthYear: 2004, examYear: 2022, turn: 1});
const c = ctx('aiSubEraOpen(G.state, 1)') === false; // 2022 过渡年不开放
eraState({ birthYear: 2004, examYear: 2022, turn: 2});
const d = ctx('aiSubEraOpen(G.state, 2)') === true;
eraState({ birthYear: 2008, examYear: 2026, turn: 1});
const e = ctx('aiSubEraOpen(G.state, 1)') === true;
return a && b && c && d && e && open(1992, 14) && open(2008, 1);
})());
check('V20-06c subscribe + study +20% by k', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 5, skill: 20, stress: 20}});
ctx('startYear(2); G.state.flags.majorK = 1.0;');
const ok = ctx('aiSubscribe(G.state)') === true;
const a = ok && money() === 4.5 && ctx('G.state.flags.aiSub.paidForTurn') === 2 && ctx('G.state.flags.aiSub.benefitValidTurn') === 2 && ctx('G.state.flags.aiSub.autoRenew') === true;
ctx(`applyAction('study')`);
const b = ctx('G.state.attrs.skill') === 26; // 20 + 5×1.0×1.2 = 26.0
ctx('G.state.flags.majorK = 0.65;');
ctx(`applyAction('study')`);
const c = Math.abs(ctx('G.state.attrs.skill') - 29.9) < 1e-9; // +3.9（浮点容差）
ctx('G.state.flags.majorK = 1.3;');
ctx(`applyAction('study')`);
return a && b && c && Math.abs(ctx('G.state.attrs.skill') - 37.7) < 1e-9; // +7.8
})(), 'skill=' + ctx('G.state.attrs.skill'));
check('V20-06d cert 600h single x1.2, unsubscribed 500', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 5}});
ctx('G.state.flags.majorK = 1.3;');
const base = ctx('certHoursPerAp(G.state)') === 500;
ctx('aiSubscribe(G.state)');
const sub = ctx('certHoursPerAp(G.state)') === 600;
const single = ctx('certEffectiveHours(600, 1.3)') === 780; // 600×1.3，只乘一次（不是 936）
ctx(`certStudy(G.state, 'cet4')`);
const hours = ctx('G.state.flags.certHours.cet4') === 780;
const html = ctx('certHtml(G.state)');
return base && sub && single && hours && html.includes('已订阅 AI 助手：考证学习 1 AP = 600 小时。') && html.includes('1 AP = 600 小时 × 天赋 1.3');
})(), 'certHours=' + ctx('G.state.flags.certHours && G.state.flags.certHours.cet4'));
// P0-F：订阅后才执行的行动才有加成，已执行的不补算。
check('V20-06e P0-F no retroactive bonus', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 5, skill: 20, stress: 20}});
ctx('startYear(2); G.state.flags.majorK = 1.0;');
ctx(`applyAction('study')`); // 未订阅：+5
ctx('aiSubscribe(G.state)');
ctx(`applyAction('study')`); // 已订阅：+6
return ctx('G.state.attrs.skill') === 31;
})());
// 续费：有钱续、无钱不扣不给权益但保留授权、可手动重订；取消只停下一年。
check('V20-06f renewal lifecycle', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 5, stress: 20}});
ctx('G.state.flags.learningYears = { 2: true, 3: true, 4: true};');
ctx('aiSubscribe(G.state)');
ctx('G.state.turn = 3;');
const r1 = ctx('aiSubRenew(G.state, 3)');
const a = r1.charged === true && money() === 4 && ctx('G.state.flags.aiSub.paidForTurn') === 3;
ctx('G.state.attrs.money = 0.2; G.state.turn = 4;');
const r2 = ctx('aiSubRenew(G.state, 4)');
const b = r2.charged === false && r2.failed === true && money() === 0.2
&& ctx('G.state.flags.aiSub.autoRenew') === true // 授权保留（r5 规则 3；r4 的 autoRenew=false 已废止）
&& ctx('G.state.flags.aiRenewNotice.turn') === 4;
ctx('G.state.attrs.money = 1.0;');
const top = ctx('aiSubscribe(G.state)') === true; // 手动重订
const c = top && money() === 0.5 && ctx('G.state.flags.aiSub.benefitValidTurn') === 4;
ctx('aiCancel(G.state)');
const d = ctx('G.state.flags.aiSub.autoRenew') === false && ctx('G.state.flags.aiSub.benefitValidTurn') === 4; // 本年权益保留
ctx('G.state.turn = 5; G.state.flags.learningYears[5] = true;');
const r3 = ctx('aiSubRenew(G.state, 5)');
return a && b && c && d && r3.charged === false && ctx('G.state.flags.aiSub.benefitValidTurn') === 4;
})(), 'money=' + money());
// 可用性门禁：特殊年不扣费、只登记下一可用年；T18 仅状态展示、授权失效。
check('V20-06g availability gate + T18 endgame', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 5, attrs: { money: 5, stress: 20}});
ctx('G.state.flags.enteredTurns = { 5: true};');
const html5 = ctx('aiToolsHtml(G.state)');
const a = html5.includes('<details') && html5.includes('启用下一可用学习年度的订阅') &&!html5.includes('订阅（0.5 万/年）');
ctx('aiEnableNext(G.state)');
const b = ctx('G.state.flags.aiSub.pendingNextAvailable') === true && money() === 5;
ctx('G.state.turn = 7; G.state.flags.learningYears = { 7: true};');
const r = ctx('aiSubRenew(G.state, 7)');
const c = r.charged === true && money() === 4.5 && ctx('G.state.flags.aiSub.benefitValidTurn') === 7;
ctx('G.state.turn = 18; G.state.flags.learningYears = {}; G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: false, pendingNextAvailable: true};');
const r18 = ctx('aiSubRenew(G.state, 18)');
const d = r18.lapsed === true && ctx('G.state.flags.aiSub.pendingNextAvailable') === false;
const html18 = ctx('aiToolsHtml(G.state)');
const e = html18.includes('订阅卡仅作状态展示') &&!html18.includes('启用下一可用学习年度') &&!html18.includes('订阅（0.5 万/年）');
const noEnable = ctx('aiEnableNext(G.state)') === false;
return a && b && c && d && e && noEnable;
})());
// 双授权：autoRenew + pendingNextAvailable 同时为真，一年最多扣一次 0.5 万。
check('V20-06h dual authorization at most one charge', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 3, attrs: { money: 5}});
ctx(`G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: true}; G.state.flags.learningYears = { 3: true};`);
const r = ctx('aiSubRenew(G.state, 3)');
return r.charged === true && money() === 4.5 && ctx('G.state.flags.aiSub.pendingNextAvailable') === false;
})());
// P1-D：本年行动已执行完才订阅 → 提示 + 设 autoRenew（不扣费、不新字段）。
check('V20-06i P1-D subscribe after actions', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 5, stress: 20}});
ctx('startYear(2); G.state.ap = 0; G.state.flags.learningYears = { 2: true};');
const html = ctx('aiToolsHtml(G.state)');
const a = html.includes('本年已无可执行行动，加成从下一年开始') && html.includes('开启下一年自动续费');
click('ai-enable-next');
return a && ctx('G.state.flags.aiSub.autoRenew') === true && ctx('G.state.flags.aiSub.pendingNextAvailable') === false && money() === 5;
})());
// 特殊年订阅入口可达（折叠条目）：T5/T6/T12/T14/T16/T18 + T9 切片屏。
check('V20-06j special-year AI entry reachable', (() => {
const hasEntry = (t) => { eraState({ birthYear: 2008, examYear: 2026, turn: t - 1, attrs: { money: 5, stress: 20}}); ctx(`startYear(${t})`); click('cg-continue'); return screenHtml().includes('<details') && screenHtml().includes('AI 助手');};
const a = hasEntry(5) && hasEntry(6) && hasEntry(12) && hasEntry(14) && hasEntry(16) && hasEntry(18);
// T9 切片屏：t9State + enterSlice 渲染的决策屏含折叠 AI 入口。
t9State({ attrs: { money: 5, health: 70, skill: 70, express: 50, network: 60, influence: 20, stress: 20, debt: 0, family: 0}});
ctx(`G.state.flags.era = { birthYear: 2008, examYear: 2026}; G.state.flags.hiddenPlots = { internet: { unlocked: true}};`);
ctx('enterSlice()');
click('cg-continue'); // v1.5.0：C2 全屏 CG，点按继续进切片第 1 个决定
const b = screenHtml().includes('AI 助手');
return a && b;
})());

// ---------- G: §7 交叉影响 + §9 模拟 ----------
check('V20-07a medical vs subscription price straddle', (() => {
return actFx('health').cash === -0.2 && ctx('AI_SUB_PRICE') === 0.5
&& Math.round(0.2 * 2 * 10) / 10 === 0.4 && 0.4 < 0.5 && 0.5 < 0.6 && Math.round(0.2 * 3 * 10) / 10 === 0.6; // 0.2*3 浮点为 0.6000000000000001，须取整
})());
// 孤儿/非孤儿 E 档反转（r8.1 修正版）：2011 贷款 0.6 万——E0（supportCash<1）
// 孤儿占优（0.6 vs 不触发的 0）、E1 以上转劣；2024 贷款 2 万——E0/E1
// 孤儿占优、E3/E4 孤儿劣（T9 可借额度远大于 2 万）。
check('V20-07b orphan/non-orphan E-tier reversal (corrected)', (() => {
const loan2011 = ctx('loanAmountForYear(2011)') === 0.6;
const loan2024 = ctx('loanAmountForYear(2024)') === 2;
// 2011：E0 supportCash<1 → 打钱不触发（0），孤儿贷款 0.6 占优。
eraState({ familyKey: 'model', econ: { tier: 'E0', cash: 1, min: 0, max: 2, label: 'E0'}});
const e0NoGift = ctx('supportCashFor(G.state)') < 1 && ctx('step2CardFor(G.state, 3)') === null;
// 2011：E1 模范打钱 min(2, 4.5)=2 > 0.6，孤儿转劣。
eraState({ familyKey: 'model', econ: { tier: 'E1', cash: 5, min: 2, max: 8, label: 'E1'}});
const e1Gift = Math.min(2, ctx('supportCashFor(G.state)')) === 2;
// 2024：E3/E4 的 T9 可借额度 ≫ 2 万（E4 现金 150 → min(30, 缺口)×0.9）。
eraState({ familyKey: 'model', econ: { tier: 'E4', cash: 150, min: 100, max: 300, label: 'E4'}});
ctx('G.state.turn = 9; G.state.attrs.money = 0.5;');
const e4Cap = ctx('sliceBorrowOptions(G.state)')[0].text === '跟家里借 2.25 万' || ctx('sliceBorrowOptions(G.state)')[0].text.includes('借');
const e4CapNum = parseFloat(ctx('sliceBorrowOptions(G.state)')[0].text.replace(/[^0-9.]/g, ''));
return loan2011 && loan2024 && e0NoGift && e1Gift && e4Cap && e4CapNum > 2;
})());
// Debt 风险定价：连续 2 年稳 → Debt −1（稳是压力系统的目标态，借钱近乎免费）。
check('V20-07c debt risk pricing: 2 steady years -1', (() => {
freshState(); ctx('G.state.attrs.stress = 20; G.state.attrs.health = 80; G.state.attrs.debt = 2;');
settle(); settle();
return debt() === 1;
})());
// §9 模拟：学生年现金中位数（三档参考策略，200 局固定种子）。
// 满打工 29 万（>5 → 就医提到 0.3–0.4 万只作待定问题，本版 0.2 不动）；
// 典型 5 万（边界，两分支都不触发）；不打工 2 万。
check('V20-07d sim student-year median cash', (() => {
const median = (arr) => { arr.sort((a, b) => a - b); return arr[Math.floor(arr.length / 2)];};
const run = (work) => {
const ends = [];
for (let s = 1; s <= 200; s++) {
setupOrigin(s, 'normal');
for (let t = 2; t <= 4; t++) { ctx(`G.state.turn = ${t}; G.state.attrs.money += ${work};`); settle();}
ends.push(money());
}
return median(ends);
};
const maxW = run(9); // 3× 兼职
const typW = run(1); // 1× 加班
const noW = run(0); // 不打工
return maxW === 29 && typW === 5 && noW === 2;
})(), 'median(max/typ/none) should be 29/5/2');
// §9 模拟：分出身崩档率。P0-8 触发条件（孤儿组 > 其他组均值 +15pp 或
// >1.5 倍）写进本测试：两档参考策略下均未触发。
check('V20-07e sim break rates by origin (P0-8 trigger not fired)', (() => {
const rates = (relief) => {
const by = {};
for (let s = 1; s <= 300; s++) {
setupOrigin(s, 'normal');
const fam = ctx('G.state.origin.familyKey');
const r = fam === 'orphan'? relief.orphan: relief.other;
let broke = false;
for (let t = 2; t <= 16; t++) { ctx(`G.state.turn = ${t}; G.state.attrs.stress += 3 + 6 + (${r});`); settle(); if (stress() >= 70) broke = true;}
by[fam] = by[fam] || { n: 0, broke: 0};
by[fam].n++; if (broke) by[fam].broke++;
}
const out = {};
for (const k of Object.keys(by)) out[k] = by[k].broke / by[k].n;
return out;
};
const hard = rates({ other: 0, orphan: 0}); // 3× 生产性（+13/年）：全员崩
const mod = rates({ other: -10, orphan: -8}); // 2 生产性 + 陪家人/锻炼：全员不崩
const othersMean = (o) => { const ks = Object.keys(o).filter((k) => k!== 'orphan'); return ks.reduce((a, k) => a + o[k], 0) / ks.length;};
const trigger = (o) => (o.orphan > othersMean(o) + 0.15) || (othersMean(o) > 0 && o.orphan > othersMean(o) * 1.5);
return hard.orphan === 1 && othersMean(hard) === 1 &&!trigger(hard)
&& mod.orphan === 0 && othersMean(mod) === 0 &&!trigger(mod);
})());
// 孤儿缺口只见于轨迹：中等策略 2 年后孤儿压力 20、非孤儿 16（每年差 2）。
check('V20-07f orphan gap visible in trajectory only', (() => {
const traj = (famKey) => {
eraState({ familyKey: famKey, turn: 2, attrs: { stress: 20, health: 100}});
const relief = famKey === 'orphan'? -8: -10;
for (let y = 0; y < 2; y++) { ctx(`G.state.attrs.stress += 3 + 6 + (${relief});`); settle();}
return stress();
};
return traj('orphan') === 20 && traj('model') === 16;
})());
// §7 事后模拟：从不恢复仍在 T16 前崩；一直稳、从不锻炼，健康停在 85。
check('V20-07g never recover breaks before T16; steady stops at 85', (() => {
setupOrigin(12345, 'normal');
let breakTurn = null;
for (let t = 2; t <= 16; t++) { ctx(`G.state.turn = ${t}; G.state.attrs.stress += 18;`); settle(); if (breakTurn === null && stress() >= 70) breakTurn = t;}
const a = breakTurn === 4 && health() === 0;
setupOrigin(12345, 'normal');
ctx('G.state.attrs.health = 70; G.state.attrs.stress = 20;');
for (let t = 2; t <= 21; t++) { ctx(`G.state.turn = ${t}; G.state.attrs.stress = 20;`); settle();}
return a && health() === 85;
})(), 'breakTurn should be 4, health 85');
// P1-A：出生年份全部差异（AI 窗口 + 贷款额度）合计 >10pp 升 P0。
// 中等策略下 1992 与 2008 的 T16 通过率均为 1.0，差 0pp，未触发。
check('V20-07h sim birth-year combined difference (P1-A)', (() => {
const passRate = (by) => {
let pass = 0; const N = 200;
for (let s = 1; s <= N; s++) {
setupOrigin(s, 'normal');
ctx(`G.state.flags.era = { birthYear: ${by}, examYear: ${by + 18}};`);
const fam = ctx('G.state.origin.familyKey');
const giftTurn = ctx(`familyGiftTurn(${s})`);
const loanTurn = ctx(`orphanLoanTurn(${s})`);
const sup = ctx('supportCashFor(G.state)');
const relief = fam === 'orphan'? -8: -10;
for (let t = 2; t <= 16; t++) {
const gy = ctx(`gameYearForTurn(G.state, ${t})`);
ctx(`G.state.turn = ${t}; G.state.attrs.stress += 3 + 6 + (${relief});`);
ctx(`G.state.attrs.money += ${t <= 4? 1: 3};`);
if (fam!== 'orphan' && t === giftTurn && sup >= 1) ctx(`G.state.attrs.money += Math.min(2, ${sup});`);
if (fam === 'orphan' && t === loanTurn) ctx(`G.state.attrs.money += loanAmountForYear(${gy}); G.state.attrs.debt += 1;`);
if (gy >= 2023 && [2, 3, 4, 7, 8, 10, 11, 13, 15].indexOf(t)!== -1 && money() >= 0.5) ctx('G.state.attrs.money -= 0.5;');
settle();
}
if (health() >= 60 && money() >= 10 && debt() < 5) pass++;
}
return pass / N;
};
const r92 = passRate(1992);
const r08 = passRate(2008);
return r92 === 1 && r08 === 1 && Math.abs(r92 - r08) <= 0.10;
})());

// ---------- H: 时序与幂等（P0-5 / P0-D / P0-E / r8.1 §1） ----------
// ④⑤ 之间中断：恢复不重发 OSS、不重扣续费。
check('V20-08a interrupt between 4 and 5 resumes', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 3, attrs: { money: 5, stress: 20, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: { 4: { sponsorship: 0, consulting: 2, total: 2, paused: false, reasons: []}}};
G.state.flags.annualMoneyClaimedTurn = 4; G.state.flags.learningYears = { 4: true};
G.state.flags.aiSub = { paidForTurn: 3, benefitValidTurn: 3, autoRenew: true, pendingNextAvailable: false};`);
const r = ctx('annualMoneySettle(G.state, 4, () => {})');
return r.status === 'done' && money() === 4.5 && ctx('G.state.flags.annualMoneyTurn') === 4
&& ctx('G.state.flags.ossIncome.paid[4].total') === 2;
})(), 'money=' + money());
// ③④ 之间中断：claim 已落盘 → 从 (b) 继续，只发一次；claim 未落盘 → 从头开始，同样只发一次。
check('V20-08b interrupt between 3 and 4', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 3, attrs: { money: 5, stress: 20, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {}};
G.state.flags.annualMoneyClaimedTurn = 4; G.state.flags.learningYears = { 4: true};
G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};`);
ctx('annualMoneySettle(G.state, 4, () => {})');
const a = money() === 6.5 && ctx('G.state.flags.ossIncome.paid[4].total') === 2 && ctx('G.state.flags.annualMoneyTurn') === 4;
eraState({ birthYear: 2008, examYear: 2026, turn: 3, attrs: { money: 5, stress: 20, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {}};
G.state.flags.learningYears = { 4: true};
G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};`);
ctx('annualMoneySettle(G.state, 4, () => {})');
return a && money() === 6.5 && ctx('G.state.flags.ossIncome.paid[4].total') === 2;
})(), 'money=' + money());
// (a) 已提交 → 跳过 ④/⑤。
check('V20-08c committed settlement skips 4/5', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 3, attrs: { money: 5, stress: 20}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: { 4: { sponsorship: 0, consulting: 2, total: 2, paused: false, reasons: []}}};
G.state.flags.annualMoneyTurn = 4; G.state.flags.annualMoneyClaimedTurn = 4;
G.state.flags.aiSub = { paidForTurn: 4, benefitValidTurn: 4, autoRenew: true, pendingNextAvailable: false};`);
const r = ctx('annualMoneySettle(G.state, 4, () => {})');
return r.status === 'done' && money() === 5;
})());
// 事件幂等：接受/拒绝后重入不重发。
check('V20-08d gift/loan idempotent on re-entry', (() => {
eraState({ birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 0}});
ctx('startYear(3)');
click('gift-accept');
const m1 = money();
ctx('annualMoneySettle(G.state, 3, () => {})');
const a = money() === m1 && ctx('G.state.flags.familyGiftStatus') === 'accepted';
eraState({ birthYear: 1992, examYear: 2010, turn: 2, attrs: { money: 5, stress: 20, health: 85, family: 0}});
ctx('startYear(3)');
click('gift-decline');
ctx('annualMoneySettle(G.state, 3, () => {})');
return a && money() === 5 && ctx('G.state.flags.familyGiftStatus') === 'declined';
})());
// 原子提交：贷款接受 = 标记 + 现金 + Debt 同批落盘；决定后卡不再出现。
check('V20-08e atomic decide: loan marker + cash + debt together', (() => {
eraState({ familyKey: 'orphan', birthYear: 1992, examYear: 2010, turn: 1, attrs: { money: 0.2, stress: 20, health: 85, debt: 0}});
ctx('G.state.seed = 5;'); // loanTurn(5) = 2
ctx('startYear(2)');
const card = screenHtml().includes('国家助学贷款');
click('loan-accept');
const all = ctx('G.state.flags.orphanLoanStatus') === 'accepted' && money() === 0.8 && debt() === 1;
const noCard = ctx('step2CardFor(G.state, 2)') === null;
return card && all && noCard;
})());
// P0-D：种子年打钱卡在 OSS 之后、续费之前；giftTurn 按新年回合号。
check('V20-08f P0-D gift card after OSS, before renewal', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 0.2, stress: 20, health: 85, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {}};
G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};
G.state.flags.learningYears = { 3: true};`);
ctx('startYear(3)'); // giftTurn(12345)=3；④ 已发 OSS +2，卡面在等决定
const atCard = money() === 2.2 && screenHtml().includes('家里打钱')
&& screenHtml().includes('到账 2 万。本年度 AI 自动续费 0.5 万将在结算时扣除，实际可用 3.7 万。'); // Z = 卡面时现金 2.2（含 ④ OSS +2）+ 2 - 0.5；设计公式在无 OSS 年份等价
click('gift-accept');
return atCard && money() === 3.7 && ctx('G.state.flags.aiSub.benefitValidTurn') === 3;
})(), 'money=' + money() + ' screen=' + screenHtml().slice(0, 100));
// 拒绝 → 按原现金走 ⑤（等同无打钱）。
check('V20-08g decline -> renewal on pre-gift cash', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 2, attrs: { money: 0.2, stress: 20, health: 85, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {}};
G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};
G.state.flags.learningYears = { 3: true};`);
ctx('startYear(3)');
click('gift-decline');
return money() === 1.7 && ctx('G.state.flags.aiSub.benefitValidTurn') === 3; // 0.2+2−0.5
})(), 'money=' + money());
// P0-5（修正版，见文件头注记）：年初现金 0.2 + 打钱 1.0 → 1.2，续费扣 0.5，
// 权益生效，剩 0.7；无打钱时续费失败、授权保留、年屏给手动重订提示。
check('V20-08h P0-5 post-gift renewal (1.0w realizable gift)', (() => {
eraState({ familyKey: 'absentFather', econ: { tier: 'E0', cash: 1.4, min: 0, max: 2, label: 'E0 · 0–2万'}, birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2, stress: 20, health: 85}});
// supportCash = round(1.4×0.7,1) = 1.0；giftTurn(12345)=3，T3=2024。
const supOk = ctx('supportCashFor(G.state)') === 1;
ctx(`G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};
G.state.flags.learningYears = { 3: true};`);
ctx('startYear(3)');
const preview = screenHtml().includes('到账 1 万。本年度 AI 自动续费 0.5 万将在结算时扣除，实际可用 0.7 万。');
click('gift-accept');
const a = money() === 0.7 && ctx('G.state.flags.aiSub.benefitValidTurn') === 3;
eraState({ familyKey: 'absentFather', econ: { tier: 'E0', cash: 1.4, min: 0, max: 2, label: 'E0'}, birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2, stress: 20, health: 85}});
ctx(`G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};
G.state.flags.learningYears = { 3: true};`);
ctx('startYear(3)');
click('gift-decline');
const b = money() === 0.2 && ctx('G.state.flags.aiSub.autoRenew') === true && ctx('G.state.flags.aiRenewNotice.turn') === 3;
ctx('G.state.attrs.money = 1.0;');
const html = ctx('aiToolsHtml(G.state)');
return supOk && preview && a && b && html.includes('本年度AI订阅此前因余额不足未续费。现在资金充足，可以选择重新启用。');
})(), 'money=' + money());

// ---------- I: Q9 助学贷款 ----------
check('V20-09a loan table driven', (() => {
const table = [[2010, 0.6], [2011, 0.6], [2013, 0.6], [2014, 0.8], [2015, 0.8], [2020, 0.8], [2021, 1.2], [2022, 1.2], [2023, 1.6], [2024, 2], [2025, 2], [2026, 2], [2027, 2], [2030, 2]];
return table.every(([y, amt]) => ctx(`loanAmountForYear(${y})`) === amt);
})());
check('V20-09b 2011 loan example (0.2+0.6=0.8, AI 0)', (() => {
eraState({ familyKey: 'orphan', birthYear: 1992, examYear: 2010, turn: 1, attrs: { money: 0.2, stress: 20, health: 85, debt: 0}});
ctx('G.state.seed = 5;'); // loanTurn(5)=2 → T2=2011
ctx('startYear(2)');
const card = screenHtml().includes('国家助学贷款') && screenHtml().includes('每人每年最高 0.6 万元')
&& screenHtml().includes('这是一笔需要偿还的贷款。游戏以 Debt+1 表示新增的长期经济负担，不单独模拟本金和利息。')
&& screenHtml().includes('贷款优先用于学费与住宿');
click('loan-accept');
const after = money() === 0.8 && debt() === 1 && ctx('G.state.attrs.family') === 0;
const noAi = ctx('aiSubEraOpen(G.state, 2)') === false && !screenHtml().includes('<h2>AI 助手</h2>') && !screenHtml().includes('订阅（0.5 万/年）'); // 隐藏剧情文案本身含“AI 助手”，须查订阅卡标题
return card && after && noAi;
})(), 'money=' + money() + ' screen=' + screenHtml().slice(0, 120));
// 2024 算例：仅三项前置条件齐全时 0.2+2.0−0.5=1.7。
check('V20-09c 2024 loan example (0.2+2.0-0.5=1.7)', (() => {
const run = (autoRenew, unlocked) => {
eraState({ familyKey: 'orphan', birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2, stress: 20, health: 85, debt: 0}});
ctx('G.state.seed = 17;'); // loanTurn(17)=3 且 giftTurn(17)=3 → T3=2024
ctx(`G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: ${autoRenew}, pendingNextAvailable: false};
G.state.flags.learningYears = { 3: true};
${unlocked? '': `G.state.origin.bg.trading = false; G.state.flags.familyBg = G.state.origin.bg;`}`);
ctx('startYear(3)');
click('loan-accept');
return { money: money(), benefit: ctx('G.state.flags.aiSub.benefitValidTurn')};
};
const full = run(true, true);
const noAuth = run(false, true);
const noNet = run(true, false);
return full.money === 1.7 && full.benefit === 3 && noAuth.money === 2.2 && noAuth.benefit!== 3 && noNet.money === 2.2 && noNet.benefit!== 3;
})());
check('V20-09d Debt>=4 no loan, Debt=3 warning', (() => {
eraState({ familyKey: 'orphan', birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2, stress: 20, health: 85, debt: 4}});
ctx('G.state.seed = 12;');
ctx('startYear(3)');
const blocked =!screenHtml().includes('国家助学贷款') && screenHtml().includes('负债已高，无法再贷');
eraState({ familyKey: 'orphan', birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2, stress: 20, health: 85, debt: 3}});
ctx('G.state.seed = 12;');
ctx('startYear(3)');
const warned = screenHtml().includes('国家助学贷款') && screenHtml().includes('接受后 Debt 到 4，距躯体化只差一步。');
click('loan-accept');
return blocked && warned && debt() === 4 && money() === 2.2;
})(), 'screen=' + screenHtml().slice(0, 100));
check('V20-09e loan decline: no cash, no debt, no re-trigger', (() => {
eraState({ familyKey: 'orphan', birthYear: 1992, examYear: 2010, turn: 1, attrs: { money: 0.2, stress: 20, health: 85, debt: 0}});
ctx('G.state.seed = 5;');
ctx('startYear(2)');
click('loan-decline');
const a = money() === 0.2 && debt() === 0 && ctx('G.state.flags.orphanLoanStatus') === 'declined';
ctx('startYear(2)');
return a &&!screenHtml().includes('国家助学贷款');
})());
check('V20-09f non-orphan never gets the loan card', (() => {
eraState({ familyKey: 'model', birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2, stress: 20, health: 85}});
ctx('G.state.seed = 17;'); // loanTurn(17)=3 且 giftTurn(17)=3，非孤儿走打钱路径
ctx('startYear(3)');
return screenHtml().includes('家里打钱') &&!screenHtml().includes('国家助学贷款');
})());
check('V20-09g path fixed by origin (mutual exclusivity)', (() => {
eraState({ familyKey: 'orphan', birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2}});
ctx('G.state.seed = 17;');
const orphanCard = ctx('step2CardFor(G.state, 3)');
eraState({ familyKey: 'model', birthYear: 2004, examYear: 2022, turn: 2, attrs: { money: 0.2}});
ctx('G.state.seed = 17;');
const modelCard = ctx('step2CardFor(G.state, 3)');
return orphanCard && orphanCard.kind === 'loan' && modelCard && modelCard.kind === 'gift';
})());

// ---------- J: Q4 分组 / Q7 / 跨年生命周期 / 存档 ----------
// Q4：固定分组顺序 成长/关系/健康/赚钱；每动作 Δ 显示；组头系统提示。
check('V20-10a Q4 action groups order + deltas + hints', (() => {
eraState({ turn: 2, attrs: { money: 5, stress: 80, health: 30}});
ctx('startYear(2); G.state.attrs.stress = 80; G.state.attrs.health = 30;');
const html = ctx('yearActionButtons(G.state)');
const order = html.indexOf('<h3>成长</h3>') < html.indexOf('<h3>关系</h3>') && html.indexOf('<h3>关系</h3>') < html.indexOf('<h3>健康</h3>') && html.indexOf('<h3>健康</h3>') < html.indexOf('<h3>赚钱</h3>'); // Δ 文案本身含“健康”，须查 h3
const deltas = html.includes('压力 +3') && html.includes('压力 −10') && html.includes('健康 +6') && html.includes('现金 −0.2');
const hints = html.includes('健康告急：先回血，再谈别的。') && html.includes('压力过高：找人说说话，或者回家看看。');
return order && deltas && hints;
})());
// 特殊年折叠条目保留：T5 年屏的行动组与 AI 入口均为折叠形式。
check('V20-10b special years keep folded entries', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 4, attrs: { money: 5, stress: 20}});
ctx('startYear(5)');
return screenHtml().includes('<details') && screenHtml().includes('AI 助手') && screenHtml().includes('T5');
})());
// 跨年生命周期：本科 T5 签工作 → 租房；临床 T5 在读 → 宿舍，T6 签 → 租房；
// 读研 T5/T6 在读 → 宿舍；出国 T5 海外，T7 回国签工作 → 租房。
check('V20-10c housing+degree lifecycle', (() => {
eraState({ turn: 5}); ctx(`signT5(T5_JOBS.find((j) => j.id === 'bigtech'), SECTORS.find((x) => x.id === 'internet'), null)`);
const a = ctx('housingDisplay(G.state)') === '租房';
eraState({ turn: 5}); ctx(`G.state.flags.clinicalPath = true;`);
const b = ctx('housingDisplay(G.state)') === '宿舍';
ctx(`signT5(T5_JOBS.find((j) => j.id === 'bigtech'), SECTORS.find((x) => x.id === 'internet'), null)`);
const c = ctx('housingDisplay(G.state)') === '租房';
eraState({ turn: 5}); ctx(`G.state.flags.gradSchool = true; G.state.flags.housing = 'dorm';`);
const d = ctx('housingDisplay(G.state)') === '宿舍';
ctx('G.state.turn = 6;');
const e = ctx('housingDisplay(G.state)') === '宿舍';
eraState({ turn: 5}); ctx(`confirmAbroadFunding('loan')`);
const f = ctx('housingDisplay(G.state)') === '海外住宿';
ctx('G.state.turn = 7;');
ctx(`signT5(T5_JOBS.find((j) => j.id === 'bigtech'), SECTORS.find((x) => x.id === 'internet'), null)`);
return a && b && c && d && e && f && ctx('housingDisplay(G.state)') === '租房';
})());
// 存档：v1.4.3 旧存档恢复 → 迁移在同一次加载内落盘；导出/导入不重复迁移。
check('V20-10d saves: migration saved on load, import idempotent', (() => {
eraState({ turn: 4, attrs: { money: 5}});
ctx(`G.state.flags.housing = 'rent'; G.state.yearlyLog = ['T1 开局']; G.state.slot = 1;`);
ctx('saveGame(G.state)');
const loaded = ctx('loadGame(1)');
const a = loaded && loaded.flags.housing === 'dorm' && loaded.flags.rentMigrationDone === true;
const stored = JSON.parse(ctx(`localStorage.getItem('qilu-huakai-save-v1')`) || '{}'); // slot 1 的键是 SAVE_KEY，不是 -save-1
const b = stored.flags && stored.flags.rentMigrationDone === true;
const code = ctx('exportCode(G.state)');
const imp1 = ctx(`importCode(${JSON.stringify(code)})`);
const c = imp1.ok === true && imp1.state.yearlyLog.filter((l) => (typeof l === 'string' ? l : (l.text || '')).startsWith('T4 迁移')).length === 1;
const code2 = ctx('exportCode(' + JSON.stringify(imp1.state) + ')'); // 重导已迁移的 imp1 状态（导 G.state 会把未迁移的旧态再导一遍）
const imp2 = ctx(`importCode(${JSON.stringify(code2)})`);
return a && b && c && imp2.ok === true && imp2.state.yearlyLog.filter((l) => (typeof l === 'string' ? l : (l.text || '')).startsWith('T4 迁移')).length === 1;
})());
// 影响力 + 特殊年：特殊年结算仍跑（年收入只发一次），重复进入不重发。
check('V20-10e influence + special years: one settlement per year', (() => {
eraState({ birthYear: 1992, examYear: 2010, turn: 4, attrs: { money: 5, stress: 20, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {}};
G.state.flags.learningYears = { 5: false};`);
ctx('annualMoneySettle(G.state, 5, () => {})');
const m1 = money();
ctx('annualMoneySettle(G.state, 5, () => {})');
return m1 === 7 && money() === 7 && ctx('G.state.flags.annualMoneyTurn') === 5;
})());
// AI + OSS：同一结算点，先发收入、后扣续费，现金一致。
check('V20-10f AI + OSS income-first order', (() => {
eraState({ birthYear: 2008, examYear: 2026, turn: 3, attrs: { money: 0.2, stress: 20, influence: 60}});
ctx(`G.state.flags.ossIncome = { tier: 1, source: 'x', baseKind: 'opensrc', baseProject: 'p', establishedTurn: 2, lastActiveTurn: 2, idleActionableYears: 0, paid: {}};
G.state.flags.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: true, pendingNextAvailable: false};
G.state.flags.learningYears = { 4: true};`);
ctx('annualMoneySettle(G.state, 4, () => {})');
const lines = ctx('G.state.flags.annualMoneyLines[4]');
const order = lines.findIndex((l) => l.includes('开源变现')) < lines.findIndex((l) => l.includes('AI 订阅'));
return money() === 1.7 && order && ctx('G.state.flags.aiSub.benefitValidTurn') === 4;
})(), 'money=' + money() + ' lines=' + JSON.stringify(ctx('G.state.flags.annualMoneyLines && G.state.flags.annualMoneyLines[4]')));
// S1 不动：孤儿开局卡 game.js:270 的“父亲已备好省内师范名单”行仍在。
check('V20-10g S1 untouched', (() => {
const src = fs.readFileSync(path.join(REPO, 'js', 'game.js'), 'utf8');
return src.includes('父亲已备好省内师范名单');
})());
// 全文 0 个全角方括号。
check('V20-10h no full-width square brackets', (() => {
for (const f of ['js/data.js', 'js/era.js', 'js/engine.js', 'js/game.js', 'tests/test-v20.js']) {
const src = fs.readFileSync(path.join(REPO, f), 'utf8');
if (src.includes('\u3010') || src.includes('\u3011')) return false; // 全角方括号用转义写：写通道会剥字面括号（此处不得出现字面字符）
}
return true;
})());

console.log(failures === 0? 'ALL PASS (v20)': failures + ' FAILURE(S) (v20)');
process.exit(failures === 0? 0: 1);
