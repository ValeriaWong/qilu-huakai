'use strict';
// v1.5.0 graphicalization tests (V21-xx): WebP assets (58, sizes, gender
// mapping), gender toggle, fullscreen CG gates (exactly 6, ≤1/turn),
// scene/comic/avatar placements, five-segment mapping, CG gallery,
// no external image URLs. Footer convention: v1.5.
//   Harness: same vm sandbox + DOM stub as test-v20.
//   Deferred (recorded, not silently dropped): M4 has no third screen in
//     the T6 flow (choice + result only), so it has no v4-compliant slot
//     in v1.5.0; M8's T12 slot is deferred for the same reason (T12 has
//     only choice + signed screens). Both assets exist and are wired for
//     a later pass.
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
// Start a generic year without the money-settle card intercepting: the
// family gift event is seed-fixed to T2–T4, so mark it settled.
function startGenericYear(t) {
  eraState({ turn: t - 1 });
  ctx(`G.state.flags.familyGiftStatus = 'declined';`);
  ctx(`startYear(${t});`);
}

// ---------- A. WebP assets on disk ----------
// Canonical webp names (from the gpt-image-prompts-v4-patch gender map).
const EXPECTED = {
  scenes: ['H1_f-home-morning', 'H1_m-home-morning', 'K1-t1-gaokao', 'K2-t5-graduation', 'K3-t9-layoff', 'K4_f-t14-crossroads', 'K4_m-t14-crossroads', 'K5-t18-settlement', 'S1-campus-morning', 'S2-office-night', 'S3-city-life-dusk', 'S4-startup-night', 'S5-family-living-dusk', 'S6-hospital-corridor', 'S7-terminus-sunrise', 'S8_f-rooftop-dusk', 'S8_m-rooftop-dusk'],
  cg: ['C1-t1-signing', 'C2_f-t9-shock', 'C2_m-t9-shock', 'C3_f-t12-love', 'C3_m-t12-love', 'C4_f-t14-bet', 'C4_m-t14-bet', 'C5-t17-letter', 'C6_f-t18-sunrise', 'C6_m-t18-sunrise'],
  comics: ['M1_f-pua', 'M1_m-pua', 'M2_f-anxiety', 'M2_m-anxiety', 'M3_f-fight', 'M3_m-fight', 'M4_f-isolation', 'M4_m-isolation', 'M5_f-invisible', 'M5_m-invisible', 'M6_f-stage-fear', 'M6_m-stage-fear', 'M7_f-solitude', 'M7_m-solitude', 'M8_f-seen', 'M8_m-seen'],
  avatars: ['A1-father', 'A2-mother', 'A3-mentor', 'A4-laochen', 'A5-hr', 'A6-roommate', 'A7-lover', 'A8-partner'],
  memory: ['G1-fireflies', 'G2-bicycle', 'G3-food-stall', 'G4_f-umbrella', 'G4_m-umbrella', 'G5-ticket', 'G6-flower'],
};
const SIZE_TARGET = { scenes: 200 * 1024, cg: 300 * 1024, avatars: 100 * 1024, comics: 250 * 1024, memory: 150 * 1024 };
function assetFiles(dir) {
  return fs.readdirSync(path.join(REPO, 'assets', dir)).filter((f) => f.endsWith('.webp')).sort();
}
check('V21-01 assets/ holds exactly 58 webp files (17 scenes / 10 cg / 16 comics / 8 avatars / 7 memory)', (() => {
  const counts = {};
  let total = 0;
  for (const dir of Object.keys(EXPECTED)) { counts[dir] = assetFiles(dir).length; total += counts[dir]; }
  return total === 58 && counts.scenes === 17 && counts.cg === 10 && counts.comics === 16 && counts.avatars === 8 && counts.memory === 7;
})(), JSON.stringify(Object.fromEntries(Object.keys(EXPECTED).map((d) => [d, assetFiles(d).length]))));
check('V21-02 every expected webp file exists at its canonical path', (() => {
  const missing = [];
  for (const dir of Object.keys(EXPECTED)) {
    for (const stem of EXPECTED[dir]) {
      if (!fs.existsSync(path.join(REPO, 'assets', dir, stem + '.webp'))) missing.push(dir + '/' + stem);
    }
  }
  return missing.length === 0;
})());
check('V21-03 every webp file is within its size target', (() => {
  const over = [];
  for (const dir of Object.keys(EXPECTED)) {
    for (const f of assetFiles(dir)) {
      const size = fs.statSync(path.join(REPO, 'assets', dir, f)).size;
      if (size > SIZE_TARGET[dir]) over.push(`${dir}/${f} ${Math.round(size / 1024)}KB > ${SIZE_TARGET[dir] / 1024}KB`);
    }
  }
  return over.length === 0;
})(), (() => {
  const over = [];
  for (const dir of Object.keys(EXPECTED)) {
    for (const f of assetFiles(dir)) {
      const size = fs.statSync(path.join(REPO, 'assets', dir, f)).size;
      if (size > SIZE_TARGET[dir]) over.push(`${dir}/${f} ${Math.round(size / 1024)}KB`);
    }
  }
  return over.join('; ');
})());
// Gender mapping: 16 two-version items each have _f and _m; the three
// unsuffixed base files map as specified (H1 male, C2 female, C6 female);
// no unsuffixed H1/C2/C6 webp exists; single-version items have no
// _f/_m variants.
check('V21-04 gender mapping complete: 16 two-version items each have _f and _m', (() => {
  const twoVersion = ['H1', 'C2', 'C6', 'S8', 'K4', 'C3', 'C4', 'G4', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'];
  const all = [];
  for (const dir of Object.keys(EXPECTED)) all.push(...assetFiles(dir).map((f) => f.replace(/\.webp$/, '')));
  return twoVersion.every((k) => all.includes(all.find((n) => n.startsWith(k + '_f')) || '') && all.some((n) => n.startsWith(k + '_f-')) && all.some((n) => n.startsWith(k + '_m-')));
})());
check('V21-05 the three base files map as specified (H1 male, C2 female, C6 female), no unsuffixed H1/C2/C6 webp', (() => {
  const all = [];
  for (const dir of Object.keys(EXPECTED)) all.push(...assetFiles(dir));
  return !all.includes('H1-home-morning.webp') && !all.includes('C2-t9-shock.webp') && !all.includes('C6-t18-sunrise.webp')
    && all.includes('H1_m-home-morning.webp') && all.includes('C2_f-t9-shock.webp') && all.includes('C6_f-t18-sunrise.webp');
})());
check('V21-06 single-version items have no _f/_m variants', (() => {
  const single = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'K1', 'K2', 'K3', 'K5', 'C1', 'C5', 'G1', 'G2', 'G3', 'G5', 'G6'];
  const all = [];
  for (const dir of Object.keys(EXPECTED)) all.push(...assetFiles(dir).map((f) => f.replace(/\.webp$/, '')));
  return single.every((k) => !all.some((n) => n.startsWith(k + '_f') || n.startsWith(k + '_m')));
})());

