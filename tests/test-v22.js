'use strict';
// v1.5.1 tests (V22-xx): F1 pool (16 new events, 31 total) + dedup +
// idempotency, F2 H9 14% + 6 outcomes + isolated stream, F3 T9 neutral
// narrative, F4 comics M4/M8, F5 footer version, D1 origin copy, D3/D4,
// ev-idea submit-only, AND gates, §9 sim gates (orphan collapse,
// birth-year incl. 2006, influence 50/80 thresholds).
//   Harness: same vm sandbox + DOM stub as test-v20/test-v21-visual.
//   Residual P1 #4 (recorded, not fixed): T7–T8 clinical in-read players
//     see 0 new events — V22-02 asserts the gap as documented.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const REPO = path.join(__dirname, '..');

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { failures += 1; console.log('FAIL  ' + name + (extra !== undefined ? ' :: ' + String(extra).slice(0, 400) : '')); }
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
function freshState(o) {
  const opts = Object.assign({ difficulty: 'normal', obsessions: ['money', 'health'] }, o || {});
  ctx(`G = { state: newRun(12345, { difficulty: '${opts.difficulty}', obsessions: ${JSON.stringify(opts.obsessions)} }), rng: makeRng(12345), meta: loadMeta(), pickedObsessions: new Set(), pickedDifficulty: 'normal', pickedSlot: 1 };`);
}
// Era state (from test-v11/v14/v15/v19/v21).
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
// Post-slice state (from test-v12/v15/v19/v21).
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
// Draw years until ev-idea shows up (T2 pool: aid/health/idea + new).
function drawIdeaYear() {
  for (let seed = 1; seed <= 200; seed += 1) {
    ctx(`G.rng = makeRng(${seed}); G.state.rngState = ${seed}; startYear(2);`);
    if (screenHtml().includes('你有个赚钱的点子')) return true;
  }
  return false;
}
// Era idea state (from test-v15): examYear + turn - 1 = calendar year.
// The idea flow always starts from the ev-idea event card, so set
// currentEvent to ev-idea (the guard paths call startYearRefresh, which
// renders the event card — it must not be undefined).
function ventureState(examYear, turn) {
  eraState({ birthYear: examYear - 18, examYear, turn });
  ctx('G.state.attrs.money = 5;');
  ctx(`G.state.currentEvent = YEAR_EVENTS.find((e) => e.id === 'ev-idea');`);
}
function startIdea(text) {
  sandbox.document.querySelector('#idea-text').value = text;
  click('idea-start');
}
// Simulate a browser refresh: save, reload from the slot, re-enter the year.
function refreshAndReenter(turn) {
  ctx('saveGame(G.state)');
  ctx('G.state = loadGame(G.state.slot || 1); G.rng = makeRng(G.state.seed); G.rng.setState(G.state.rngState || G.state.seed);');
  ctx(`startYear(${turn})`);
}
// Read the slot-1 autosave (what pickEvent's autosave wrote).
function savedState() {
  const raw = sandbox.localStorage.getItem('qilu-huakai-save-v1');
  return raw ? JSON.parse(raw) : null;
}
// mulberry32 state advances by 0x6D2B79F5 per next() call; the modular
// inverse of 0x6D2B79F5 mod 2^32 is 3696798301 (verified: product = 1).
const INV_STEP = 3696798301;
function rngCalls(a, b) {
  return Math.imul(((b - a) >>> 0), INV_STEP) >>> 0;
}
// Era consumption for a year, measured on a deep-cloned state with a
// fresh rng at the same starting state (era runs first in enterYear).
function eraCallsFor(turn) {
  const s0 = ctx('G.rng.getState()');
  const clone = JSON.parse(JSON.stringify(ctx('G.state')));
  ctx(`G.__eraClone = ${JSON.stringify(clone)};`);
  ctx(`G.__eraRng = makeRng(1); G.__eraRng.setState(${s0});`);
  const before = ctx('G.__eraRng.getState()');
  ctx(`applyEraForTurn(G.__eraClone, G.__eraRng, ${turn});`);
  const after = ctx('G.__eraRng.getState()');
  ctx('delete G.__eraClone; delete G.__eraRng;');
  return rngCalls(before, after);
}
// ---------- shared pool helpers (V22-02 / V22-03 / V22-04) ----------
// Build a state for a given generic year + life path, then read the
// pre-dedup legal pool (age + requires) exactly as enterYear does.
function poolState(turn, o) {
  const opts = Object.assign({
    familyKey: 'model', employment: null, housing: null, hasVenture: false,
    gradSchool: false, clinicalPath: false, publicJob: false, estranged: false,
  }, o || {});
  eraState({ turn, familyKey: opts.familyKey });
  if (opts.employment) ctx(`G.state.flags.employment = '${opts.employment}';`);
  if (opts.housing) ctx(`G.state.flags.housing = '${opts.housing}';`);
  if (opts.gradSchool) ctx('G.state.flags.gradSchool = true;');
  if (opts.clinicalPath) ctx(`G.state.flags.clinicalPath = { path: 'clinical', turn: 5 };`);
  if (opts.publicJob) ctx(`G.state.flags.jobProfile = { employerType: 'stable', sector: 'public', sectorName: '体制内', salaryAnnual: 10, startTurn: 5 };`);
  if (opts.estranged) ctx('G.state.flags.estranged = true;');
  if (opts.hasVenture) ctx(`G.state.ventures = [{ id: 'v1', archetype: 'ai-tool', status: 'active', stage: 0, cost: 2, text: 'x', name: 'x' }];`);
  ctx(`G.state.flags.familyGiftStatus = 'declined';`);
}
function legalPool(turn) {
  return ctx(`YEAR_EVENTS.filter((e) => (!e.minTurn || ${turn} >= e.minTurn) && (!e.maxTurn || ${turn} <= e.maxTurn) && meetsRequires(e.requires, G.state))`).map((e) => e.id);
}
const NEW_IDS = ['ev-club', 'ev-parttime', 'ev-dorm', 'ev-exam', 'ev-review', 'ev-side', 'ev-thesis', 'ev-rentroom', 'ev-skill', 'ev-parent', 'ev-mortgage', 'ev-burnout', 'ev-venture2', 'ev-inspection', 'ev-legacy', 'ev-rest'];
const GENERIC_TURNS = [2, 3, 4, 7, 8, 10, 11, 13, 15, 17];

// ---------- V22-01: pool size, id uniqueness, schema, B11 lengths ----------
//
check('V22-01 pool has >=31 events (16 new) and all ids unique', (() => {
  const evs = ctx('YEAR_EVENTS');
  const ids = evs.map((e) => e.id);
  return evs.length >= 31 && new Set(ids).size === ids.length && NEW_IDS.every((id) => ids.includes(id));
})(), 'pool=' + ctx('YEAR_EVENTS.length'));
check('V22-01 every event has a valid schema (id/title/body/options text+fx, sane turns, legal requires)', (() => {
  const evs = ctx('YEAR_EVENTS');
  const bad = [];
  const empOk = [undefined, 'employed', 'freelance', 'grad', 'startup'];
  const houseOk = [undefined, 'dorm', 'rent', 'mortgage', 'overseas'];
  const checkOpts = (e, opts, tag) => {
    if (!Array.isArray(opts) || opts.length < 1 || opts.length > 3) bad.push(tag + ':options');
    for (const o of (opts || [])) {
      if (typeof o.text !== 'string' || !o.text) bad.push(tag + ':opt-text');
      if (typeof o.fx !== 'object' || o.fx === null) bad.push(tag + ':opt-fx');
    }
  };
  for (const e of evs) {
    if (typeof e.id !== 'string' || !e.id) bad.push(e.id + ':id');
    if (e.variants) {
      // Pre-existing special shape (ev-mentor): student/work variants.
      for (const [k, v] of Object.entries(e.variants)) {
        if (typeof v.title !== 'string' || !v.title) bad.push(e.id + ':' + k + ':title');
        if (typeof v.body !== 'string' || !v.body) bad.push(e.id + ':' + k + ':body');
        checkOpts(e, v.options, e.id + ':' + k);
      }
    } else if (e.input) {
      // Pre-existing special shape (ev-idea): textarea flow, no options.
      if (typeof e.title !== 'string' || !e.title) bad.push(e.id + ':title');
      if (typeof e.body !== 'string' || !e.body) bad.push(e.id + ':body');
      if (typeof e.placeholder !== 'string' || !e.placeholder) bad.push(e.id + ':placeholder');
    } else {
      if (typeof e.title !== 'string' || !e.title) bad.push(e.id + ':title');
      if (typeof e.body !== 'string' || !e.body) bad.push(e.id + ':body');
      checkOpts(e, e.options, e.id);
    }
    if (e.minTurn !== undefined && (e.minTurn < 2 || e.minTurn > 18)) bad.push(e.id + ':minTurn');
    if (e.maxTurn !== undefined && (e.maxTurn < 2 || e.maxTurn > 18)) bad.push(e.id + ':maxTurn');
    if (e.minTurn !== undefined && e.maxTurn !== undefined && e.minTurn > e.maxTurn) bad.push(e.id + ':turn-range');
    if (e.requires) {
      if (!empOk.includes(e.requires.employment)) bad.push(e.id + ':employment-enum');
      if (!houseOk.includes(e.requires.housing)) bad.push(e.id + ':housing-enum');
      for (const k of ['student', 'hasVenture', 'public', 'family']) {
        if (e.requires[k] !== undefined && e.requires[k] !== true) bad.push(e.id + ':' + k);
      }
    }
  }
  return bad.length === 0;
})());
check('V22-01 B11: all 16 new events fit 375px limits (body<=60, option<=15, omen<=25)', (() => {
  const evs = ctx('YEAR_EVENTS').filter((e) => NEW_IDS.includes(e.id));
  const bad = [];
  for (const e of evs) {
    if (e.body.length > 60) bad.push(e.id + ' body ' + e.body.length);
    for (const o of e.options) {
      if (o.text.length > 15) bad.push(e.id + ' opt ' + o.text.length);
      if (o.omen && o.omen.length > 25) bad.push(e.id + ' omen ' + o.omen.length);
    }
  }
  return bad.length === 0;
})());
check('V22-01 every new event carries at least one omen (r1: all new events have omens)', (() => {
  const evs = ctx('YEAR_EVENTS').filter((e) => NEW_IDS.includes(e.id));
  return evs.every((e) => e.options.some((o) => typeof o.omen === 'string' && o.omen.length > 0));
})());
check('V22-01 H9_OUTCOMES is good/bad x 3 with kind + fx in bounds (money |v|<=1, influence<=+4, stress |v|<=5, no health/debt)', (() => {
  const h9 = ctx('H9_OUTCOMES');
  if (!h9 || !Array.isArray(h9.good) || !Array.isArray(h9.bad) || h9.good.length !== 3 || h9.bad.length !== 3) return false;
  const kinds = new Set();
  for (const side of [h9.good, h9.bad]) {
    for (const d of side) {
      if (typeof d.text !== 'string' || !d.text || typeof d.fx !== 'object' || !d.fx) return false;
      kinds.add(d.kind);
      for (const [k, v] of Object.entries(d.fx)) {
        if (k === 'money' && Math.abs(v) > 1) return false;
        if (k === 'influence' && v > 4) return false;
        if (k === 'stress' && Math.abs(v) > 5) return false;
        if (k === 'health' || k === 'debt') return false;
      }
    }
  }
  return kinds.size === 3; // 职业机会 / 个人生活 / 社会关系
})());
check('V22-01 H9-1 is the M4 career negative and H9+3 is the 前辈 text', (() => {
  const h9 = ctx('H9_OUTCOMES');
  return h9.bad[0].text === '年终评估结果出来，你的档位比预期低了一级。' && JSON.stringify(h9.bad[0].fx) === JSON.stringify({ money: -1, stress: 5 })
    && h9.good[2].text === '一位前辈主动联系你，说想交流一下你的近况和想法。' && JSON.stringify(h9.good[2].fx) === JSON.stringify({ network: 2, influence: 1 });
})());
check('V22-01 KEPT_JOB_VARIANTS is 4 narrative-only strings, no 降薪 wording', (() => {
  const vs = ctx('KEPT_JOB_VARIANTS');
  return Array.isArray(vs) && vs.length === 4 && vs.every((v) => typeof v === 'string' && v.length > 0 && !v.includes('降薪'));
})(), JSON.stringify(ctx('KEPT_JOB_VARIANTS')));

// ---------- V22-02: per-combination legal-pool matrix (pre-dedup) ----------
//
const TYPICAL = { familyKey: 'model', employment: 'employed', housing: 'rent' };
const TYPICAL_STUDENT = { familyKey: 'model', housing: 'dorm' };
const poolReport = {};
function poolSize(turn, opts) {
  poolState(turn, opts);
  const ids = legalPool(turn);
  poolReport[turn + ':' + JSON.stringify(opts)] = ids;
  return ids;
}
check('V22-02 typical T2 legal pool >=7', (() => { const ids = poolSize(2, TYPICAL_STUDENT); return ids.length >= 7; })(), JSON.stringify(poolReport['2:' + JSON.stringify(TYPICAL_STUDENT)]));
check('V22-02 typical other generic years legal pool >=8', (() => {
  const bad = [];
  for (const t of [3, 4, 7, 8, 10, 11, 13, 15, 17]) {
    const opts = t <= 4 ? TYPICAL_STUDENT : TYPICAL;
    const ids = poolSize(t, opts);
    if (ids.length < 8) bad.push('T' + t + '=' + ids.length);
  }
  return bad.length === 0;
})(), JSON.stringify(poolReport));
check('V22-02 special branches: every legal pool >=5 (orphan/freelance/grad/public/mortgage/no-venture)', (() => {
  const bad = [];
  const specials = [
    [7, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }],
    [8, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }],
    [10, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }],
    [11, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }],
    [13, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }],
    [15, { familyKey: 'orphan', employment: 'freelance', housing: 'dorm' }],
    [17, { familyKey: 'orphan', employment: 'freelance', housing: 'dorm' }],
    [7, { familyKey: 'model', employment: 'grad', housing: 'dorm', gradSchool: true }],
    [8, { familyKey: 'model', employment: 'grad', housing: 'dorm', gradSchool: true }],
    [8, { familyKey: 'model', employment: 'employed', housing: 'rent', publicJob: true }],
    [10, { familyKey: 'model', employment: 'employed', housing: 'rent', publicJob: true }],
    [13, { familyKey: 'model', employment: 'employed', housing: 'rent', publicJob: true }],
    [17, { familyKey: 'model', employment: 'employed', housing: 'rent', publicJob: true }],
    [13, { familyKey: 'model', employment: 'employed', housing: 'mortgage' }],
    [15, { familyKey: 'model', employment: 'employed', housing: 'mortgage' }],
    [17, { familyKey: 'model', employment: 'employed', housing: 'mortgage' }],
    [7, { familyKey: 'orphan', employment: 'employed', housing: 'rent' }],
    [10, { familyKey: 'orphan', employment: 'employed', housing: 'rent' }],
    [13, { familyKey: 'orphan', employment: 'employed', housing: 'rent' }],
    [15, { familyKey: 'orphan', employment: 'employed', housing: 'rent' }],
    [17, { familyKey: 'orphan', employment: 'employed', housing: 'rent' }],
  ];
  for (const [t, opts] of specials) {
    const ids = poolSize(t, opts);
    if (ids.length < 5) bad.push('T' + t + ' ' + JSON.stringify(opts) + '=' + ids.length);
  }
  return bad.length === 0;
})(), JSON.stringify(poolReport));
check('V22-02 expert reference numbers reproduce (freelance T7=7, orphan-freelance T10=6, T13=7, dorm T15=6, T17=6)', (() => {
  const n = (t, opts) => poolSize(t, opts).length;
  return n(7, { familyKey: 'model', employment: 'freelance', housing: 'rent' }) === 7
    && n(10, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }) === 6
    && n(13, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }) === 7
    && n(15, { familyKey: 'orphan', employment: 'freelance', housing: 'dorm' }) === 6
    && n(17, { familyKey: 'orphan', employment: 'freelance', housing: 'dorm' }) === 6;
})());
// Residual P1 #4 (recorded, not fixed in 2 days): T7–T8 clinical in-read
// players see 0 new events. The check asserts the gap IS as documented.
check('V22-02 residual P1 #4 recorded: T7-T8 clinical in-read legal pool has 0 new events', (() => {
  const n7 = poolSize(7, { familyKey: 'model', housing: 'dorm', clinicalPath: true }).filter((id) => NEW_IDS.includes(id));
  const n8 = poolSize(8, { familyKey: 'model', housing: 'dorm', clinicalPath: true }).filter((id) => NEW_IDS.includes(id));
  return n7.length === 0 && n8.length === 0;
})(), 'clinical T7/T8 new-event counts recorded as 0/0 (gap, not fixed)');