// ---------- B. JS asset map vs disk ----------
check('V21-07 VISUAL_ASSETS has exactly 42 keys (16 two-version + 26 single) and every visualSrc resolves to an existing relative assets/ path for both genders', (() => {
  const keys = ctx('Object.keys(VISUAL_ASSETS)');
  if (keys.length !== 42) return false;
  for (const g of ['m', 'f']) {
    ctx(`setVisualGender('${g}')`);
    for (const k of keys) {
      const src = ctx(`visualSrc('${k}')`);
      if (typeof src !== 'string' || !src.startsWith('assets/') || src.includes('http') || src.includes('//')) return false;
      if (!fs.existsSync(path.join(REPO, src))) return false;
    }
  }
  ctx(`setVisualGender('m')`);
  return true;
})(), ctx('Object.keys(VISUAL_ASSETS).length') + ' keys; ' + (() => { const bad = []; for (const g of ['m', 'f']) { ctx(`setVisualGender('${g}')`); for (const k of ctx('Object.keys(VISUAL_ASSETS)')) { const s = ctx(`visualSrc('${k}')`); if (!fs.existsSync(path.join(REPO, s))) bad.push(g + ':' + s); } } ctx(`setVisualGender('m')`); return bad.join(','); })());

// ---------- C. Gender toggle ----------
check('V21-08 gender defaults to male: visualSrc(H1) is H1_m, visualSrc(C2) is C2_m, visualSrc(C6) is C6_m', ctx(`visualGender()`) === 'm' && ctx(`visualSrc('H1')`).includes('H1_m-home-morning') && ctx(`visualSrc('C2')`).includes('C2_m-t9-shock') && ctx(`visualSrc('C6')`).includes('C6_m-t18-sunrise'));
check('V21-09 setVisualGender(f): H1_f, C2_f (base file is female), C6_f (base file is female); single-version S1 identical for both genders; persisted in localStorage (qilu-visual-gender)', (() => {
  ctx(`setVisualGender('f')`);
  const a = ctx(`visualSrc('H1')`).includes('H1_f-home-morning') && ctx(`visualSrc('C2')`).includes('C2_f-t9-shock') && ctx(`visualSrc('C6')`).includes('C6_f-t18-sunrise');
  const s1f = ctx(`visualSrc('S1')`);
  ctx(`setVisualGender('m')`);
  const s1m = ctx(`visualSrc('S1')`);
  return a && s1f === s1m && ctx(`localStorage.getItem('qilu-visual-gender')`) === 'm';
})());
check('V21-10 title screen: H1 hero + gender toggle chips + metro line + CG gallery button; toggling gender swaps H1 and preserves obsession picks', (() => {
  freshState();
  ctx('screenTitle();');
  const before = screenHtml();
  if (!before.includes('H1_m-home-morning') || !before.includes('data-act="gender-pick"') || !before.includes('metro-line') || !before.includes('data-act="cg-gallery"')) return false;
  click('obsession', 'money');
  click('gender-pick', 'f');
  const after = screenHtml();
  const pickedKept = ctx('G.pickedObsessions.has("money")');
  click('gender-pick', 'm');
  return after.includes('H1_f-home-morning') && pickedKept && screenHtml().includes('H1_m-home-morning');
})(), screenHtml().slice(0, 200));
check('V21-11 title footer reads the product version (v1.5.1, F5: rendered from PRODUCT_VERSION)', (() => { freshState(); ctx('screenTitle();'); return screenHtml().includes('当前版本：v1.5.1'); })());