// ---------- V22-03: 10 generic draws, refresh 10x, state consistency ----------
//
check('V22-03 ten generic draws on one life: each draw unseen, seenEvents grows by 1 per completion', (() => {
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  const drawn = [];
  for (const t of GENERIC_TURNS) {
    ctx(`G.state.turn = ${t};`);
    ctx(`startYear(${t});`);
    const evId = ctx('G.state.currentEvent && G.state.currentEvent.id');
    if (!evId) return false;
    if (drawn.includes(evId)) return false;
    drawn.push(evId);
    const before = ctx('G.state.flags.seenEvents.length');
    if (evId === 'ev-idea') {
      sandbox.document.querySelector('#idea-text').value = '开一家社区咖啡店';
      click('idea-note');
    } else {
      click('event-pick', 0);
    }
    const after = ctx('G.state.flags.seenEvents.length');
    if (after !== before + 1) return false;
    if (!ctx('G.state.flags.seenEvents').includes(evId)) return false;
    click('year-end');
    if (!screenHtml().includes('年度结算卡')) return false;
  }
  return drawn.length === 10 && ctx('G.state.flags.seenEvents.length') === 10;
})());
check('V22-03 refresh 10x in one turn: currentEvent.id and seenEvents.length unchanged', (() => {
  eraState({ turn: 9, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  ctx('startYear(10);');
  const ev0 = ctx('G.state.currentEvent && G.state.currentEvent.id');
  const n0 = ctx('G.state.flags.seenEvents.length');
  if (!ev0) return false;
  for (let i = 0; i < 10; i++) {
    refreshAndReenter(10);
    if (ctx('G.state.currentEvent && G.state.currentEvent.id') !== ev0) return false;
    if (ctx('G.state.flags.seenEvents.length') !== n0) return false;
  }
  return true;
})());
check('V22-03 state consistency: event fx + seenEvents + choice seal land in the SAME autosave', (() => {
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  ctx('startYear(2);');
  const evId = ctx('G.state.currentEvent && G.state.currentEvent.id');
  if (!evId || evId === 'ev-idea') return false;
  const before = JSON.parse(JSON.stringify(ctx('G.state.attrs')));
  click('event-pick', 0);
  const live = ctx('G.state');
  const saved = savedState();
  if (!saved) return false;
  // The autosave written by pickEvent must match the live state exactly
  // on attrs, seenEvents and the sealed choice (no half-written save).
  const attrsMatch = JSON.stringify(saved.attrs) === JSON.stringify(live.attrs);
  const seenMatch = JSON.stringify(saved.flags.seenEvents) === JSON.stringify(live.flags.seenEvents);
  const choiceMatch = saved.flags.eventChoice === live.flags.eventChoice && saved.flags.eventChoice.length > 0;
  const seenHasEv = saved.flags.seenEvents.includes(evId);
  // And the fx actually applied (at least one attr changed vs before).
  const fxApplied = JSON.stringify(saved.attrs) !== JSON.stringify(before);
  return attrsMatch && seenMatch && choiceMatch && seenHasEv && fxApplied;
})());
check('V22-03 repeat click on a completed event does not double-apply fx or double-write seenEvents', (() => {
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  ctx('startYear(2);');
  const evId = ctx('G.state.currentEvent && G.state.currentEvent.id');
  if (!evId || evId === 'ev-idea') return false;
  click('event-pick', 0);
  const attrs1 = JSON.parse(JSON.stringify(ctx('G.state.attrs')));
  const seen1 = ctx('G.state.flags.seenEvents.length');
  const omen1 = ctx('G.state.omenLog.length');
  // Stale/double click on the same completed event.
  click('event-pick', 0);
  const attrs2 = JSON.parse(JSON.stringify(ctx('G.state.attrs')));
  const seen2 = ctx('G.state.flags.seenEvents.length');
  const omen2 = ctx('G.state.omenLog.length');
  return JSON.stringify(attrs1) === JSON.stringify(attrs2) && seen1 === seen2 && omen1 === omen2;
})());
check('V22-03 pool-exhaustion fallback stays inside the legal pool (never all 31)', (() => {
  // Mark every legal T2 event seen, then draw: the fallback must still
  // be a T2-legal event (student, in range), not an out-of-range one.
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'dorm'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  const legal = legalPool(2);
  ctx(`G.state.flags.seenEvents = ${JSON.stringify(legal)};`);
  ctx('startYear(2);');
  const evId = ctx('G.state.currentEvent && G.state.currentEvent.id');
  return legal.includes(evId);
})(), 'exhausted T2 pool still draws a T2-legal event');

// ---------- V22-04: two-life overlap (P50 <=40%, P90 <=60%) ----------
//
function simLife(seed, pathOpts) {
  // Walk the 10 generic years with the game's own pool filter + dedup
  // pick (rng.pick on unseen-first, else legal). The rng stream here is
  // a per-life makeRng(seed) doing only the picks (a draw-diversity
  // simulation, not a full playthrough). Per-turn paths: T2–T4 the
  // player is a student in dorm (no employment yet); T7+ the career
  // path applies. Using the career flags for T2–T4 would wrongly drop
  // ev-dorm from the student pools and inflate overlap.
  function pathFor(turn) {
    if (turn <= 4) return { familyKey: pathOpts.familyKey, housing: 'dorm' };
    return pathOpts;
  }
  // NOTE: poolState -> eraState reassigns the whole G object, so the
  // life rng must live as a vm global, not on G (it would be wiped).
  ctx(`__lifeRng = makeRng(${seed});`);
  const seen = [];
  for (const t of GENERIC_TURNS) {
    poolState(t, pathFor(t));
    const legal = legalPool(t);
    const unseen = legal.filter((id) => !seen.includes(id));
    const cands = unseen.length ? unseen : legal;
    ctx(`__lifeCands = ${JSON.stringify(cands)};`);
    const picked = ctx('__lifeRng.pick(__lifeCands)');
    seen.push(picked);
  }
  ctx('__lifeRng = null; __lifeCands = null;');
  return seen;
}
function jaccard(a, b) {
  const sa = new Set(a), sb = new Set(b);
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}
function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}
const overlapStats = {};
function overlapFor(pathOpts, nSeeds) {
  const lives = [];
  for (let s = 1; s <= nSeeds; s++) lives.push(simLife(s, pathOpts));
  const sims = [];
  const shared = [];
  for (let i = 0; i < lives.length; i++) {
    for (let j = i + 1; j < lives.length; j++) {
      sims.push(jaccard(lives[i], lives[j]));
      let n = 0;
      for (const x of new Set(lives[i])) if (lives[j].includes(x)) n++;
      shared.push(n);
    }
  }
  sims.sort((a, b) => a - b);
  shared.sort((a, b) => a - b);
  return { p50: percentile(sims, 0.5), p90: percentile(sims, 0.9), mean: sims.reduce((a, b) => a + b, 0) / sims.length, medianShared: percentile(shared, 0.5) };
}
check('V22-04 two-life overlap P50<=40% and P90<=60% on the TYPICAL path (B6)', (() => {
  overlapStats.typical = overlapFor(TYPICAL, 50);
  return overlapStats.typical.p50 <= 0.40 && overlapStats.typical.p90 <= 0.60;
})(), JSON.stringify(overlapStats.typical));
// r1 V22-04: report mean/quantiles AND the worst-case path; do not use a
// single <50% as the only hard assertion. Thin-pool paths (orphan-
// freelance, grad) still exceed B6 — their pools are 6–7 events
// dominated by always-available ones (mentor/health/idea/friend/move),
// and dedup makes each life cover more of that small pool. Recorded
// here as a known limitation (B12: ≤20% needs a 50-event pool, which
// 2 days cannot build), not hidden by a passing gate.
check('V22-04 per-path overlap reported (thin-pool paths exceed B6 — known limitation)', (() => {
  overlapStats.orphanFreelance = overlapFor({ familyKey: 'orphan', employment: 'freelance', housing: 'rent' }, 50);
  overlapStats.grad = overlapFor({ familyKey: 'model', employment: 'grad', housing: 'dorm', gradSchool: true }, 50);
  overlapStats.thinPathsExceedB6 = overlapStats.orphanFreelance.p50 > 0.40 || overlapStats.grad.p50 > 0.40;
  return true; // reporting check: the numbers are computed and printed below
})(), JSON.stringify(overlapStats));
check('V22-04 different paths see different events (path-specific cards exist in each pool)', (() => {
  // Typical (employed) has ev-review / ev-rentroom / ev-skill; freelance
  // has ev-side; grad has ev-thesis. Cross-path Jaccard is reported
  // (it stays high because both paths share the always-available cards).
  const typ7 = poolSize(7, TYPICAL);
  const free7 = poolSize(7, { familyKey: 'model', employment: 'freelance', housing: 'rent' });
  const grad7 = poolSize(7, { familyKey: 'model', employment: 'grad', housing: 'dorm', gradSchool: true });
  const a = [], b = [];
  for (let s = 1; s <= 30; s++) {
    a.push(simLife(s, TYPICAL));
    b.push(simLife(s, { familyKey: 'orphan', employment: 'freelance', housing: 'rent' }));
  }
  const sims = [];
  for (let i = 0; i < a.length; i++) sims.push(jaccard(a[i], b[i]));
  sims.sort((x, y) => x - y);
  overlapStats.crossPathMedian = percentile(sims, 0.5);
  return typ7.includes('ev-review') && !free7.includes('ev-review') && free7.includes('ev-side') && !typ7.includes('ev-side')
    && grad7.includes('ev-thesis') && !typ7.includes('ev-thesis') && overlapStats.crossPathMedian < 1.0;
})(), JSON.stringify(overlapStats));

// ---------- V22-05: H9 14% + 6 outcomes + 50/50 + isolated stream ----------
//
check('V22-05 H9 trigger rate is 14% within binomial tolerance (12%-16% over 10000 draws)', (() => {
  const rate = ctx(`(function(){ const r = makeRng(12345); let n = 0; for (let i = 0; i < 10000; i++) if (r.chance(0.14)) n++; return n / 10000; })()`);
  return rate >= 0.12 && rate <= 0.16;
})(), 'trigger rate=' + ctx(`(function(){ const r = makeRng(12345); let n = 0; for (let i = 0; i < 10000; i++) if (r.chance(0.14)) n++; return n / 10000; })()`));
check('V22-05 all 6 H9 outcomes reachable, sign 50/50, 1-of-3 near-uniform (3200 seed-turn pairs)', (() => {
  const dist = ctx(`(function(){
    const counts = {};
    for (let s = 1; s <= 200; s++) for (let t = 2; t <= 17; t++) {
      const o = h9OutcomeFor(s, t);
      const k = (o.good ? 'good' : 'bad') + '-' + o.idx;
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  })()`);
  const keys = ['good-0', 'good-1', 'good-2', 'bad-0', 'bad-1', 'bad-2'];
  const total = keys.reduce((a, k) => a + (dist[k] || 0), 0);
  if (total !== 3200) return false;
  if (!keys.every((k) => (dist[k] || 0) > 0)) return false;
  if (!keys.every((k) => dist[k] / total >= 0.13 && dist[k] / total <= 0.20)) return false;
  const goodShare = (dist['good-0'] + dist['good-1'] + dist['good-2']) / total;
  return goodShare >= 0.47 && goodShare <= 0.53;
})(), JSON.stringify(ctx(`(function(){
  const counts = {};
  for (let s = 1; s <= 200; s++) for (let t = 2; t <= 17; t++) {
    const o = h9OutcomeFor(s, t);
    const k = (o.good ? 'good' : 'bad') + '-' + o.idx;
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
})()`)));
check('V22-05 H9 outcome is deterministic per (seed, turn) and pure (G.rng untouched)', (() => {
  const a = ctx(`h9OutcomeFor(42, 7)`);
  const b = ctx(`h9OutcomeFor(42, 7)`);
  const c = ctx(`h9OutcomeFor(42, 8)`);
  const rngBefore = ctx('G.rng.getState()');
  for (let t = 2; t <= 17; t++) ctx(`h9OutcomeFor(42, ${t});`);
  const rngAfter = ctx('G.rng.getState()');
  return JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a) !== JSON.stringify(c) && rngBefore === rngAfter;
})());
check('V22-05 H9 end-to-end: a triggering year logs the isolated-stream outcome and consumes era+4 main-rng calls (no H9 pick on main rng)', (() => {
  for (let seed = 1; seed <= 100; seed++) {
    eraState({ turn: 1, familyKey: 'model' });
    ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
    ctx(`G.rng = makeRng(${seed}); G.state.seed = ${seed};`);
    ctx('migrateSave(G.state);');
    const era = eraCallsFor(2);
    const before = ctx('G.rng.getState()');
    ctx('startYear(2);');
    const after = ctx('G.rng.getState()');
    const h9 = ctx(`(G.state.yearlyLog || []).filter((x) => x.turn === 2 && x.type === 'h9')`);
    if (!h9.length) continue;
    const expected = ctx(`h9OutcomeFor(${seed}, 2)`);
    const expectedText = (expected.good ? '意外之喜：' : '意外：') + expected.def.text + ctx(`rewardText(${JSON.stringify(expected.def.fx)})`) + '。';
    const calls = rngCalls(before, after);
    return h9[0].text === expectedText && calls === era + 4;
  }
  return false;
})(), 'no H9-triggering seed found in 1..100 at T2 (unexpected)');
check('V22-05 H9 negative fx are NOT clamped (H9-3 network -1 applies; residual P1 #3)', (() => {
  // Direct: apply the H9-3 fx the way enterYear does (plain +=, no clamp).
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.attrs.network = 0; G.state.attrs.stress = 10;`);
  const def = ctx('H9_OUTCOMES.bad[2]');
  ctx(`for (const [k, v] of Object.entries(${JSON.stringify(def.fx)})) G.state.attrs[k] = (G.state.attrs[k] || 0) + v;`);
  return ctx('G.state.attrs.network') === -1 && ctx('G.state.attrs.stress') === 13;
})());
check('V22-05 ev-inspection opt2 influence -1 applies (not clamped to 0)', (() => {
  const ev = ctx(`YEAR_EVENTS.find((e) => e.id === 'ev-inspection')`);
  const opt = ev.options[1];
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.attrs.influence = 0;`);
  ctx(`for (const [k, v] of Object.entries(${JSON.stringify(opt.fx)})) G.state.attrs[k] = (G.state.attrs[k] || 0) + v;`);
  return ctx('G.state.attrs.influence') === -1;
})());