// ---------- D. Fullscreen CG gates ----------
check('V21-12 VISUAL_CG is exactly 6 entries (C1–C6), each with title + caption, only C2 has flash; the ≤1-per-turn mapping is covered behaviorally by V21-14–19 (one gate per turn: C1 T1, C2 T9, C3 T12, C4 T14, C5 T17, C6 T18)', (() => {
  const ids = ctx('Object.keys(VISUAL_CG)');
  if (ids.length !== 6 || JSON.stringify(ids.sort()) !== JSON.stringify(['C1', 'C2', 'C3', 'C4', 'C5', 'C6'])) return false;
  for (const id of ids) {
    const e = ctx(`VISUAL_CG['${id}']`);
    if (!e.title || !e.caption) return false;
  }
  return ctx(`VISUAL_CG['C2'].flash`) === true && ctx(`VISUAL_CG['C1'].flash`) !== true && ctx(`VISUAL_CG['C6'].flash`) !== true;
})(), JSON.stringify(ctx('Object.keys(VISUAL_CG)')));
check('V21-13 cgGate shows the CG once and only once per run; cg-continue runs the stored next', (() => {
  freshState();
  const shown1 = ctx(`cgGate('C1', () => {})`);
  const html1 = screenHtml();
  click('cg-continue');
  const shown2 = ctx(`cgGate('C1', () => {})`);
  return shown1 === true && html1.includes('fullscreen-cg') && shown2 === false;
})());
check('V21-14 C1 gate on screenT1: CG screen (no flash) then T1 score card with K1 scene header', (() => {
  eraState();
  ctx(`G.state.flags.gaokao = { region: 'shandong', base: 500, line1: 442, specialLine: 525 };`);
  ctx('screenT1();');
  const gate = screenHtml();
  click('cg-continue');
  const after = screenHtml();
  return gate.includes('fullscreen-cg') && gate.includes('C1-t1-signing') && !gate.includes('cg-flash') && after.includes('K1-t1-gaokao') && after.includes('一段线 442');
})());
check('V21-15 C2 gate on enterSlice: CG screen with flash, then step 0 with K3 + A4, step 1 with M2 + A5 (no scene on the comic step)', (() => {
  t9State();
  ctx('enterSlice()');
  const gate = screenHtml();
  click('cg-continue');
  const step0 = screenHtml();
  click('slice-pick', '0');
  click('slice-next');
  const step1 = screenHtml();
  return gate.includes('fullscreen-cg') && gate.includes('C2_m-t9-shock') && gate.includes('cg-flash')
    && step0.includes('K3-t9-layoff') && step0.includes('A4-laochen') && !step0.includes('comic-card')
    && step1.includes('comic-card') && step1.includes('M2_m-anxiety') && step1.includes('A5-hr') && !step1.includes('scene-head');
})(), screenHtml().slice(0, 200));
check('V21-16 C3 gate on startYear(12): CG then T12 screen with S3 scene + A7 avatar, no comic on the choice screen', (() => {
  t9State();
  ctx('startYear(12)');
  const gate = screenHtml();
  click('cg-continue');
  const after = screenHtml();
  return gate.includes('C3_m-t12-love') && after.includes('S3-city-life-dusk') && after.includes('A7-lover') && after.includes('关系锁定') && !after.includes('comic-card');
})());
check('V21-17 C4 gate on startYear(14): CG then T14 screen with K4 scene', (() => {
  t9State();
  ctx('startYear(14)');
  const gate = screenHtml();
  click('cg-continue');
  const after = screenHtml();
  return gate.includes('C4_m-t14-bet') && after.includes('K4_m-t14-crossroads') && after.includes('押注');
})());
check('V21-18 C5 gate on startYear(17): CG then generic T17 screen with G5 scene', (() => {
  t9State();
  ctx('startYear(17)');
  const gate = screenHtml();
  click('cg-continue');
  const after = screenHtml();
  return gate.includes('C5-t17-letter') && after.includes('G5-ticket');
})());
check('V21-19 C6 gate on startYear(18): CG then T18 screen with K5 scene', (() => {
  t9State();
  ctx('startYear(18)');
  const gate = screenHtml();
  click('cg-continue');
  const after = screenHtml();
  return gate.includes('C6_m-t18-sunrise') && after.includes('K5-t18-settlement');
})());