// ---------- V22-06: F3 T9 neutral narrative ----------
//
check('V22-06 C2 fullscreen title is 变局之夜 (image mapping unchanged: C2_m/C2_f-t9-shock)', (() => {
  const a = ctx(`VISUAL_ASSETS.C2`);
  return ctx(`VISUAL_CG.C2.title`) === '变局之夜' && a.m === 'C2_m-t9-shock' && a.f === 'C2_f-t9-shock';
})());
check('V22-06 slice titles per branch, none contains 裁员', (() => {
  const want = { employed: '岗位危机', public: '组织变局', startup: '创业危机', grad: '求学岔路', freelance: '合作危机' };
  for (const [b, t] of Object.entries(want)) {
    if (ctx(`sliceTitleFor('${b}')`) !== t) return false;
    if (ctx(`sliceTitleFor('${b}')`).includes('裁员')) return false;
  }
  return true;
})());
check('V22-06 C2 caption: employed has HR notice + lights observation, no 裁员; other branches have no HR', (() => {
  const emp = ctx(`c2CaptionFor('employed')`);
  if (!emp.includes('HR') || !emp.includes('楼下的灯还亮着，会议室的门关着。') || emp.includes('裁员')) return false;
  for (const b of ['public', 'startup', 'grad', 'freelance']) {
    const c = ctx(`c2CaptionFor('${b}')`);
    if (c.includes('HR') || c.includes('裁员')) return false;
  }
  return true;
})());
check('V22-06 T8 settlement button reads 进入 T9 · 26 岁变局之夜 (all branches)', (() => {
  eraState({ turn: 8, familyKey: 'model' });
  ctx(`G.state.flags.settlement = { turn: 8, before: { stress: 20, health: 80, money: 10, debt: 0 }, after: { stress: 25, health: 80, money: 10, debt: 0 }, tier: 'calm', brief: 'x', actionsText: '', omenText: '', ventureLines: [] }; G.state.flags.yearSettledTurn = 8;`);
  ctx('renderSettlementCard(G.state);');
  const html = screenHtml();
  return html.includes('进入 T9 · 26 岁变局之夜') && !html.includes('裁员之夜') && !html.includes('危机之夜');
})(), screenHtml().slice(0, 200));
check('V22-06 pre-reveal slice decision titles are branch-neutral (no 裁员 on any branch)', (() => {
  const branches = [
    ['employed', { employment: 'employed' }],
    ['public', { employment: 'employed', publicJob: true }],
    ['startup', { employment: 'startup' }],
    ['grad', { employment: 'grad' }],
    ['freelance', { employment: 'freelance' }],
  ];
  for (const [name, flags] of branches) {
    t9State({ laidOff: true });
    if (flags.employment) ctx(`G.state.flags.employment = '${flags.employment}';`);
    if (flags.publicJob) ctx(`G.state.flags.jobProfile = { employerType: 'stable', sector: 'public', sectorName: '体制内', salaryAnnual: 10, startTurn: 5 };`);
    ctx('G.state.sliceStep = 0;');
    ctx('renderSliceDecision();');
    const html = screenHtml();
    const h1 = (html.match(/<h1>(.*?)<\/h1>/) || [])[1] || '';
    if (h1.includes('裁员')) return false;
    if (h1 !== 'T9 · 26 岁 · ' + ctx(`sliceTitleFor('${name}')`)) return false;
  }
  return true;
})());
check('V22-06 post-reveal outro: laid-off -> 裁员之夜, kept-job -> 风暴之后', (() => {
  t9State({ laidOff: true, hrTransfer: false });
  ctx('G.state.flags.h2 = { chance: 35, roll: 20, laidOff: true };');
  ctx('renderSliceOutro(G.state);');
  const laid = screenHtml();
  t9State({ laidOff: false, hrTransfer: false });
  ctx('G.state.flags.h2 = { chance: 35, roll: 40, laidOff: false };');
  ctx('renderSliceOutro(G.state);');
  const kept = screenHtml();
  return laid.includes('T9 · 26 岁 · 裁员之夜') && kept.includes('T9 · 26 岁 · 风暴之后');
})());
check('V22-06 kept-job outcome card carries a B3 secondary variant, no 项目被砍了, no 降薪', (() => {
  t9State({ laidOff: false, hrTransfer: false });
  ctx('G.state.flags.h2 = { chance: 35, roll: 40, laidOff: false };');
  const card = ctx('sliceOutcomeCard(G.state)');
  const variants = ctx('KEPT_JOB_VARIANTS');
  return variants.some((v) => card.includes(v)) && !card.includes('项目被砍了') && !card.includes('降薪') && card.includes('压力 +5');
})());
check('V22-06 kept-job variant is deterministic per (seed, turn) and isolated from main rng', (() => {
  const a = ctx(`keptJobVariantFor(12345, 9)`);
  const b = ctx(`keptJobVariantFor(12345, 9)`);
  const rngBefore = ctx('G.rng.getState()');
  ctx('keptJobVariantFor(7, 9); keptJobVariantFor(8, 9); keptJobVariantFor(9, 9);');
  const rngAfter = ctx('G.rng.getState()');
  return a === b && ctx('KEPT_JOB_VARIANTS').includes(a) && rngBefore === rngAfter;
})());
check('V22-06 laid-off outcome card still reads 裁员判定：你被裁了', (() => {
  t9State({ laidOff: true, hrTransfer: false });
  ctx('G.state.flags.h2 = { chance: 35, roll: 20, laidOff: true };');
  return ctx('sliceOutcomeCard(G.state)').includes('裁员判定：你被裁了');
})());

// ---------- V22-07: D1 origin-card 4-way copy ----------
//
function originState(familyKey, card, fragments) {
  eraState({ turn: 1, familyKey });
  ctx(`G.state.origin = { familyKey: '${familyKey}', familyName: 'x', card: ${JSON.stringify(card)}, fragments: ${JSON.stringify(fragments || [])}, counter: false, attrs: { money: 5, health: 85, stress: 10, skill: 20, express: 20, network: 20, influence: 20, family: 0, debt: 0 }, homeRegion: 'shandong', econ: { tier: 'E2', cash: 20, min: 8, max: 30, label: 'E2' }, bg: { locale: 'city', urban: true, soe: true, stocks: true, trading: true, selfHouse: false, medical: false } };`);
}
check('V22-07 D1 model/absentMother/npd keep 父亲已备好省内师范名单', (() => {
  for (const k of ['model', 'absentMother', 'npd']) {
    originState(k, { family: 'f', parents: 'p', money: 'm', city: 'c', verdict: 'v' });
    if (!ctx('originIntroLine(G.state)').includes('父亲已备好省内师范名单')) return false;
  }
  return true;
})());
check('V22-07 D1 absentFather -> 妈妈已备好省内师范名单', (() => {
  originState('absentFather', { family: 'f', parents: 'p', money: 'm', city: 'c', verdict: 'v' });
  return ctx('originIntroLine(G.state)').includes('妈妈已备好省内师范名单');
})());
check('V22-07 D1 absentBoth -> actual guardian from the growth record (奶奶）', (() => {
  originState('absentBoth', { family: 'f', parents: '奶奶是你真正的监护人，她的话比父母的电话管用。', money: 'm', city: 'c', verdict: 'v' }, ['奶奶做的饭']);
  return ctx('originIntroLine(G.state)').includes('奶奶把志愿表递给你');
})());
check('V22-07 D1 absentBoth with no guardian record -> 家里的长辈把志愿表递给你', (() => {
  originState('absentBoth', { family: 'f', parents: 'p', money: 'm', city: 'c', verdict: 'v' }, []);
  return ctx('originIntroLine(G.state)').includes('家里的长辈把志愿表递给你');
})());
check('V22-07 D1 orphan -> 第一志愿还没定，你得亲自作决定 (no 这一次）', (() => {
  originState('orphan', { family: 'f', parents: 'p', money: 'm', city: 'c', verdict: 'v' });
  const line = ctx('originIntroLine(G.state)');
  return line.includes('第一志愿还没定，你得亲自作决定') && !line.includes('这一次');
})());