// ---------- E. Scene placements (v4 placement map; T7/T8/T10/T11/T13/T15
//     named only by description — closest file picked, thematic match) ----------
// T2–T4 S1, T5 K2, T6 S2, T7 S2, T8 S3, T9 K3, T10 S3, T11 S4, T12 S3,
// T13 S5, T14 K4, T15 S2, T16 S6, T17 G5, T18 K5, T1 K1.
check('V21-20 generic years map to the v4 scenes: T2 S1, T7 S2, T8 S3, T11 S4, T13 S5, T15 S2', (() => {
  const want = { 2: 'S1-campus-morning', 7: 'S2-office-night', 8: 'S3-city-life-dusk', 11: 'S4-startup-night', 13: 'S5-family-living-dusk', 15: 'S2-office-night' };
  for (const t of Object.keys(want)) {
    startGenericYear(Number(t));
    if (!screenHtml().includes(want[t])) return false;
  }
  return true;
})(), screenHtml().slice(0, 200));
check('V21-21 S0 title H1; S1 dice screen has no image (dice is the visual focus); S2 origin shows A1+A2; S3 fragments show the G1–G6 strip', (() => {
  freshState();
  ctx('screenTitle();');
  if (!screenHtml().includes('H1_m-home-morning')) return false;
  eraState();
  ctx('screenDice();');
  if (screenHtml().includes('<img')) return false;
  ctx('screenOrigin();');
  const origin = screenHtml();
  if (!origin.includes('A1-father') || !origin.includes('A2-mother')) return false;
  ctx('screenFragments();');
  const frag = screenHtml();
  return ['G1-fireflies', 'G2-bicycle', 'G3-food-stall', 'G4_m-umbrella', 'G5-ticket', 'G6-flower'].every((k) => frag.includes(k));
})(), screenHtml().slice(0, 200));
check('V21-22 T5 K2, T6 S2, T5 clinical K2, abroad year S1, return pick clinical S6 / abroad S2', (() => {
  eraState();
  ctx(`G.state.major = { name: '计算机科学与技术' }; G.state.flags.majorK = 1;`);
  ctx('screenT5();');
  if (!screenHtml().includes('K2-t5-graduation')) return false;
  t9State();
  ctx('screenT6();');
  if (!screenHtml().includes('S2-office-night')) return false;
  eraState();
  ctx(`G.state.major = { name: '临床医学' };`);
  ctx('screenT5Clinical();');
  if (!screenHtml().includes('K2-t5-graduation')) return false;
  eraState();
  ctx(`G.state.flags.abroad = { funding: 'family' };`);
  ctx('screenAbroadYear();');
  if (!screenHtml().includes('S1-campus-morning')) return false;
  eraState();
  ctx(`screenReturnJobPick('clinical');`);
  if (!screenHtml().includes('S6-hospital-corridor')) return false;
  eraState();
  ctx(`screenReturnJobPick('abroad');`);
  return screenHtml().includes('S2-office-night');
})(), screenHtml().slice(0, 200));
check('V21-23 origin avatars gate on familyKey: model both, orphan neither, absentFather mother only, absentMother father only', (() => {
  eraState({ familyKey: 'model' });
  ctx('screenOrigin();');
  const model = screenHtml();
  eraState({ familyKey: 'orphan' });
  ctx('screenOrigin();');
  const orphan = screenHtml();
  eraState({ familyKey: 'absentFather' });
  ctx('screenOrigin();');
  const noFather = screenHtml();
  eraState({ familyKey: 'absentMother' });
  ctx('screenOrigin();');
  const noMother = screenHtml();
  return model.includes('A1-father') && model.includes('A2-mother')
    && !orphan.includes('A1-father') && !orphan.includes('A2-mother')
    && !noFather.includes('A1-father') && noFather.includes('A2-mother')
    && noMother.includes('A1-father') && !noMother.includes('A2-mother');
})());

// ---------- F. Comics (inner monologue only, ≤1 per screen, never on the
//     same screen as a scene header) ----------
check('V21-24 settlement comics: T2/T3/T4 M5, T10 M7, T17 M8', (() => {
  startGenericYear(2);
  ctx('endYear();');
  if (!screenHtml().includes('M5_m-invisible')) return false;
  startGenericYear(3);
  ctx('endYear();');
  if (!screenHtml().includes('M5_m-invisible')) return false;
  t9State();
  ctx('startYear(10);');
  ctx('endYear();');
  if (!screenHtml().includes('M7_m-solitude')) return false;
  t9State();
  ctx('startYear(17);');
  click('cg-continue');
  ctx('endYear();');
  return screenHtml().includes('M8_m-seen');
})(), screenHtml().slice(0, 200));
check('V21-25 T6 result shows M1 (not M4 — M4 deferred, no third screen in the T6 flow)', (() => {
  t9State();
  ctx('screenT6();');
  click('t6-pick', 'li');
  const html = screenHtml();
  return html.includes('M1_m-pua') && html.includes('comic-card') && !html.includes('M4_m-isolation');
})());
check('V21-26 signed screens: T12 M3 (no scene), T14 M6 + A8 startup (no scene), T16 M7 (no scene)', (() => {
  t9State();
  ctx(`G.state.commitments.D = { text: '关系槽：伴侣（结婚）· 与家里保持亲近', signedAt: 'T12', dueTurn: 13, snapshot: {} };`);
  ctx('showT12Signed(G.state);');
  const t12 = screenHtml();
  if (!t12.includes('M3_m-fight') || t12.includes('scene-head')) return false;
  t9State();
  ctx(`G.state.commitments.E = { text: '押注：创业', signedAt: 'T14', dueTurn: 16, snapshot: { line: 'startup', chance: 55, roll: 30, staked: 10, skill: 70, network: 60, money: 40, tier: 'calm' } };`);
  ctx('showT14Signed(G.state);');
  const t14 = screenHtml();
  if (!t14.includes('M6_m-stage-fear') || !t14.includes('A8-partner') || t14.includes('scene-head')) return false;
  t9State();
  ctx(`G.state.commitments.E = { text: '押注：创业', signedAt: 'T14', dueTurn: 16, snapshot: { line: 'startup', chance: 55, roll: 30, staked: 10, skill: 70, network: 60, money: 40, tier: 'calm' } };
    G.state.commitments.F = { text: '照护：经济支持', signedAt: 'T16', dueTurn: 17, snapshot: {} };
    G.state.flags.eResult = { success: true };
    G.state.flags.fResult = { pass: true, met: ['money', 'partner'] };
    G.state.flags.careSubjectFor = 'parents';`);
  ctx('showT16Signed(G.state);');
  const t16 = screenHtml();
  return t16.includes('M7_m-solitude') && !t16.includes('scene-head');
})(), screenHtml().slice(0, 200));