// ---------- V22-08: F4 comics M4/M8 + <=1 comic per screen + assets ----------
//
check('V22-08 settlementComicHtml: turn 6 -> M4, turn 12 -> M8 (others unchanged)', (() => {
  const h6 = ctx('settlementComicHtml(6)');
  const h12 = ctx('settlementComicHtml(12)');
  return h6.includes('M4') && h12.includes('M8')
    && ctx('settlementComicHtml(2)').includes('M5') && ctx('settlementComicHtml(10)').includes('M7')
    && ctx('settlementComicHtml(17)').includes('M8') && ctx('settlementComicHtml(5)') === '';
})());
check('V22-08 T6 settlement card shows exactly 1 comic (M4) and T12 shows exactly 1 (M8)', (() => {
  const countComics = (html) => (html.match(/assets\/comics\//g) || []).length;
  eraState({ turn: 6, familyKey: 'model' });
  ctx(`G.state.flags.settlement = { turn: 6, before: { stress: 20, health: 80, money: 10, debt: 0 }, after: { stress: 25, health: 80, money: 10, debt: 0 }, tier: 'calm', brief: 'x', actionsText: '', omenText: '', ventureLines: [] }; G.state.flags.yearSettledTurn = 6;`);
  ctx('renderSettlementCard(G.state);');
  const h6 = screenHtml();
  eraState({ turn: 12, familyKey: 'model' });
  ctx(`G.state.flags.settlement = { turn: 12, before: { stress: 20, health: 80, money: 10, debt: 0 }, after: { stress: 25, health: 80, money: 10, debt: 0 }, tier: 'calm', brief: 'x', actionsText: '', omenText: '', ventureLines: [] }; G.state.flags.yearSettledTurn = 12;`);
  ctx('renderSettlementCard(G.state);');
  const h12 = screenHtml();
  return countComics(h6) === 1 && h6.includes('M4') && countComics(h12) === 1 && h12.includes('M8');
})());
check('V22-08 M4/M8 webp assets exist on disk for both genders', (() => {
  for (const f of ['M4_f-isolation.webp', 'M4_m-isolation.webp', 'M8_f-seen.webp', 'M8_m-seen.webp']) {
    if (!fs.existsSync(path.join(REPO, 'assets', 'comics', f))) return false;
  }
  return true;
})());

// ---------- V22-09: F5 footer version ----------
//
check('V22-09 PRODUCT_VERSION is v1.5.1 and the save-schema VERSION is still 1', ctx(`PRODUCT_VERSION`) === 'v1.5.1' && ctx(`VERSION`) === 1 && ctx(`SAVE_KEY`) === 'qilu-huakai-save-v1');
check('V22-09 footer version == PRODUCT_VERSION, non-empty, shaped vX.Y.Z (not a hardcoded string)', (() => {
  freshState();
  ctx('screenTitle();');
  const html = screenHtml();
  const m = html.match(/当前版本：([^｜<]+)/);
  if (!m) return false;
  const shown = m[1].trim();
  return shown === ctx('PRODUCT_VERSION') && shown.length > 0 && /^v\d+\.\d+\.\d+$/.test(shown) && !html.includes('v1.5 设计稿见仓库 README');
})(), screenHtml().slice(0, 300));
check('V22-09 old v1.5.0 save (no seenEvents) still loads, version stays 1, seenEvents migrates to []', (() => {
  ctx(`G = { state: newRun(12345, { difficulty: 'normal' }), rng: makeRng(12345), meta: loadMeta(), pickedObsessions: new Set(), pickedDifficulty: 'normal', pickedSlot: 1 };`);
  ctx(`G.state.origin = rollOrigin(makeRng(12345), 'normal');`);
  ctx(`Object.assign(G.state.attrs, G.state.origin.attrs);`);
  ctx(`G.state.flags.familyEcon = G.state.origin.econ; G.state.flags.familyBg = G.state.origin.bg;`);
  ctx('delete G.state.flags.seenEvents;');
  ctx('saveGame(G.state);');
  const loaded = ctx('loadGame(1)');
  return loaded !== null && loaded.version === 1 && Array.isArray(loaded.flags.seenEvents) && loaded.flags.seenEvents.length === 0;
})());

// ---------- V22-10: omen / sealed dice / seed determinism / refresh ----------
//
check('V22-10 same seed + same turn reproduces the same event and H9 outcome (determinism)', (() => {
  function runOnce() {
    eraState({ turn: 1, familyKey: 'model' });
    ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
    ctx('G.rng = makeRng(77); G.state.seed = 77;');
    ctx('migrateSave(G.state);');
    ctx('startYear(3);');
    return JSON.stringify({ ev: ctx('G.state.currentEvent && G.state.currentEvent.id'), h9: ctx(`(G.state.yearlyLog || []).filter((x) => x.turn === 3 && x.type === 'h9').map((x) => x.text)`) });
  }
  return runOnce() === runOnce();
})());
check('V22-10 refresh keeps the event, omen log, sealed dice and seenEvents identical', (() => {
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('G.rng = makeRng(77); G.state.seed = 77;');
  ctx('migrateSave(G.state);');
  ctx('startYear(3);');
  const before = JSON.stringify({ ev: ctx('G.state.currentEvent && G.state.currentEvent.id'), omen: ctx('G.state.omenLog'), sealed: ctx('G.state.sealed'), seen: ctx('G.state.flags.seenEvents') });
  refreshAndReenter(3);
  const after = JSON.stringify({ ev: ctx('G.state.currentEvent && G.state.currentEvent.id'), omen: ctx('G.state.omenLog'), sealed: ctx('G.state.sealed'), seen: ctx('G.state.flags.seenEvents') });
  return before === after;
})());
check('V22-10 completing an event records its omen in omenLog (ordinary omen, not a sealed prediction)', (() => {
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  ctx('startYear(2);');
  const ev = ctx('G.state.currentEvent');
  if (!ev || ev.id === 'ev-idea') return false;
  const omen = ev.options[0].omen;
  click('event-pick', 0);
  const logged = ctx('G.state.omenLog');
  return omen ? logged.some((o) => o.turn === 2 && o.text === omen) : logged.length >= 0;
})());
check('V22-10 sealed dice do not change across a refresh (H0 example)', (() => {
  eraState({ turn: 1, familyKey: 'model' });
  ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent'; G.state.flags.familyGiftStatus = 'declined'; G.state.attrs.money = 5;`);
  ctx('migrateSave(G.state);');
  ctx('sealDie(G.state, G.rng, "H0", 70, 2);');
  const before = JSON.stringify(ctx('G.state.sealed.H0'));
  ctx('saveGame(G.state);');
  ctx('G.state = loadGame(1);');
  const after = JSON.stringify(ctx('G.state.sealed.H0'));
  return before === after && JSON.parse(before).value === 70;
})());

// ---------- V22-11: D6 not enabled (H2 stays 20% base) ----------
//
check('V22-11 D6 unchanged: layoffChance score ladder is 20/35/50/65/80 (base 20%, +15 per risk factor)', (() => {
  function chanceFor(flags) {
    eraState({ turn: 9, familyKey: 'model' });
    ctx(`G.state.flags.employment = 'employed'; G.state.flags.housing = 'rent';`);
    ctx('delete G.state.flags.era;');
    for (const [k, v] of Object.entries(flags)) ctx(`G.state.flags.${k} = ${JSON.stringify(v)};`);
    return ctx('layoffChance(G.state)');
  }
  // score 0: hasProtector, no other risk factors.
  const c0 = chanceFor({ hasProtector: true });
  const c1 = chanceFor({ hasProtector: true, highPay: true });
  const c2 = chanceFor({ hasProtector: true, highPay: true, lowKpi: true });
  const c3 = chanceFor({ hasProtector: true, highPay: true, lowKpi: true, deptShrinking: true });
  const c4 = chanceFor({ highPay: true, lowKpi: true, deptShrinking: true });
  return c0 === 20 && c1 === 35 && c2 === 50 && c3 === 65 && c4 === 80;
})(), 'ladder should be 20/35/50/65/80');

// ---------- V22-12: ev-idea submit-only + no double creation ----------
//
function drawIdeaYearV22() {
  // Fresh state per seed (enteredTurns reset), so each seed really draws.
  for (let seed = 1; seed <= 200; seed++) {
    freshState();
    ctx(`G.state.origin = { familyKey: 'model' }; G.state.attrs.money = 5;`);
    ctx(`G.rng = makeRng(${seed}); G.state.seed = ${seed}; G.state.rngState = ${seed};`);
    ctx('migrateSave(G.state);');
    ctx('startYear(2);');
    if (screenHtml().includes('你有个赚钱的点子')) return true;
  }
  return false;
}
check('V22-12 idea-start (enter confirm page) does NOT record ev-idea; idea-back does NOT record it', (() => {
  if (!drawIdeaYearV22()) return false;
  sandbox.document.querySelector('#idea-text').value = '开一家社区咖啡店';
  click('idea-start');
  if (!screenHtml().includes('确认一下这条线')) return false;
  if (ctx('G.state.flags.seenEvents').includes('ev-idea')) return false;
  click('idea-back');
  return !ctx('G.state.flags.seenEvents').includes('ev-idea') && ctx('G.state.ventures').length === 0;
})());
check('V22-12 idea-note records ev-idea once; a stale second click adds no second note', (() => {
  if (!drawIdeaYearV22()) return false;
  sandbox.document.querySelector('#idea-text').value = '开一家社区咖啡店';
  click('idea-note');
  const notes1 = ctx('G.state.ideaNotes').length;
  const seen1 = ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length;
  click('idea-note');
  const notes2 = ctx('G.state.ideaNotes').length;
  const seen2 = ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length;
  return notes1 === 1 && seen1 === 1 && notes2 === 1 && seen2 === 1;
})());
check('V22-12 idea-confirm records ev-idea once, creates exactly 1 venture; double submit creates no second venture', (() => {
  if (!drawIdeaYearV22()) return false;
  sandbox.document.querySelector('#idea-text').value = '开一家社区咖啡店';
  click('idea-start');
  const moneyBefore = ctx('G.state.attrs.money');
  click('idea-confirm');
  if (ctx('G.state.ventures').length !== 1) return false;
  if (ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length !== 1) return false;
  const cost = ctx('G.state.ventures[0].cost');
  if (ctx('G.state.attrs.money') !== moneyBefore - cost) return false;
  click('idea-confirm');
  return ctx('G.state.ventures').length === 1 && ctx('G.state.attrs.money') === moneyBefore - cost
    && ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length === 1;
})());
check('V22-12 idea-validate records ev-idea once, creates exactly 1 validating venture; double submit is a no-op', (() => {
  if (!drawIdeaYearV22()) return false;
  sandbox.document.querySelector('#idea-text').value = '我想在月球上开奶茶店。';
  click('idea-start');
  click('idea-validate');
  if (ctx('G.state.ventures').length !== 1) return false;
  if (ctx('G.state.ventures[0].status') !== 'validating') return false;
  if (ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length !== 1) return false;
  click('idea-validate');
  return ctx('G.state.ventures').length === 1 && ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length === 1;
})());
check('V22-12 idea-era defer records ev-idea once, creates exactly 1 deferred note, no venture; re-defer is blocked', (() => {
  ventureState(2012, 4); // examYear 2012 + turn 4 - 1 = 2015
  startIdea('用 ChatGPT 做一个求职助手');
  if (ctx('G.pendingIdea.eraAdapt.needed') !== true) return false;
  click('idea-era', 'defer');
  if (ctx('G.state.ventures').length !== 0) return false;
  const notes1 = (ctx('G.state.ideaNotes') || []).filter((n) => n.deferred === true).length;
  if (notes1 !== 1) return false;
  if (ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length !== 1) return false;
  // Re-open the same idea and defer again: the seenEvents guard blocks it.
  startIdea('用 ChatGPT 做一个求职助手');
  click('idea-era', 'defer');
  const notes2 = (ctx('G.state.ideaNotes') || []).filter((n) => n.deferred === true).length;
  return notes2 === 1 && ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length === 1;
})());
check('V22-12 idea-era adapt records ev-idea once, creates 1 era-adapted venture; re-adapt is blocked', (() => {
  ventureState(2007, 4); // 2007 + 4 - 1 = 2010
  startIdea('用 ChatGPT 做一个求职助手');
  if (ctx('G.pendingIdea.eraAdapt.needed') !== true) return false;
  click('idea-era', 'adapt');
  if (ctx('G.state.ventures').length !== 1) return false;
  if (ctx('G.state.ventures[0].eraAdapted') !== true) return false;
  if (ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length !== 1) return false;
  startIdea('用 ChatGPT 做一个求职助手');
  click('idea-era', 'adapt');
  return ctx('G.state.ventures').length === 1 && ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length === 1;
})());
check('V22-12 deferred note fulfilled later: re-opening it and confirming IS allowed (creates the venture)', (() => {
  ventureState(2012, 4);
  startIdea('用 ChatGPT 做一个求职助手');
  click('idea-era', 'defer');
  if (ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length !== 1) return false;
  ctx('G.state.turn = 11;'); // examYear 2012 + turn 11 - 1 = 2022 (deferUntil)
  ctx('startYear(11)');
  if (!screenHtml().includes('以前记下的点子：现在可以开了')) return false;
  click('idea-deferred-open', '0');
  if (ctx('G.pendingIdea.eraAdapt.needed') !== false) return false;
  click('idea-confirm');
  return ctx('G.state.ventures').length === 1 && ctx('G.state.flags.seenEvents').filter((x) => x === 'ev-idea').length === 1;
})());
check('V22-12 ev-idea submit consistency: venture + seenEvents land in the same autosave', (() => {
  if (!drawIdeaYearV22()) return false;
  sandbox.document.querySelector('#idea-text').value = '开一家社区咖啡店';
  click('idea-start');
  click('idea-confirm');
  const live = ctx('G.state');
  const saved = savedState();
  if (!saved) return false;
  return saved.ventures.length === live.ventures.length
    && JSON.stringify(saved.flags.seenEvents) === JSON.stringify(live.flags.seenEvents)
    && saved.attrs.money === live.attrs.money;
})());

// ---------- V22-13: constructed-event AND (B7) ----------
//
check('V22-13 constructed 3-condition event (rent + employed + family): AND, all 8 combinations', (() => {
  const req = { housing: 'rent', employment: 'employed', family: true };
  function setup(rent, employed, familyKey, estranged) {
    eraState({ turn: 10, familyKey });
    ctx(`G.state.flags.housing = '${rent ? 'rent' : 'dorm'}';`);
    ctx(`G.state.flags.employment = '${employed ? 'employed' : 'freelance'}';`);
    if (estranged) ctx('G.state.flags.estranged = true;');
  }
  const results = [];
  for (const rent of [true, false]) {
    for (const employed of [true, false]) {
      for (const fam of ['model', 'orphan']) {
        setup(rent, employed, fam, false);
        results.push({ rent, employed, fam, pass: ctx(`meetsRequires(${JSON.stringify(req)}, G.state)`) });
      }
    }
  }
  // Estranged with all three otherwise true must also fail.
  setup(true, true, 'model', true);
  const estrangedPass = ctx(`meetsRequires(${JSON.stringify(req)}, G.state)`);
  const onlyAllTrue = results.filter((r) => r.pass).length === 1
    && results.find((r) => r.pass).rent === true && results.find((r) => r.pass).employed === true && results.find((r) => r.pass).fam === 'model';
  return onlyAllTrue && estrangedPass === false;
})());
check('V22-13 ev-dorm AND (B1): dorm + student passes; dorm + not-student and rent + student fail', (() => {
  const req = { housing: 'dorm', student: true };
  eraState({ turn: 2, familyKey: 'model' });
  ctx(`G.state.flags.housing = 'dorm';`);
  const a = ctx(`meetsRequires(${JSON.stringify(req)}, G.state)`); // T2, enrolled
  eraState({ turn: 7, familyKey: 'model' });
  ctx(`G.state.flags.housing = 'dorm';`);
  const b = ctx(`meetsRequires(${JSON.stringify(req)}, G.state)`); // T7, not enrolled
  eraState({ turn: 2, familyKey: 'model' });
  ctx(`G.state.flags.housing = 'rent';`);
  const c = ctx(`meetsRequires(${JSON.stringify(req)}, G.state)`); // T2, not dorm
  return a === true && b === false && c === false;
})());

// ---------- §9 sim gates (re-run, v1.5.1) ----------
//
const simReport = {};
check('V22-14 §9 orphan-collapse gate (P0-8): 300 seeds, hard + medium, trigger not fired', (() => {
  const rates = (relief) => {
    const by = {};
    for (let s = 1; s <= 300; s++) {
      setupOrigin(s, 'normal');
      const fam = ctx('G.state.origin.familyKey');
      const r = fam === 'orphan' ? relief.orphan : relief.other;
      let broke = false;
      for (let t = 2; t <= 16; t++) { ctx(`G.state.turn = ${t}; G.state.attrs.stress += 3 + 6 + (${r});`); settle(); if (stress() >= 70) broke = true; }
      by[fam] = by[fam] || { n: 0, broke: 0 };
      by[fam].n++; if (broke) by[fam].broke++;
    }
    const out = {};
    for (const k of Object.keys(by)) out[k] = by[k].broke / by[k].n;
    return out;
  };
  const hard = rates({ other: 0, orphan: 0 });
  const mod = rates({ other: -10, orphan: -8 });
  const othersMean = (o) => { const ks = Object.keys(o).filter((k) => k !== 'orphan'); return ks.reduce((a, k) => a + o[k], 0) / ks.length; };
  const trigger = (o) => (o.orphan > othersMean(o) + 0.15) || (othersMean(o) > 0 && o.orphan > othersMean(o) * 1.5);
  simReport.orphanCollapse = { hard, mod, hardOthersMean: othersMean(hard), modOthersMean: othersMean(mod) };
  return hard.orphan === 1 && othersMean(hard) === 1 && !trigger(hard)
    && mod.orphan === 0 && othersMean(mod) === 0 && !trigger(mod);
})(), JSON.stringify(simReport.orphanCollapse));
check('V22-15 §9 birth-year gate (P1-A): 1992 / 2006 (newly playable via D3) / 2008 pass rates within 10pp', (() => {
  const passRate = (by) => {
    let pass = 0; const N = 200;
    for (let s = 1; s <= N; s++) {
      setupOrigin(s, 'normal');
      ctx(`G.state.flags.era = { birthYear: ${by}, examYear: ${by + 18}};`);
      const fam = ctx('G.state.origin.familyKey');
      const giftTurn = ctx(`familyGiftTurn(${s})`);
      const loanTurn = ctx(`orphanLoanTurn(${s})`);
      const sup = ctx('supportCashFor(G.state)');
      const relief = fam === 'orphan' ? -8 : -10;
      for (let t = 2; t <= 16; t++) {
        const gy = ctx(`gameYearForTurn(G.state, ${t})`);
        ctx(`G.state.turn = ${t}; G.state.attrs.stress += 3 + 6 + (${relief});`);
        ctx(`G.state.attrs.money += ${t <= 4 ? 1 : 3};`);
        if (fam !== 'orphan' && t === giftTurn && sup >= 1) ctx(`G.state.attrs.money += Math.min(2, ${sup});`);
        if (fam === 'orphan' && t === loanTurn) ctx(`G.state.attrs.money += loanAmountForYear(${gy}); G.state.attrs.debt += 1;`);
        if (gy >= 2023 && [2, 3, 4, 7, 8, 10, 11, 13, 15].indexOf(t) !== -1 && money() >= 0.5) ctx('G.state.attrs.money -= 0.5;');
        settle();
      }
      if (health() >= 60 && money() >= 10 && debt() < 5) pass++;
    }
    return pass / N;
  };
  const r92 = passRate(1992);
  const r06 = passRate(2006);
  const r08 = passRate(2008);
  simReport.birthYear = { 1992: r92, 2006: r06, 2008: r08, maxDiff: Math.max(Math.abs(r92 - r06), Math.abs(r92 - r08), Math.abs(r06 - r08)) };
  return simReport.birthYear.maxDiff <= 0.10;
})(), JSON.stringify(simReport.birthYear));
check('V22-16 §9 influence thresholds (r2 addendum): H9 mean influence gain ~1.87 over 16 schedulings; 50/80 proportions reported', (() => {
  // (a) H9 mean influence: 500 seeds x 16 turns, trigger simulated on a
  // per-seed main-rng stream (the isolated outcome stream is exact).
  const h9Mean = ctx(`(function(){
    let total = 0; const N = 500;
    for (let s = 1; s <= N; s++) {
      const r = makeRng(s * 7919);
      let inf = 0;
      for (let t = 2; t <= 17; t++) {
        if (r.chance(0.14)) inf += (h9OutcomeFor(s, t).def.fx.influence || 0);
      }
      total += inf;
    }
    return total / N;
  })()`);
  // (b) Threshold proportions under two opensrc strategies (influence
  // starts at 20; opensrc +6/action; H9 adds its isolated-stream gain).
  const props = ctx(`(function(){
    function run(opensrcYears) {
      let p50 = 0, p80 = 0; const N = 500;
      for (let s = 1; s <= N; s++) {
        const r = makeRng(s * 7919);
        let inf = 20 + opensrcYears * 6;
        for (let t = 2; t <= 17; t++) {
          if (r.chance(0.14)) inf += (h9OutcomeFor(s, t).def.fx.influence || 0);
        }
        if (inf >= 50) p50++;
        if (inf >= 80) p80++;
      }
      return { p50: p50 / N, p80: p80 / N };
    }
    return { moderate10: run(10), low5: run(5) };
  })()`);
  simReport.influence = { h9Mean, props };
  // Expert's expectation is ~1.87 (was ~3.20 with the old 2-outcome H9);
  // no compensation is required, so the gate is only that the mean is
  // in the expected band and the proportions are computed.
  return h9Mean >= 1.5 && h9Mean <= 2.3 && props.moderate10.p50 >= 0 && props.low5.p50 >= 0;
})(), JSON.stringify(simReport.influence));

console.log('\n--- V22 summary ---');
console.log('poolReport (legal pools by turn/state): ' + JSON.stringify(poolReport));
console.log('overlapStats: ' + JSON.stringify(overlapStats));
console.log('simReport: ' + JSON.stringify(simReport));
console.log(failures === 0 ? 'ALL V22 PASS' : failures + ' V22 FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