// ---------- G. Event avatars ----------
check('V21-27 event avatars: ev-mentor A3, ev-rent A6, ev-friend none', (() => {
  eraState();
  const mentor = ctx(`eventCardHtml({ id: 'ev-mentor', title: '学长来信', body: 'x', options: [{ text: '回信', act: 'ev-mentor-reply' }] }, G.state)`);
  const rent = ctx(`eventCardHtml({ id: 'ev-rent', title: '房东涨租', body: 'x', options: [{ text: '谈', act: 'ev-rent-talk' }] }, G.state)`);
  const friend = ctx(`eventCardHtml({ id: 'ev-friend', title: '老友', body: 'x', options: [{ text: '聊', act: 'ev-friend-chat' }] }, G.state)`);
  return mentor.includes('A3-mentor') && rent.includes('A6-roommate') && !friend.includes('<img');
})());

// ---------- H. Five-segment mapping ----------
check('V21-28 segForState: morning 0/1/5/12/17/18, daily 2–4/7/10/11/13, dusk 8/15/16, night 6/9/14, slice mode night', (() => {
  const want = { 0: 'morning', 1: 'morning', 2: 'daily', 3: 'daily', 4: 'daily', 5: 'morning', 6: 'night', 7: 'daily', 8: 'dusk', 9: 'night', 10: 'daily', 11: 'daily', 12: 'morning', 13: 'daily', 14: 'night', 15: 'dusk', 16: 'dusk', 17: 'morning', 18: 'morning' };
  for (const t of Object.keys(want)) {
    if (ctx(`segForState({ turn: ${t} })`) !== want[t]) return false;
  }
  return ctx(`segForState({ turn: 9, mode: 'slice' })`) === 'night' && ctx(`segForState(null)`) === 'morning';
})());

// ---------- I. CG gallery ----------
check('V21-29 CG gallery: empty seen-list locks all 6 without titles; seen C1 shows its image + re-view; cg-view renders it; cg-back returns to title', (() => {
  freshState();
  // The seen-list is shared across this file's checks (earlier gates
  // already marked C1), so clear it first to test the empty state.
  ctx(`localStorage.removeItem('qilu-cg-seen')`);
  ctx('screenTitle();');
  click('cg-gallery');
  const locked = screenHtml();
  if ((locked.match(/未解锁/g) || []).length !== 6 || locked.includes('C1-t1-signing') || locked.includes('第一张承诺卡')) return false;
  ctx(`markCgSeen('C1')`);
  click('cg-gallery');
  const seen = screenHtml();
  if (!seen.includes('C1-t1-signing') || !seen.includes('重看这张')) return false;
  click('cg-view', 'C1');
  const view = screenHtml();
  if (!view.includes('C1-t1-signing') || !view.includes('fullscreen-cg')) return false;
  click('cg-back');
  return screenHtml().includes('歧路花开');
})());
check('V21-30 CG seen-state lives in localStorage (qilu-cg-seen), not in the save', (() => {
  const raw = ctx(`localStorage.getItem('qilu-cg-seen')`);
  return raw && JSON.parse(raw).includes('C1') && !JSON.stringify(ctx('G.state')).includes('cg-seen');
})());

// ---------- J. No external requests ----------
check('V21-31 no external image URLs: no http(s)://, no src="http, no src="//, no url(http in game.js, styles.css, index.html', (() => {
  for (const f of ['js/game.js', 'styles.css', 'index.html']) {
    const src = fs.readFileSync(path.join(REPO, f), 'utf8');
    if (src.includes('http://') || src.includes('https://') || src.includes('src="http') || src.includes("src='http") || src.includes('src="//') || src.includes('url(http')) return false;
  }
  return true;
})());
check('V21-32 every <img src> in rendered screens is a relative assets/ path', (() => {
  const screens = [];
  freshState(); ctx('screenTitle();'); screens.push(screenHtml());
  eraState(); ctx('screenOrigin();'); screens.push(screenHtml());
  t9State(); ctx('enterSlice()'); screens.push(screenHtml());
  for (const html of screens) {
    for (const m of html.matchAll(/src="([^"]*)"/g)) {
      if (!m[1].startsWith('assets/')) return false;
    }
  }
  return true;
})());

console.log(failures === 0 ? 'ALL PASS' : failures + ' FAILURES');
process.exit(failures === 0 ? 0 : 1);
