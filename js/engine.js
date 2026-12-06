'use strict';
/**
 * Game engine for 《歧路花开》 v5 — state, seeded RNG, sealed dice, save/load.
 *
 * Fairness rule (from the design doc): a die is rolled ONCE, at the moment a
 * commitment is signed, and written into the save. The reveal stage only
 * reads the stored value — it never re-rolls. The RNG stream position is
 * persisted too, so a reload cannot change any future roll either.
 *
 * 征兆 (omens, v1.2 P0-5): when a die is sealed, 1–3 omen lines are
 * generated FROM the sealed value. Each die has a small set of verifiable
 * claims about its value (see omenTrueClaim / OMEN_TEXTS below): an omen
 * is accurate with 65% probability (rolled once, stored) — an accurate
 * omen states the TRUE claim (signalFor), a misleading one states a
 * DIFFERENT claim (misleadingSignalFor). For multi-category dice the
 * misleading claim is one of the OTHER categories, never a boolean
 * negation of the true claim. The stored `accurate` flag is therefore a
 * property of the text-vs-value correspondence, not a coin-flip label
 * on a fixed text (the v1.1 bug: the text never corresponded to the
 * value at all). The player sees only the text; the truth is revealed
 * at 兑现 time, per omen.
 */
const SAVE_KEY = 'qilu-huakai-save-v1';
const META_KEY = 'qilu-huakai-meta-v1';
const VERSION = 1; // 存档 schema 版本——只用于存档兼容判定，绝不随产品版本改。
// v1.5.1 (F5)：页面显示的产品版本。唯一来源：页脚从这里渲染，不在
// 别处硬编码版本号。改这里不会动存档 schema（VERSION 仍是 1），
// seenEvents 作为版本 1 存档的可选新增字段迁移。
const PRODUCT_VERSION = 'v1.5.1';

function blankAttrs() {
  return { money: 0, health: 70, skill: 20, express: 20, network: 20, influence: 20, stress: 20, debt: 0, family: 0 };
}

function newRun(seed, opts) {
  return {
    version: VERSION,
    seed,
    rngState: seed >>> 0,
    runNumber: opts.runNumber || 1,
    slot: opts.slot || 1,
    mode: opts.mode || 'full', // 'full' = S0->T9, 'slice' = straight to the 26-year-old slice
    difficulty: opts.difficulty || 'normal',
    obsessions: opts.obsessions || [],
    age: 18,
    turn: 0, // T0 = opening; T1..T9 = years
    ap: 3,
    attrs: blankAttrs(),
    origin: null,       // { familyKey, card, fragments, counterShown }
    rewrite: null,      // { text, tags, origin } when S4-A was used
    sealed: {},         // name -> { value, rolledAt, omens: [{text, true}] }
    commitments: {},    // id -> { text, signedAt, snapshot, dueTurn }
    omenLog: [],        // { turn, text } — every omen ever shown, for兑现回放
    lessons: [],        // 教训卡 (cross-run, information only)
    flags: { seenEvents: [] }, // v1.5.1 (F1)：本局已完成事件去重。新局即带 []，与 migrateSave 对旧存档的默认值一致，存档往返不改形状。
    yearlyLog: [],      // settlement cards
    decisions: {},      // T9 slice decisions
    ventures: [],       // 赚钱点子的专属线（可经营项目）
    ideaNotes: [],      // 记下来、还没开始的点子
    finished: false,
    createdAt: new Date().toISOString(),
  };
}

// ---- persistence ----
// v1.2 (P1-8): three mutually isolated save slots. Each slot has its own
// key; switching slots never overwrites another run. Slot 1 keeps the
// legacy key as a fallback so v1.1 saves still load.
function saveKeyForSlot(slot) {
  const n = Number(slot) || 1;
  return n === 1 ? SAVE_KEY : 'qilu-huakai-save-v1-slot-' + n;
}

function saveGame(state) {
  try {
    localStorage.setItem(saveKeyForSlot(state.slot || 1), JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

function loadGame(slot) {
  try {
    // Slot 1 IS the legacy key, so a v1.1 save loads as slot 1 with no
    // extra fallback — and no other slot can ever read it (isolation).
    const raw = localStorage.getItem(saveKeyForSlot(slot || 1));
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.version !== VERSION) return null;
    // v1.4.4：迁移即保存——迁移改了状态就同一加载内落盘，否则两次
    // 加载之间没有手动保存会重复追加迁移记录。
    const before = JSON.stringify(s);
    migrateSave(s);
    if (JSON.stringify(s) !== before) saveGame(s);
    return s;
  } catch (e) {
    return null;
  }
}

// v1.4.4 (P0-3)：T4 住房迁移标注，文案一字不差。
const RENT_MIGRATION_NOTE = 'T4 迁移：住房状态由租房恢复为宿舍（旧存档房东事件已结算，不追溯）。';

// ---- v1.4: 旧存档迁移层 ----
// 只补分类、不发明数值：缺失的字段按“未定”标记，由 UI 或后续流程
// 补填，绝不靠放宽判定条件来兼容。
//   (a) 已封存 H5 的 v1.3 存档没有 sealedCareSubject → 从 T13 已写
//       的 flags.careSubject 回填（同一值），T16 读封存记录才有依据。
//   (b) 教培行业细分缺失的 jobProfile（v1.1 存档只有 jobIndustry，
//       或 v1.2 存档的 subsector 为 null）→ 不猜细分，标
//       flags.subsectorMissing，由 T9 切片入口的补填屏请玩家补选；
//       补选前 t9IndustryAdjustment 按未知细分返回 0。
//       没有 jobProfile 但 jobIndustry 是“教培”的旧存档，先建一个
//       空壳 jobProfile（不编年薪：salaryAnnual 为 null 时补偿走
//       默认值 8 万，见 severancePay），再标缺失。
function migrateSave(s) {
  if (!s || !s.flags) return s;
  // v1.5.1 (F1)：seenEvents 迁移。旧存档没有该字段时默认 []，不猜测
  // 历史事件——升级后的旧局可能再次遇到过去的事件，接受这一点。
  if (!Array.isArray(s.flags.seenEvents)) s.flags.seenEvents = [];
  if (s.sealed && s.sealed.H5 && !s.flags.sealedCareSubject && s.flags.careSubject) {
    s.flags.sealedCareSubject = s.flags.careSubject;
  }
  const jp = s.flags.jobProfile;
  if (jp && (jp.sector === 'education' || jp.sectorName === '教培') && !jp.subsector) {
    s.flags.subsectorMissing = true;
  } else if (!jp && s.flags.jobIndustry === '教培') {
    s.flags.jobProfile = { employerType: 'unknown', sector: 'education', sectorName: '教培', subsector: null, policyExposure: false, salaryAnnual: null, startTurn: 5 };
    s.flags.subsectorMissing = true;
  }
  // v1.4.4 (P0-3 / P0-D)：T4 住房迁移。v1.4.3 的 enterYear 在 turn === 4
  // 时无条件把 housing 翻成 'rent'，导致在读玩家 T4 就变成租房、开始
  // 吃房东事件；v1.4.4 删了那行翻转。旧存档按白名单回滚：同时满足
  // 仍在读、未签 B 卡、housing 为 rent、无搬出/出国记录的，才恢复为
  // dorm。已结算的房东事件不追溯、不退钱（v1.4.3 存档不记录每年事件
  // 选择，精确补偿不可能；理论上限 1 万 × 自 T4 起的年数）。
  // 幂等：flags.rentMigrationDone；loadGame 在迁移后立即 saveGame
  // （迁移即保存），两次加载之间没有手动保存也不会重复追加。
  // 迁移后仍在读期间不再触发 ev-rent；签工作后 housing 重新变 rent
  // 时正常触发（signT5 本来就写 rent）。yearlyLog 保持原样，只追加
  // 这一条迁移记录（文案一字不差）。
  if (!s.flags.rentMigrationDone && s.flags.housing === 'rent' && isEnrolledForMigration(s)) {
    s.flags.housing = 'dorm';
    s.flags.rentMigrationDone = true;
    s.yearlyLog = s.yearlyLog || [];
    s.yearlyLog.push({ turn: s.turn, type: 'migration', text: RENT_MIGRATION_NOTE });
  }
  return s;
}

// v1.4.4：迁移白名单用的“仍在读”。出国路径不算在读（无搬出/出国
// 记录）；临床 T5 方向已定、T6 未签工作仍算在读；T5 是毕业选择年，
// 未签 B 卡前仍住宿舍。T6 及以后无 B 卡且非临床/非出国/非读研的，
// 是毕业待业/gap 年，不在白名单里。
function isEnrolledForMigration(s) {
  const fl = s.flags || {};
  if (fl.abroad) return false;
  if (fl.clinicalPath && !(s.commitments && s.commitments.B)) return true;
  if (s.commitments && s.commitments.B) return false;
  return (s.turn || 0) <= 5;
}

function clearSave(slot) {
  localStorage.removeItem(saveKeyForSlot(slot || 1));
}

function checksum(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Save code: seed + sealed dice travel with the save, so export/import is exact.
function exportCode(state) {
  const payload = JSON.stringify(state);
  return 'QILU1-' + checksum(payload) + '-' + btoa(unescape(encodeURIComponent(payload)));
}

function importCode(code) {
  try {
    const m = String(code).trim().match(/^QILU1-([0-9a-z]+)-(.+)$/);
    if (!m) return { ok: false, error: '存档码格式不对。' };
    const payload = decodeURIComponent(escape(atob(m[2])));
    if (checksum(payload) !== m[1]) return { ok: false, error: '校验失败：存档码可能被改过或复制不完整。' };
    const s = JSON.parse(payload);
    if (!s || s.version !== VERSION) return { ok: false, error: '存档版本不对。' };
    migrateSave(s); // 导入无确认/预览阶段：迁移随确认导入落盘（doImport 立即 autosave）
    return { ok: true, state: s };
  } catch (e) {
    return { ok: false, error: '存档码读不出来：' + e.message };
  }
}

// ---- meta (slots + lessons, shared across runs) ----
// v1.2 (P1-8): all three slots are free and mutually isolated. A v1.1
// meta that still has slots 2-3 locked is migrated to unlocked on load
// (the lock was a paywall placeholder; there is no payment backend on
// this static page, and a paid entitlement cannot be verified reliably
// here — see the design doc v1.2 section).
function loadMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const m = JSON.parse(raw);
      if (m && Array.isArray(m.slots)) {
        m.slots = [1, 2, 3].map((id) => ({ id, unlocked: true }));
        return m;
      }
      return m;
    }
  } catch (e) { /* fall through */ }
  return { slots: [{ id: 1, unlocked: true }, { id: 2, unlocked: true }, { id: 3, unlocked: true }], lessons: [], runsFinished: 0, npcMemory: {} };
}

function saveMeta(meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* ignore */ }
}

// ---- pressure tiers + debt ----
function pressureTier(stress) {
  if (stress < 40) return { id: 'calm', name: '稳', color: 'green' };
  if (stress < 70) return { id: 'tense', name: '紧绷', color: 'yellow' };
  if (stress <= 100) return { id: 'break', name: '崩', color: 'red' };
  return { id: 'overflow', name: '溢出', color: 'red' };
}

// Yearly settlement: baseline work costs +3 stress, actions already applied,
// then natural recovery (difficulty), debt accrual / repayment.
// v1.4.4: tense health −2, break health −6; steady-tier passive recovery
// +1/yr, only when health <85 (cap 85), computed AFTER all deductions
// (tier / Debt / overflow / somatization) — and only on the final steady
// tier. 85 is the passive-recovery cap, NOT a health soft cap: exercise
// +6 / medical +8 are not capped by 85; health can still reach 100.
function settleYear(state, diff) {
  const a = state.attrs;
  const before = { ...a };
  a.stress += 3; // 主线工作基线消耗（v1.4.4：+4 → +3）
  a.stress += diff.recovery; // 年度自然恢复（负数 = 恢复）
  // v1.0 D 断亲：压力恢复 −3/年——恢复量少 3 点，不是压力 +3 的另一种
  // 写法（效果上就是每年结算时压力比正常多 3 点，但语义是恢复变差）。
  if (state.flags.estranged) a.stress += 3;
  if (a.stress > 100) { // 溢出：每溢出 1 点 → 健康 −1，压力回落到 100
    a.health -= (a.stress - 100);
    a.stress = 100;
  }
  const tier = pressureTier(a.stress);
  if (tier.id === 'tense' || tier.id === 'break') {
    a.debt = Math.min(5, a.debt + 1);
  }
  if (tier.id === 'tense') a.health -= 2;
  if (tier.id === 'break') {
    a.health -= 6;
    state.flags.nextYearApPenalty = 1; // 次年 AP −1（强制休整）
  }
  if (a.debt >= 3) a.health -= 2 * a.debt; // Debt 从第 3 年起计息
  if (tier.id === 'calm') {
    state.flags.calmStreak = (state.flags.calmStreak || 0) + 1;
    if (state.flags.calmStreak >= 2 && a.debt > 0) { a.debt -= 1; state.flags.calmStreak = 0; }
  } else {
    state.flags.calmStreak = 0;
  }
  if (a.debt >= 5 && !state.flags.somatized) {
    state.flags.somatized = true;
    a.health -= 20;
    state.yearlyLog.push({ turn: state.turn, type: 'somatize', text: 'Debt 到顶了：躯体化事件。强制 −2 AP、健康 −20。那次住院之后，你开始重新算账。' });
  }
  // v1.4.4：稳档被动恢复 +1/年，仅当扣完后仍处稳档且健康 <85（封顶 85）。
  // 顺序固定：先算档位与 Debt/溢出/躯体化全部扣血，再算被动恢复；被动恢复
  // 不抵消当年的扣血，只在扣完后满足条件时加 1。
  if (tier.id === 'calm' && a.health < 85) a.health = Math.min(85, a.health + 1);
  a.health = Math.max(0, Math.min(100, a.health));
  a.stress = Math.max(0, a.stress);
  // v1.0 D 断亲：家庭线永久归零——结算时锁死，任何加家庭线的行动
  // （陪家人、事件）在断亲后都不再生效（game.js 里也拦）。
  if (state.flags.estranged) a.family = 0;
  // v1.2 (P0-4): 有限联系——家庭线最高到 +1，结算时钳制。
  if (state.flags.familyCapped && a.family > 1) a.family = 1;
  return { before, after: { ...a }, tier: tier.id };
}

// ---- sealed dice + omens (v1.2, P0-5) ----
// Claim vocabulary per die: the verifiable propositions an omen can
// state about the sealed value. Binary dice (H0, E) have only two
// claims, so the misleading claim is the other one by necessity; the
// "no boolean flip" rule binds multi-category dice (H4/H5/H6), where
// the misleading claim is drawn from the OTHER categories.
function omenTrueClaim(name, value) {
  if (name === 'H0') return value >= 60 ? 'strong' : 'mild';
  if (name === 'H4') return value > 60 ? 'devoted' : value >= 30 ? 'lukewarm' : 'selfish';
  if (name === 'H5') return value === 1 ? 'mild' : value === 2 ? 'moderate' : 'severe';
  if (name === 'H6') return value > 60 ? 'reliable' : value >= 35 ? 'shaky' : 'flight';
  if (name === 'E') {
    const v = value || {};
    if (typeof v.roll === 'number' && typeof v.chance === 'number') return v.roll <= v.chance ? 'success' : 'fail';
    return 'fail';
  }
  return 'unknown';
}
function omenClaimsFor(name) {
  return { H0: ['strong', 'mild'], H4: ['devoted', 'lukewarm', 'selfish'], H5: ['mild', 'moderate', 'severe'], H6: ['reliable', 'shaky', 'flight'], E: ['success', 'fail'] }[name] || [];
}
function omenMisleadingClaim(name, value, rng) {
  const truth = omenTrueClaim(name, value);
  const others = omenClaimsFor(name).filter((c) => c !== truth);
  if (!others.length) return truth;
  return rng.pick(others);
}
// Omen texts, per die per claim. H5 texts are per care subject
// (parents / grandparents / partner / self — see careSubjectFor).
// E texts are per gamble line (startup / abroad / takeover).
const OMEN_TEXTS = {
  H0: {
    strong: ['你妈说隔壁家孩子学了会计。', '你爸把招生简章翻到了第 38 页。', '饭桌上，你妈第三次提起“师范稳定”。'],
    mild: ['你妈说志愿你自己定，考上哪儿都行。', '你爸说，路是你自己走的。', '家里没人提志愿的事，饭桌上只聊了天气。'],
  },
  H4: {
    devoted: ['他/她谈钱的时候，先算的是你们俩的账。', '你加班到半夜，他/她问的是“什么时候回来”。', '见父母时，他/她坐在你这边。'],
    lukewarm: ['他/她谈钱的时候，先算的是自己的账。', '你加班到半夜，他/她只回了一个“哦”。', '见父母时，他/她坐得离你有点远。'],
    selfish: ['他/她谈钱的时候，只算自己那一份。', '你生病那天，他/她说“你先歇着，我有个局”。', '他/她说：“你的事你自己解决，别拉上我。”'],
  },
  H5: {
    parents: {
      mild: ['体检报告上只有一个小箭头，医生说注意休息就行。', '他说最近爬楼有点喘，歇一会儿就好。'],
      moderate: ['电话里的咳嗽声比上个月重了。', '亲戚欲言又止，说“你爸妈最近总往医院跑”。'],
      severe: ['他们开始交代存折放在哪个抽屉。', '医生说的话，他们没敢原样转述给你。'],
    },
    grandparents: {
      mild: ['奶奶说最近腿脚有点慢，歇歇就好。', '她还是每天四点起床，只是起得比以前慢了。'],
      moderate: ['奶奶开始记不住刚说过的话了。', '亲戚说，奶奶最近总往卫生院跑。'],
      severe: ['奶奶把存折和钥匙都交到了你手里。', '医生说的话，家里人没敢原样转述给你。'],
    },
    partner: {
      mild: ['他/她说最近总觉得累，睡一觉就好。', '体检报告上只有一个小箭头。'],
      moderate: ['他/她开始瞒着你吃药。', '他/她说“别担心”，但脸色不太对。'],
      severe: ['他/她把家里的账都交代了一遍。', '医生让你做好长期照顾的准备。'],
    },
    self: {
      mild: ['你爬三层楼要歇一次了。', '体检报告上只有一个小箭头。'],
      moderate: ['你开始瞒着家里人吃药。', '医生说这个毛病得长期管，不能拖。'],
      severe: ['医生让你立刻住院，再拖就不好说了。', '你第一次发现，自己的身体也会掉链子。'],
    },
  },
  H6: {
    reliable: ['他说“先干起来，钱的事以后再说”。', '他把老婆拉进了群，说“家里人都支持”。', '签约那天，他提前到了，合同一条一条对。'],
    shaky: ['他谈分成时的眼神飘了一下。', '他说家里有点事，这个月的钱晚几天再打。', '第一笔钱打过去之后，他三天没回消息。'],
    flight: ['签约那天，他迟到了半小时。', '他谈分成时看了三次手机，说“信号不好，晚点回你”。', '他开始不接电话，只回“在忙”。'],
  },
  E: {
    startup: {
      success: ['签约那天，他提前到了，合同一条一条对。', '第一笔钱打过去，当晚就收到了回执。'],
      fail: ['签约那天，他迟到了半小时。', '第一笔钱打过去之后，他三天没回消息。'],
    },
    abroad: {
      success: ['签证材料递上去的第二天就过了初审。', '中介主动打来电话，说流程比预想的快。'],
      fail: ['签证材料递上去的那天，你手心全是汗。', '中介的电话开始打不通了。'],
    },
    takeover: {
      success: ['交接那天，前老板把账本一页一页讲给你听。', '老客户听说你接手，主动打来电话。'],
      fail: ['交接那天，前老板走得很快。', '账本上有两页被撕掉了。'],
    },
  },
};
function omenTextsFor(name, claim, state, value) {
  const table = OMEN_TEXTS[name];
  if (!table) return [];
  if (name === 'H5') {
    const subj = (state && state.flags && state.flags.careSubject) || 'parents';
    const per = table[subj] || table.parents;
    return per[claim] || [];
  }
  if (name === 'E') {
    const line = (value && value.line) || 'startup';
    const per = table[line] || table.startup;
    return per[claim] || [];
  }
  return table[claim] || [];
}

function sealDie(state, rng, name, value, omens) {
  // v1.2 (P0-5): `omens` is now a COUNT — each omen is generated from
  // the sealed value (65% accurate / 35% misleading, rolled once each
  // and stored). Legacy array form [{text, claim?}] is still accepted:
  // a claim is judged against the true claim; a claim-less text keeps
  // the old random label (deprecated — do not use for new dice).
  let list;
  if (typeof omens === 'number') {
    list = [];
    for (let i = 0; i < omens; i++) {
      const accurate = rng.chance(0.65);
      const claim = accurate ? omenTrueClaim(name, value) : omenMisleadingClaim(name, value, rng);
      const texts = omenTextsFor(name, claim, state, value);
      const text = texts.length ? rng.pick(texts) : claim;
      list.push({ text, claim, accurate });
    }
  } else {
    list = (omens || []).map((o) => {
      if (o.claim) return { text: o.text, claim: o.claim, accurate: o.claim === omenTrueClaim(name, value) };
      return { text: o.text, accurate: rng.chance(0.65) };
    });
  }
  const sealed = {
    value,
    rolledAt: `T${state.turn}`,
    omens: list,
  };
  state.sealed[name] = sealed;
  for (const o of list) state.omenLog.push({ turn: state.turn, text: o.text, die: name, claim: o.claim, accurate: o.accurate });
  return sealed;
}

// ---- commitment formulas (design doc; shown to the player only as 3 tiers) ----
function offerTier(state) {
  const a = state.attrs;
  let tier = Math.floor(((a.skill * 0.5 + a.express * 0.3 + a.network * 0.2) / 100) * 4) + 1;
  tier += state.flags.degreeBonus || 0; // 一本 +0.5 / 专科 −0.5 (stored as 0.5 steps)
  tier += state.flags.gradOfferMod || 0; // v0.7: 2022 届毕业潮 offer 档 −1 (大事记)
  if (state.flags.parentArranged) tier += 1;
  if (state.flags.industryDown) tier -= 1;
  return Math.max(1, Math.min(4, Math.round(tier)));
}

function layoffChance(state) {
  // H2: score = hits of 4 risk factors (highPay / no protector / low KPI
  // / shrinking dept). The chance itself is computed by t9H2Chance
  // (era.js) — see below.
  const a = state.attrs;
  let score = 0;
  if (state.flags.highPay) score += 1;
  if (!state.flags.hasProtector) score += 1;
  if (state.flags.lowKpi) score += 1;
  if (state.flags.deptShrinking) score += 1;
  // P1 (a, recheck 2026-11-17 P0): the chance is the additive formula
  //   P(H2) = clamp(5%, 85%, 20% + 15% x score + Y + I)
  // Y by crisis year, I by crisis year + industry — both read from the
  // era.js tables (t9H2Chance). Y/I apply ONLY to this H2 determination,
  // never to the other T9 crisis branches. Legacy / direct-slice runs
  // have no era -> Y = I = 0, and the formula reduces to the old numbers
  // for every reachable score (0-4). t9H2Chance lives in era.js (loaded
  // before this file); the typeof guard keeps this callable without it.
  if (typeof t9H2Chance === 'function') {
    const era = state.flags && state.flags.era;
    const crisisYear = era && era.examYear ? era.examYear + 8 : undefined;
    // v1.2 (P1-3): T9 reads the industry FIELD (jobProfile.sector /
    // subsector), not the company type. Legacy saves keep jobIndustry.
    // NOTE: t9H2Chance's table is keyed by Chinese display names, so
    // pass sectorName (not the sector id) — passing the id silently
    // zeroed the industry adjustment (caught by test-v15 V15-29).
    const jp = state.flags && state.flags.jobProfile;
    const industry = (jp && (jp.sectorName || jp.sector)) || state.flags.jobIndustry;
    const subsector = jp && jp.subsector;
    return t9H2Chance(score, crisisYear, industry, subsector);
  }
  return Math.max(20, Math.min(80, 20 + 15 * score));
}

function gambleChanceFrom(inp) {
  // 承诺 E · 押注成功率（设计文档公式，对外只显示三档把握）：
  //   15 + 专业×0.25 + 人脉×0.15 + min(20, 现金万×0.5) + 合伙人修正
  //   + 行业周期（下行 −15）+ 伴侣共担（+8）− 压力档（紧绷 −5，崩 −12），
  //   clamp 5%–85%。inp.tier 是 pressureTier id（'calm'/'tense'/'break'）。
  // 注：文档 L330 的样例（专业 70、人脉 60、现金 40 万、合伙人 +15、
  // 周期平、伴侣 +8、紧绷 −5）按本公式算得 79.5（→80，界面显示 80%）；
  // v1.0 文档误印 66.5，v1.2 已在设计文档中更正为 79.5。
  let c = 15 + inp.skill * 0.25 + inp.network * 0.15 + Math.min(20, inp.money * 0.5);
  c += inp.partnerMod || 0;
  if (inp.industryDown) c -= 15;
  if (inp.partnerShares) c += 8;
  if (inp.tier === 'tense') c -= 5;
  if (inp.tier === 'break') c -= 12;
  return Math.max(5, Math.min(85, Math.round(c)));
}

function gambleChance(state) {
  // 承诺 E · 押注成功率 (for T14; implemented now so the formula is testable)
  const a = state.attrs;
  return gambleChanceFrom({
    skill: a.skill, network: a.network, money: a.money,
    partnerMod: state.flags.partnerMod || 0,
    industryDown: !!state.flags.industryDown,
    partnerShares: !!state.flags.partnerShares,
    tier: pressureTier(a.stress).id,
  });
}

// ---- v1.0: H5 父母病情等级（T13 签署基础值 1–3，T16 兑现；
// T13 带父母体检 1 AP 则 −1 级，下限 1 级）。----
function h5Level(state) {
  const base = state.sealed.H5 ? state.sealed.H5.value : 1;
  return Math.max(1, base - (state.flags.h5Checkup ? 1 : 0));
}

// ---- v1.2 (P0-3): T16 照护对象条件化 ----
// 谁需要你照顾，由出身与当下状态决定，不再默认"父母病倒"：
//   父母健在（model / absentFather / absentMother / npd）-> 父母
//   双缺席（祖辈监护人）-> 祖辈（奶奶）
//   孤儿 + 有伴侣 -> 伴侣
//   孤儿 + 无伴侣 + 健康 < 50 -> 你自己的身体（自身健康版）
//   孤儿 + 无伴侣 + 健康尚可 -> 无（这一年没有人需要你照顾，
//     不扣父母医疗费，不强制放弃任何东西）
// 其他监护人（养父母等）走 orphan 的伴侣/自身/无三档：养父母不在
// ---- v1.3 (P0-2 of the 2026-11-20 re-review) + v1.4 (scope split) ----
// 照护对象按断亲范围与出身定。断亲拆成两个目标（v1.4，第二次复审
// 第四节）：parents（父母关系）与 caregiver（实际养育者——双缺席
// 家庭是奶奶，其他出身里养育者就是父母本人）；“与整个原生家庭
// 断联”是独立选项（all）。flags.estrangedScope 不存在时按 'all'
// 处理（v1.3 旧存档：断亲即切断整个原生家庭线，保持向后兼容）。
// flags.estranged 是 v1.2 的旧标志，familyBoundary === 'estranged'
// 是 v1.2 的双维度新字段，两者都认。
// （v1.2 的出身映射不变：父母健在 -> 父母；双缺席 -> 祖辈（奶奶）；
// 孤儿 + 有伴侣 -> 伴侣；孤儿 + 无伴侣 + 健康 < 50 -> 自身；
// 孤儿 + 无伴侣 + 健康尚可 -> 无。）
const CARE_SUBJECTS = {
  parents: { kind: 'parents', label: '父母', subject: '父母', careNoun: '父母的病' },
  grandparents: { kind: 'grandparents', label: '奶奶', subject: '奶奶', careNoun: '奶奶的病' },
  partner: { kind: 'partner', label: '伴侣', subject: '伴侣', careNoun: '伴侣的病' },
  self: { kind: 'self', label: '你自己的身体', subject: '你自己的身体', careNoun: '你自己的身体' },
  none: { kind: 'none', label: '', subject: '', careNoun: '' },
};
function estrangementScope(state) {
  if (!state.flags || !(state.flags.estranged || state.flags.familyBoundary === 'estranged')) return null;
  return state.flags.estrangedScope || 'all';
}
function careSubjectFor(state) {
  const scope = estrangementScope(state);
  if (scope) {
    const key = state.origin ? state.origin.familyKey : null;
    const hasParents = key === 'model' || key === 'absentFather' || key === 'absentMother' || key === 'npd';
    const hasGrandparents = key === 'absentBoth';
    // 养育者是谁：双缺席是奶奶，其他出身里养育者就是父母本人。
    // 'parents' 只断父母线；'caregiver' 只断养育者线；'all' 全断。
    const caregiverIsParents = !hasGrandparents;
    const blockParents = scope === 'all' || scope === 'parents' || (scope === 'caregiver' && caregiverIsParents);
    const blockGrandparents = scope === 'all' || (scope === 'caregiver' && hasGrandparents);
    if (hasParents && !blockParents) return CARE_SUBJECTS.parents;
    if (hasGrandparents && !blockGrandparents) return CARE_SUBJECTS.grandparents;
    return careSubjectNoParents(state);
  }
  const key = state.origin ? state.origin.familyKey : null;
  if (key === 'model' || key === 'absentFather' || key === 'absentMother' || key === 'npd') {
    return CARE_SUBJECTS.parents;
  }
  if (key === 'absentBoth') {
    return CARE_SUBJECTS.grandparents;
  }
  if (key === 'orphan') return careSubjectNoParents(state);
  return CARE_SUBJECTS.parents;
}
// ---- v1.4 (P0-2 of the 2026-11-20 second re-review): 封存的照护对象 ----
// H5 在 T13 封存时，照护对象一起封存（flags.sealedCareSubject，存
// kind 字符串）。T16 只读封存记录——之后伴侣离开、关系变化，可以
// 影响照护方式与关系后果，但不能让已发生的医疗事件凭空消失（扣费、
// 对象、UI 三者一致）。读取顺序：sealedCareSubject（v1.4 新存档）
// → careSubject（v1.3 存档，T13 已写）→ 现场重算（未封存时，如
// 切片直入 T13 前的体检卡）。
function sealedCareSubject(state) {
  const fl = (state && state.flags) || {};
  const kind = fl.sealedCareSubject || fl.careSubject || null;
  if (kind && CARE_SUBJECTS[kind]) return CARE_SUBJECTS[kind];
  return careSubjectFor(state);
}
function careSubjectNoParents(state) {
  if (state.flags && state.flags.relationship === 'partner') {
    return { kind: 'partner', label: '伴侣', subject: '伴侣', careNoun: '伴侣的病' };
  }
  if ((state.attrs && typeof state.attrs.health === 'number' ? state.attrs.health : 70) < 50) {
    return { kind: 'self', label: '你自己的身体', subject: '你自己的身体', careNoun: '你自己的身体' };
  }
  return { kind: 'none', label: '', subject: '', careNoun: '' };
}

// ---- v1.4.2: 体制内分支判定 ----
// 在职（employment 'employed'）且档案是体制内（employerType 'stable'）
// 或行业是体制内（sector 'public'）。下海（employment 变 freelance）
// 后不再是体制内；旧存档的 jobProfile 迁移壳只出现在教培
// （employerType 'unknown'，sector 'education'），永远判不上体制内；
// 体制内玩家的 jobProfile 由 signT5 写入，employerType 一定是
// 'stable'，所以旧存档也能判定。
function isPublicJob(s) {
  const fl = (s && s.flags) || {};
  if (fl.employment !== 'employed') return false;
  const jp = fl.jobProfile;
  if (!jp) return false;
  return jp.employerType === 'stable' || jp.sector === 'public';
}

// ---- v1.2 (P0-7): 裁员补偿按实际状态 ----
// N = 本单位工作年限 × 月薪（劳动合同法经济补偿口径）。工作年限与
// 年薪读 T5 的 jobProfile（T5 入职 → T9 共 4 年）；没有可信档案时
// （直接切片、旧存档）回退到切片默认值 8 万（4 年 × 月薪 2 万，
// 见设计文档 v1.0 节），并在 basis 里写明是默认值。
function severancePay(state) {
  const jp = state.flags && state.flags.jobProfile;
  if (jp && typeof jp.salaryAnnual === 'number' && typeof jp.startTurn === 'number') {
    const years = Math.max(0, 9 - jp.startTurn);
    const monthly = jp.salaryAnnual / 12;
    const amount = Math.round(years * monthly * 10) / 10;
    return { amount, basis: `${years} 年 × 月薪 ${Math.round(monthly * 10) / 10} 万` };
  }
  return { amount: 8, basis: '默认值 4 年 × 月薪 2 万（无入职档案）' };
}

// ---- v1.0: F 抗压判定（钱 ≥30 万 / 有伴侣支持 / 健康 ≥60，三选二）。
// “有伴侣支持”是解释性实现：有伴侣且 H4 ≥30（H4 <30 是“只想解决自己
// 的问题”，不算支持）。三选二成立 → 压力 +25；否则压力 +45、健康 −15。
// v1.2 (P0-3): 照护对象就是伴侣本人时，伴侣是病人，不算支持——
// 这一条腿不计入。
// ----
function fResilience(state) {
  const a = state.attrs;
  const met = [];
  if (a.money >= 30) met.push('money');
  const careKind = sealedCareSubject(state).kind;
  if (careKind !== 'partner' && state.flags.relationship === 'partner' && state.sealed.H4 && state.sealed.H4.value >= 30) met.push('partner');
  if (a.health >= 60) met.push('health');
  return { pass: met.length >= 2, met };
}

// ---- v1.2 (P1-6): 执念达成度（35 岁结算），多因素版 ----
// 保持每条执念 0–3 分、总分 0–6 分、四档结局不变；每条执念改为
// 4 个二元指标，分数 = min(3, 达标数）。指标只读终局状态，来源
// 见各条注释；“每级 Debt 约 5 万”是解释性换算（Debt 是 0–5 级，
// 游戏内从未按万计价），只用于净资产这一项。
//   money 经济独立：现金 ≥30 万 / Debt ≤2（债务可承受）/
//     有持续收入（在职/创业/有在跑的项目/影响力 ≥50 可变现）/
//     净资产 ≥20 万（现金 − Debt×5）。
//   seen 被人看见：影响力 ≥40 / 有被认可的成果（项目里程碑 ≥1 或
//     影响力 ≥60）/ 真实支持网络（人脉 ≥40 或有伴侣或有靠山）/
//     影响力 ≥20（至少有人看见）。
//   home 回家：有稳定住所（租房/还贷/自有，学生宿舍不算）/
//     有归属感（家庭线 ≥1，或人脉 ≥50，或有伴侣——原生家庭或
//     自己建立的生活都算）/ 经济上能维持住所（现金 ≥10 万）/
//     不在流离状态（Debt <3 且现金 ≥0）。
//     断亲不再自动扣分：断亲只让家庭线归零，归属感仍可由人脉
//     或伴侣满足——断亲 ≠ 无家。
//   free 自由支配时间：压力 <40（有自主时间）/ Debt ≤1（经济
//     压力小）/ 健康 ≥60（身体状态允许）/ 有选择空间（有项目、
//     人脉 ≥50 或现金 ≥30——不被单一雇主锁死）。
//   love 一段稳的关系：有伴侣且 H4 ≥30（关系存在且基本尊重）/
//     H4 >60（高质量）/ 关系之外仍有支持网络（人脉 ≥40）/
//     亲密关系能力（人脉 ≥50，或有伴侣——单身不自动判失败，
//     亲密关系能力不等于“有伴侣”）。
//   health 身体不出问题：健康 ≥60 / 健康 ≥80 / 健康 ≥60 且
//     压力 <70（持续照护能力）/ 健康 ≥40（身体未出大问题）。
// 代价扣除保留健康 ≤20 −2 / Debt = 5 −1；断亲扣分已删除（v1.0
// 的 estranged −2 是错的：断亲是边界选择，不是“回家”失败）。
// 结局：≥5 如愿（fulfilled）/ 3–4 换了一种如愿（another-way）/
//   1–2 活下来了（survived）/ ≤0 重开（restart）。
// ----
function obsessionScore(state) {
  const a = state.attrs || {};
  const fl = state.flags || {};
  const hasVenture = (state.ventures || []).some((v) => v.status === 'active' || v.status === 'validating' || v.status === 'running');
  const hasMilestone = (state.ventures || []).some((v) => v.stage >= 1 || v.status === 'running');
  const incomeStable = fl.employment === 'employed' || fl.employment === 'startup' || hasVenture || (a.influence || 0) >= 50;
  const h4 = state.sealed && state.sealed.H4 ? state.sealed.H4.value : 0;
  const isPartner = fl.relationship === 'partner';
  const indicators = {
    money: [
      (a.money || 0) >= 30,
      (a.debt || 0) <= 2,
      !!incomeStable,
      (a.money || 0) - (a.debt || 0) * 5 >= 20,
    ],
    seen: [
      (a.influence || 0) >= 40,
      hasMilestone || (a.influence || 0) >= 60,
      (a.network || 0) >= 40 || isPartner || !!fl.hasProtector,
      (a.influence || 0) >= 20,
    ],
    home: [
      fl.housing === 'rent' || fl.housing === 'mortgage' || fl.housing === 'own',
      (a.family || 0) >= 1 || (a.network || 0) >= 50 || isPartner,
      (a.money || 0) >= 10,
      (a.debt || 0) < 3 && (a.money || 0) >= 0,
    ],
    free: [
      (a.stress || 0) < 40,
      (a.debt || 0) <= 1,
      (a.health || 0) >= 60,
      hasVenture || (a.network || 0) >= 50 || (a.money || 0) >= 30,
    ],
    love: [
      isPartner && h4 >= 30,
      isPartner && h4 > 60,
      (a.network || 0) >= 40,
      (a.network || 0) >= 50 || isPartner,
    ],
    health: [
      (a.health || 0) >= 60,
      (a.health || 0) >= 80,
      (a.health || 0) >= 60 && (a.stress || 0) < 70,
      (a.health || 0) >= 40,
    ],
  };
  const scoreOne = (id) => {
    const list = indicators[id];
    if (!list) return 0;
    return Math.min(3, list.filter(Boolean).length);
  };
  const per = {};
  let raw = 0;
  for (const id of (state.obsessions || [])) { per[id] = scoreOne(id); raw += per[id]; }
  const deductions = { health: 0, debt: 0, estranged: 0 };
  if (a.health <= 20) deductions.health = 2;
  if (a.debt === 5) deductions.debt = 1;
  // v1.2: 断亲不再扣"回家"分（deductions.estranged 恒为 0，字段保留
  // 供旧存档/旧测试读取，不再产生扣分）。
  const total = raw - deductions.health - deductions.debt - deductions.estranged;
  const ending = total >= 5 ? 'fulfilled' : total >= 3 ? 'another-way' : total >= 1 ? 'survived' : 'restart';
  return { per, raw, deductions, total, ending };
}

// ---- v1.2 (P0-6): 兑现卡第 ④ 格 · 反事实归因（承诺 E，失败时才算）。
// 算法（设计文档）：对每个因子用当年该因子的“可达上限”替换当前值重算
// 成功率，能翻盘的按需补差值升序、只显示最近 2 条；没有单因子能翻盘
// → 显示“这一年没有单点能救你，是三个因子各差一点”。
// “可达上限”是签署前一年（T13）的行动空间：签署前把那一年的 3 个
// 行动点全投某一项，最多能到的值——专业 +3 AP × 5 × k；人脉 +3 AP × 6；
// 现金 +3 AP × 3 万（兼职/接私活）；压力档回到稳（签署前一年全用来
// 喘气）。v1.0 把这笔账算在 T15 头上是错的：T15 在签署之后，T15 的
// 行动改不了已封存的成功率——反事实只允许用签署前可改变的条件。
// 合伙人修正（H6）与伴侣共担（H4）都是签署时封存的骰，行动改不了，
// 上限就是当前值，不参与翻盘。snapshot 是 T14 签署时的快照（含
// chance/roll）。返回 [{ factor, label, need, cap, delta, text }]
// （最多 2 条，按 delta 升序），没有能翻盘的返回 []（调用方显示兜底句）。
// 文案一律用“签字前……”开头，并写明签字后改不了这颗骰。
// ----
// 签字后能减轻什么损失（T15 及之后）：与反事实分开列。T15 的行动只
// 改变失败后的损失/恢复速度/替代机会——多攒现金、降压恢复、接受一次
// 善意帮助、推进手头的项目——绝不改变已封存的 E 成功率或结果。
// 返回 [string]，由兑现卡第 ④ 格在“签字前……”之后另起一段列出。
// ----
function postFailureMitigation(state) {
  const a = state.attrs || {};
  const out = [];
  if ((a.money || 0) < 10) out.push('T15 接私活/兼职多攒一点现金：兑现时手里多一分，下一年的日子就少紧一分。');
  if ((a.stress || 0) >= 70) out.push('T15 好好休息、陪家人/朋友：压力降下来，恢复得快一点，崩档不会拖到下一年。');
  if ((state.flags && (state.flags.consecFails || 0) >= 1)) out.push('连续失败后会有人推你一把：接受一次善意帮助（接受/暂留/拒绝都由你），压力 −8，人脉 +2。');
  if ((state.ventures || []).some((v) => v.status === 'active' || v.status === 'validating' || v.status === 'running')) out.push('推进手头的项目：多一条收入线，失败的这一格就不是全部。');
  if (!out.length) out.push('T15 没有必须做的事：先稳住现金和压力，再想下一步。');
  return out;
}
function counterfactualFlips(state) {
  const c = state.commitments && state.commitments.E;
  if (!c || !c.snapshot || c.snapshot.line === 'work') return [];
  const snap = c.snapshot;
  if (typeof snap.chance !== 'number' || typeof snap.roll !== 'number') return [];
  if (snap.roll <= snap.chance) return []; // 本来就成功了，没有翻盘点
  const needChance = snap.roll - snap.chance; // 至少要补这么多成功率点
  const base = {
    skill: snap.skill, network: snap.network, money: snap.money,
    partnerMod: snap.partnerMod || 0, industryDown: !!snap.industryDown,
    partnerShares: !!snap.partnerShares, tier: snap.tier || 'calm',
  };
  const k = snap.k || 1;
  const cands = [];
  // 专业：每点 +0.25 成功率。
  const skillCap = snap.skill + 3 * 5 * k;
  if (gambleChanceFrom({ ...base, skill: skillCap }) >= snap.roll) {
    const delta = Math.ceil(needChance / 0.25);
    cands.push({ factor: 'skill', label: '专业', need: snap.skill + delta, cap: skillCap, delta, unit: '点',
      text: `签字前，真正能救你的是专业 ≥${snap.skill + delta}。你当年 ${snap.skill}，签字前一年把行动点全投系统学习最多到 ${skillCap}——差 ${delta} 点。签字已经封存了，T15 再学也改不了这颗骰。` });
  }
  // 人脉：每点 +0.15 成功率。
  const networkCap = snap.network + 3 * 6;
  if (gambleChanceFrom({ ...base, network: networkCap }) >= snap.roll) {
    const delta = Math.ceil(needChance / 0.15);
    cands.push({ factor: 'network', label: '人脉', need: snap.network + delta, cap: networkCap, delta, unit: '点',
      text: `签字前，真正能救你的是人脉 ≥${snap.network + delta}。你当年 ${snap.network}，签字前一年把行动点全投社交局最多到 ${networkCap}——差 ${delta} 点。签字已经封存了，T15 再攒也改不了这颗骰。` });
  }
  // 现金：每万 +0.5 成功率，但 min(20, 现金×0.5) 有 20 点上限。
  const moneyCap = snap.money + 3 * 3;
  if (gambleChanceFrom({ ...base, money: moneyCap }) >= snap.roll) {
    const delta = Math.ceil(needChance / 0.5);
    cands.push({ factor: 'money', label: '现金', need: snap.money + delta, cap: moneyCap, delta, unit: '万',
      text: `签字前，真正能救你的是现金 ≥${snap.money + delta} 万。你当年 ${snap.money} 万，签字前一年把行动点全投兼职/接私活最多到 ${moneyCap} 万——差 ${delta} 万。签字已经封存了，T15 再攒也改不了这颗骰。` });
  }
  // 压力档：回到稳，扣的分全回来。
  if (snap.tier === 'tense' || snap.tier === 'break') {
    const penalty = snap.tier === 'tense' ? 5 : 12;
    if (gambleChanceFrom({ ...base, tier: 'calm' }) >= snap.roll) {
      cands.push({ factor: 'pressure', label: '压力', need: '稳', cap: '稳', delta: penalty, unit: '点',
        text: `签字前，真正能救你的是压力回到稳档。你当年是${snap.tier === 'tense' ? '紧绷' : '崩'}，多扣了 ${penalty} 点成功率——签字前一年把行动点全用来喘气（健身/躺平/陪家人）才够。签字已经封存了，T15 再喘气也改不了这颗骰。` });
    }
  }
  cands.sort((x, y) => x.delta - y.delta);
  return cands.slice(0, 2);
}

function tierLabel(pct) {
  if (pct < 35) return '没什么底';
  if (pct <= 60) return '五五开';
  return '有戏';
}

// ---- ventures: free-input money idea -> a dedicated, operable line ----
// Classification is keyword-based (the design doc's intent-classification
// fallback): the player's own words pick the archetype; unmatched input
// falls through to the generic archetype, never to a dead end.
// v0.7.1: that fall-through was the bug behind "和父母要钱买上海的房子"
// becoming a 创业项目： the input hits zero venture keywords, so it landed
// on generic with milestones ("做出最小版本 / 找到第一批用户 / 收支打平")
// and yearly income that make no sense for it. A venture needs a product,
// a paying customer and a price; asking family for money to buy a house
// has none of the three. nonVentureReason() (below) catches those inputs
// BEFORE classifyVenture runs; the caller shows a "not a venture" panel
// instead of the archetype picker. A venture keyword always wins over a
// non-venture pattern, so "借钱开奶茶店" still classifies as a venture.
function ventureKeywordScore(text, archetypes) {
  const t = String(text || '').toLowerCase();
  let total = 0;
  for (const a of (archetypes || [])) {
    for (const k of (a.keys || [])) if (k && t.includes(k.toLowerCase())) total += 1;
  }
  return total;
}

function classifyVenture(text, archetypes) {
  const t = String(text || '').toLowerCase();
  let best = null, bestScore = 0;
  for (const a of archetypes) {
    let score = 0;
    for (const k of (a.keys || [])) if (k && t.includes(k.toLowerCase())) score += 1;
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best || archetypes.find((a) => a.id === 'generic') || archetypes[0];
}

// v0.7.1: non-venture guard. Returns { kind, reason } when the input is
// not a business idea at all, null otherwise. Checked BEFORE
// classifyVenture, and only when no venture keyword hits — so a real
// venture that happens to mention money ("借钱开奶茶店", "攒钱开店") is
// never blocked by this. Kinds: ask-family (向家里要钱买东西）,
// saving （攒钱买房买车）, purchase （买房买车自用）, career （找工作/考公/考研）.
const BUSINESS_VERBS = /开|做|卖|创业|搞|当|办|出租|收租|投资|经营|代理|中介|跑/;
const NON_VENTURE_PATTERNS = [
  { kind: 'ask-family',
    test: (t) => /(要钱|借钱|伸手|啃老|管.{0,4}要|找家里|问家里)/.test(t)
      && /(买房|房子|买车|车子|首付|彩礼|装修|学费|留学|旅游|结婚|买)/.test(t),
    reason: '向家里要钱买东西，是家庭决策，不是能经营的项目：没有卖的东西，也没有付钱的客户。' },
  { kind: 'saving',
    test: (t) => /(攒钱|存钱)/.test(t) && /(买房|房子|买车|车子|首付|彩礼)/.test(t),
    reason: '攒钱买房买车是存钱、花钱，不是赚钱：没有产品、没有客户，启动费和每年收入都无从谈起。' },
  { kind: 'purchase',
    test: (t) => /(买房|买房子|买车|买辆车|付首付|交首付)/.test(t) && !BUSINESS_VERBS.test(t),
    reason: '买房买车是花钱，不是赚钱：没有卖的东西、没有付钱的客户，启动费和每年收入都无从谈起。' },
  { kind: 'career',
    test: (t) => /(找工作|找份工作|考公|考公务员|考编|考研)/.test(t),
    reason: '找工作、考公、考研是职业和人生选择，不是创业线：收入来自一份工作或一张录取通知，不是一条能一年一年推进的项目。' },
];
function nonVentureReason(text, archetypes) {
  const t = String(text || '').toLowerCase();
  if (ventureKeywordScore(t, archetypes || []) > 0) return null;
  for (const p of NON_VENTURE_PATTERNS) if (p.test(t)) return { kind: p.kind, reason: p.reason };
  return null;
}

// v0.2: max 2 live lines at once (active + validating). `opts.validateOnly`
// starts a FREE validation stage — no cost deducted — so a broke player is
// not locked out of the venture line entirely.
// v0.3: `opts.costOverride` lets the AI review set the startup cost (the
// verdict is the final result); `opts.aiReviewed`/`opts.aiNote` record it
// on the venture. The agreed cost is stored on the venture so the
// validating branch charges the same number later.
function startVenture(state, text, archetype, opts) {
  opts = opts || {};
  const a = state.attrs;
  state.ventures = state.ventures || [];
  const live = state.ventures.filter((v) => v.status === 'active' || v.status === 'validating').length;
  if (live >= 2) {
    return { ok: false, error: '同一时间最多经营 2 条线。先把手头的一条跑起来，或者关掉一条，再开新的。' };
  }
  const cost = (typeof opts.costOverride === 'number' && isFinite(opts.costOverride)) ? opts.costOverride : archetype.cost;
  const short = String(text).trim().slice(0, 12);
  const v = {
    id: 'v' + Date.now().toString(36),
    name: archetype.name + '：' + short,
    archetype: archetype.id,
    text: String(text).trim().slice(0, 200),
    stage: 0,
    status: opts.validateOnly ? 'validating' : 'active',
    createdTurn: state.turn,
    cost,
  };
  if (opts.aiReviewed) {
    v.aiReviewed = true;
    v.aiNote = String(opts.aiNote || '').slice(0, 120);
  }
  if (opts.eraAdapted) {
    // v1.1 (b) 年代适配：玩家在确认屏上主动选了“换成当时能用的技术”
    // （era.js adaptVentureTech 检出 + game.js 询问，见 idea-confirm）。
    // 只记一个标记和一句话说明，不改玩家写的项目名和愿望本身。
    v.eraAdapted = true;
    v.eraTechNote = String(opts.eraTechNote || '').slice(0, 140);
  }
  // v1.2 (P1-5): 项目配置字段——创建时的完整画像，供复审与后续
  // 场景引用：项目年份、原始想法、商业模式、所需能力。
  v.projectYear = typeof opts.projectYear === 'number' ? opts.projectYear : (state.flags && state.flags.era ? state.flags.era.examYear + (state.turn - 1) : 2010);
  v.originalIdea = String(text).trim().slice(0, 200);
  v.businessModel = archetype.name || '';
  v.requiredCapabilities = (archetype.requiredCapabilities || []).slice();
  if (opts.validateOnly) {
    state.ventures.push(v);
    return { ok: true, venture: v, validating: true };
  }
  if (a.money < cost) {
    return { ok: false, error: `启动要 ${cost} 万，你现在只有 ${a.money} 万。先攒钱（兼职 / 副业），或者先做免费验证。` };
  }
  a.money -= cost;
  // v1.4.4 (r5 规则 1)：同项目同种同年只结算一次的前提——创业创建时
  // 若已有同种 OSS 变现来源，绑到同一个 projectId 上（先建渠道记录
  // 在来源记录里，永不改写）。不匹配 → 各自独立结算。
  bindVentureToOss(state, v);
  state.ventures.push(v);
  return { ok: true, venture: v };
}

// v0.2: success chance uses the archetype's RELEVANT attribute, not always
// 专业+人脉. Formula (audit suggestion, simplified): clamp(35, 85,
// 45 + 0.3 × relevant attribute + 0.1 × network).
function ventureChance(state, archetype) {
  const a = state.attrs;
  const s = a[archetype.attr] || 0;
  return Math.max(35, Math.min(85, Math.round(45 + s * 0.3 + (a.network || 0) * 0.1)));
}

// v0.2: second classification layer — theme tags (AI / 求职 / 教育 …),
// so the revenue model (archetype) and the theme stay separate.
function ventureThemes(text, themeKeywords) {
  const t = String(text || '').toLowerCase();
  const tags = [];
  for (const th of (themeKeywords || [])) {
    if ((th.keys || []).some((k) => k && t.includes(k.toLowerCase())) && !tags.includes(th.tag)) tags.push(th.tag);
  }
  return tags.slice(0, 3);
}

// v0.4: Gaokao admission lines. Offsets live in MAJOR_LINE_OFFSETS
// (data.js); an unlisted major uses the default offset. Lines are game
// reference lines, not real admission data.
function majorAdmissionLine(name, line1) {
  const off = (MAJOR_LINE_OFFSETS && Object.prototype.hasOwnProperty.call(MAJOR_LINE_OFFSETS, name))
    ? MAJOR_LINE_OFFSETS[name] : MAJOR_LINE_DEFAULT_OFFSET;
  return line1 + off;
}

function bestReachableMajor(score, line1) {
  let best = null, bestOff = -1;
  for (const [name, off] of Object.entries(MAJOR_LINE_OFFSETS || {})) {
    if (line1 + off <= score && off > bestOff) { best = name; bestOff = off; }
  }
  return best || '艺术设计';
}

// v0.4: resolve the T1 admission outcome from the sealed Gaokao score.
// Returns { major, tier, k, note, adjusted }. tier: '本科' | '本科（调剂）' | '专科'.
// Below 一段线 -> 专科, k = 0.8 (the design's 0.8 slot). Below the chosen
// major's line but above 一段线 -> 调剂 to the best reachable major.
// P1 (e): 调剂 does NOT drop k — the stance k stands; it costs stress
// +8 and unlocks the 转专业 action (applied by the caller, game.js
// pickT1, from the returned `adjusted` flag).
function resolveAdmission(state, intendedMajor, stanceK) {
  const g = state.flags.gaokao || {};
  // v0.5.1: the sealed score is the base only. Old saves may carry a
  // bonus from the removed ad boost; it is ignored, never added.
  const eff = g.base || 0;
  const line1 = g.line1 || 442;
  const line = majorAdmissionLine(intendedMajor, line1);
  if (eff < line1) {
    return { major: intendedMajor, tier: '专科', k: 0.8, adjusted: false, note: `总分 ${eff}，未过一段线 ${line1}：本科批次无缘，走专科批次。专业系数 k = 0.8。` };
  }
  if (eff < line) {
    const fb = bestReachableMajor(eff, line1);
    return { major: fb, tier: '本科（调剂）', k: stanceK, adjusted: true, note: `总分 ${eff}，第一志愿参考线 ${line}，差 ${line - eff} 分：调剂到 ${fb}。专业系数 k 不变（${stanceK}），压力 +8——不是你想要的专业，读起来会别扭。以后可以转专业。` };
  }
  return { major: intendedMajor, tier: '本科', k: stanceK, adjusted: false, note: '' };
}

// v1.4.3：渐进式延迟退休（全国人大常委会 2024-09-13 决定，2025-01-01
// 起实施，15 年过渡期 2025–2039）。pure：只读 RETIREMENT_CATEGORIES。
// m = 从 2025-01 到“到原法定年龄的那个月”的月数（只知道出生年份，
// 按 1 月计）；m < 0（原法定年龄在 2025-01 之前）不延迟；
// delay = min(maxDelay, floor(m / step) + 1)。返回 { years, months }。
// 验算：1965 男 → 60 岁 1 个月；1970 男 → 61 岁 4 个月；
// 1975 女工人 → 50 岁 1 个月；1980 女工人 → 52 岁 7 个月。
function retirementAgeFor(birthYear, categoryId) {
  const cats = (typeof RETIREMENT_CATEGORIES !== 'undefined') ? RETIREMENT_CATEGORIES : [];
  const cat = cats.find((c) => c.id === categoryId) || cats[0];
  if (!cat) return { years: 60, months: 0 };
  const baseMonth = (birthYear + cat.baseYears) * 12;
  const startMonth = 2025 * 12; // 2025-01
  const m = baseMonth - startMonth;
  if (m < 0) return { years: cat.baseYears, months: 0 };
  const delay = Math.min(cat.maxDelayMonths, Math.floor(m / cat.step) + 1);
  const total = cat.baseYears * 12 + delay;
  return { years: Math.floor(total / 12), months: total % 12 };
}
function retirementYearFor(birthYear, categoryId) {
  return birthYear + retirementAgeFor(birthYear, categoryId).years;
}

// v1.4.3：不消耗主 rng 的确定性掷骰（人际事件、隐藏剧情线索用）。
// 主 rng 的流不能被这些每年一次的掷骰打乱（否则 era/omen 种子统计会
// 变）。seed + turn + salt 经 FNV-1a 哈希 → [0, 1)。pure。
function hashRoll(seed, turn, salt) {
  const str = String(seed) + '|' + String(turn) + '|' + String(salt || '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
  return (h % 1000) / 1000;
}

const REWARD_NAMES = { money: '钱', skill: '专业', express: '表达', network: '人脉', influence: '影响力', health: '健康' };
function rewardText(reward) {
  return Object.entries(reward || {})
    .map(([k, v]) => `${REWARD_NAMES[k] || k} ${v > 0 ? '+' : ''}${v}${k === 'money' ? ' 万' : ''}`)
    .join('，');
}

// Resolve one venture for a year. `advanced` = the player spent 1 AP on it
// this year; a running venture pays its passive income regardless.
// v0.2: a running line pays its archetype's own income (open source pays
// influence, not cash). A milestone die sealed at advance time is READ here
// and cleared — never re-rolled (old saves without a sealed die roll fresh).
// A validating line graduates to active on a passed validation (if the
// player can afford the startup cost). A line left alone 2 years closes.
function resolveVentureYear(state, rng, venture, archetype, advanced) {
  const lines = [];
  const a = state.attrs;
  if (venture.status === 'running') {
    for (const [k, v] of Object.entries(archetype.running || {})) a[k] = (a[k] || 0) + v;
    lines.push(`「${venture.name}」已经跑起来了，本年 ${rewardText(archetype.running)}。`);
    return lines;
  }
  const readSealed = () => {
    if (venture.sealed) {
      const s = venture.sealed;
      venture.sealed = null;
      return { chance: s.chance, roll: s.roll };
    }
    return { chance: ventureChance(state, archetype), roll: rng.int(1, 100) };
  };
  if (venture.status === 'validating') {
    if (!advanced) {
      lines.push(`「${venture.name}」还在验证：${archetype.validation}`);
      return lines;
    }
    const { chance, roll } = readSealed();
    const cost = (typeof venture.cost === 'number') ? venture.cost : archetype.cost;
    if (roll <= chance) {
      if (a.money >= cost) {
        a.money -= cost;
        venture.status = 'active';
        a.skill += 2; a.influence += 1;
        lines.push(`「${venture.name}」验证通过（掷出 ${roll} ≤ ${chance}），启动资金 ${cost} 万已投入，正式开干。专业 +2，影响力 +1。`);
      } else {
        lines.push(`「${venture.name}」验证通过了（掷出 ${roll} ≤ ${chance}），但启动资金还没攒够（要 ${cost} 万，你有 ${a.money} 万）。先攒钱，再推进。`);
      }
    } else {
      lines.push(`「${venture.name}」验证没过（掷出 ${roll} > ${chance}）：这一步卡住了，下一年可以再试。`);
    }
    return lines;
  }
  if (!advanced) {
    venture.idleYears = (venture.idleYears || 0) + 1;
    if (venture.idleYears >= 2) {
      venture.status = 'closed';
      a.skill += 1;
      lines.push(`「${venture.name}」两年没推进，关掉了，经验留下了（专业 +1）。`);
    } else {
      lines.push(`「${venture.name}」今年没推进，停在原地（里程碑 ${venture.stage}/${archetype.milestones.length}）。再放一年没人管，它就关了。`);
    }
    return lines;
  }
  venture.idleYears = 0;
  const ms = archetype.milestones[venture.stage];
  if (!ms) return lines;
  const { chance, roll } = readSealed();
  if (roll <= chance) {
    for (const [k, v] of Object.entries(ms.reward || {})) a[k] = (a[k] || 0) + v;
    venture.stage += 1;
    lines.push(`「${venture.name}」里程碑达成：${ms.name}（掷出 ${roll} ≤ ${chance}）。${rewardText(ms.reward)}。`);
    if (venture.stage >= archetype.milestones.length) {
      venture.status = 'running';
      for (const [k, v] of Object.entries(archetype.complete || {})) a[k] = (a[k] || 0) + v;
      lines.push(`「${venture.name}」跑起来了：${rewardText(archetype.complete)}。以后每年 ${rewardText(archetype.running)}。`);
    }
  } else {
    if (a.money >= 1) a.money -= 1; else a.stress += 5;
    lines.push(`「${venture.name}」里程碑受挫：${ms.name}（掷出 ${roll} > ${chance}）。亏了 1 万，进度停在原地。`);
  }
  return lines;
}

// ---- v1.2 (P1-1): NPC 对话演练 ----
// NPC 结构（见 data.js NPCS）：id / name / role / backgroundTags /
// values（competence 慕能 / hierarchy 重秩序层级 / reciprocity 重
// 人情互惠 / autonomy 重自主）/ traits。回复逻辑只读 values 与意图，
// backgroundTags（地域、出身）只用于界面展示与成长叙事，绝不直接
// 决定行为——王姐是“慕强、重结果”，不是“关系偏好+饭局敬酒”。
// npcReply(npcId, input, memory, topic): 纯函数。先按关键词判意图，
// 再按该意图下 NPC 的 values 选回复模板；memory.history 有同主题
// 记录时引用最近一次（“上次你说……”）；返回 { text,
// trustDelta, memoryNote }。信任由调用方写回 meta.npcMemory。
// trust ≥60：回复更热情、主动给帮助；≤20：更戒备、更短。
const NPC_REPLIES = {
  wang: {
    advice: ['别问我该怎么办，先告诉我你做到哪一步了。结果摆出来，我才帮你想下一步。', '这个问题问得太虚。把你手头的选择列出来，标上各自的结果，我再给你排个序。'],
    vent: ['我知道你难受。但难受解决不了问题——先说你想拿到什么结果。', '情绪我听到了。接下来，把这件事拆成三步，第一步今天就能做。'],
    request: ['帮你可以，但你得先说清楚你要什么、什么时候要、做成了算谁的。', '我不帮没头没尾的忙。把事情说清楚，我再决定。'],
    refuse: ['拒绝就拒绝得干脆点，别绕。说“我做不了，原因是什么”，比拖着强。', '不会拒绝的人最后都累死在别人的事上。直接说，不用道歉。'],
    result: ['这个结果不错。下一步怎么放大？', '做到了就别停，趁热把下一个目标定下来。'],
    money: ['钱的事要算账，不要谈感情。先把数算清楚，再谈人情。', '谈钱先谈价，再谈交情。顺序反了，你就亏了。'],
    default: ['说重点。', '继续，我听着——但只听有用的部分。'],
  },
  li: {
    advice: ['你这问题，根子在基本功。先把手头这件事做到 90 分，再来问下一步。', '别绕弯子，直接说你卡在哪一步，我给你指个方向。'],
    vent: ['我听明白了。你先缓一口气，然后告诉我：明天你准备先干哪一件？', '难受是正常的。但活儿还得干——先挑一件最小的，干完再说。'],
    request: ['可以帮。把材料准备好发我，我抽空看。', '帮你没问题，但丑话说前头：我只帮你把关，不替你干活。'],
    refuse: ['拒绝要讲理：说清楚你为什么做不了，再给一个替代方案。', '直接说“我接不了”，然后告诉对方谁能接。这叫负责。'],
    result: ['做得不错。下一步把这事写下来，变成你自己的方法。', '有结果就好。记住这次是怎么成的，下次照着来。'],
    money: ['钱要挣得明白。先算清楚这一单你挣多少、学到多少，再谈下一单。', '别为小钱折腾大时间。算清楚时薪，再决定接不接。'],
    default: ['嗯，继续说。', '我听着呢。'],
  },
  laochen: {
    advice: ['这事我懂。你先别急，咱慢慢想，总有办法的。', '听我的，先把眼前这一步走稳，剩下的咱一起想。'],
    vent: ['没事，有我在呢。先把这口气顺了，咱再想办法。', '你受委屈了，我听着呢。慢慢说，不着急。'],
    request: ['这事包在我身上。你放心，我肯定帮你办妥。', '你开口了，我还能说不？交给我。'],
    refuse: ['拒绝也得讲究：先谢人家，再说难处，别把话说死。', '不想做就直说，但别伤了和气——留条后路。'],
    result: ['好样的！就知道你能行。今晚我请你吃顿好的。', '成了就好！这事值得庆祝。'],
    money: ['钱的事好商量。你先说个数，咱再慢慢算。', '别为钱伤了和气。先把人情处好，钱慢慢挣。'],
    default: ['说吧，我听着。', '嗯，我在呢。'],
  },
  interviewer: {
    advice: ['Good question. In interviews, lead with the result, then explain how you got there.', 'Structure your answer: situation, action, result. Keep it under two minutes.'],
    vent: ['I understand this is stressful. Take a breath, and tell me one concrete example.', 'It is normal to feel nervous. Focus on what you did, not how you felt.'],
    request: ['Of course. Please be specific about what you need, and I will do my best to help.', 'Happy to help — could you share more details first?'],
    refuse: ['A polite no is a skill: "I am unable to take this on, but here is who can help." Try that.', 'Saying no clearly shows professionalism, not rudeness.'],
    result: ['That is a strong result. How would you scale it?', 'Well done. What did you learn from it?'],
    money: ['When salary comes up, name a range based on market data, not feelings.', 'Negotiate with numbers: your market value, not your needs.'],
    default: ['Please go on.', 'I am listening.'],
  },
  listener: {
    advice: ['我听到了。你觉得，哪一步对你来说最难？', '不用急着做决定。先说说，你心里最在意的是什么？'],
    vent: ['嗯，我在这里，慢慢说。你愿意说多少，就说多少。', '听起来这段时间真的很不容易。你已经撑了很久了。'],
    request: ['当然可以。你想让我怎么陪你？听着，还是帮你一起想办法？', '没问题。你想先聊聊，还是直接想办法？'],
    refuse: ['拒绝别人不是自私，是照顾好自己。你可以慢慢说“不”。', '你有权利说不。不用解释太多，一句“我做不到”就够了。'],
    result: ['真好，替你高兴。你是怎么做到的？', '这一步很不容易。你为自己争取到了。'],
    money: ['钱的事让人焦虑，很正常。我们可以先把数字列出来，一件一件看。', '别一个人扛着算账。说出来，我们一起理一理。'],
    default: ['嗯，我在听。', '你继续说，我在这里。'],
  },
  community: {
    advice: ['这事社区里有人遇到过，我可以帮你问问有什么现成的办法。', '先别急，我帮你查一下有哪些政策和资源能用。'],
    vent: ['辛苦了。社区这边有个活动，你可以来坐坐，不用一个人闷着。', '我听着呢。你愿意的话，我们可以一起想想接下来怎么办。'],
    request: ['没问题，这就是我的工作。你把情况跟我说说，我帮你对接。', '可以的。你先登记一下，我帮你联系相关部门。'],
    refuse: ['拒绝可以很礼貌：说“我能力有限”，再帮对方指条别的路。', '你不用什么都答应。先顾好自己，再帮别人。'],
    result: ['太好了！这事办成了，社区里又多一个好例子。', '不错！需要的话，我可以帮你把这个经验分享给更多人。'],
    money: ['钱的事，我可以帮你问问有没有补助或公益岗位。', '先别慌，咱们看看有哪些公开的渠道能帮你。'],
    default: ['我在呢，慢慢说。', '好，我记下了，还有吗？'],
  },
};
const NPC_WARM_TAIL = {
  wang: '做得好就继续找我。', li: '有问题随时来问。', laochen: '有事随时找我，咱哥俩不客气。',
  interviewer: 'Feel free to reach out anytime.', listener: '我一直都在。', community: '随时来社区找我。',
};
const NPC_GUARDED_TAIL = {
  wang: '先说到这儿吧。', li: '就这样吧。', laochen: '……我先听着。',
  interviewer: 'Let us leave it there for now.', listener: '……慢慢来，不着急。', community: '我先记下来。',
};
function npcIntentOf(input) {
  const t = (input || '').toLowerCase();
  const has = (...ks) => ks.some((k) => t.includes(k));
  if (has('拒绝', '不想做', '说不', '推掉', 'say no', 'refuse', 'decline')) return 'refuse';
  if (has('钱', '工资', '薪水', '涨薪', '加薪', '价钱', 'salary', 'pay', 'money', 'raise')) return 'money';
  if (has('完成', '搞定', '拿下', '通过', '成功', '做到了', 'done', 'achieved', 'passed', 'succeeded')) return 'result';
  if (has('帮我', '帮忙', '能帮', '求你', '请帮', 'help', 'can you', 'could you')) return 'request';
  if (has('难受', '委屈', '累', '烦', '难过', '伤心', '撑不下去', '压力大', 'stressed', 'sad', 'tired', 'exhausted')) return 'vent';
  if (has('请教', '建议', '怎么办', '怎么', '如何', 'should', 'how', 'what should')) return 'advice';
  return 'default';
}
// ---- v1.3 (P1-1): 每个意图由哪一个 values 维度驱动 ----
// advice/result -> competence（慕能型看重能力与结果）；
// vent/request -> reciprocity（重人情型更愿意接住倾诉与求助）；
// refuse -> autonomy（自主型更接受“不”）；money -> hierarchy
// （重等级型更在意谁说了算）；default -> competence。
const NPC_INTENT_VALUE = { advice: 'competence', result: 'competence', vent: 'reciprocity', request: 'reciprocity', refuse: 'autonomy', money: 'hierarchy', default: 'competence' };
function npcReply(npcId, input, memory, topic) {
  const table = NPC_REPLIES[npcId] || NPC_REPLIES.listener;
  const intent = npcIntentOf(input);
  // ---- v1.3 (P1-1 of the 2026-11-20 re-review): values 真正参与回复 ----
  // 每个意图由一个主导 value 驱动：求建议/谈结果 -> competence，倾诉/
  // 求助 -> reciprocity，拒绝 -> autonomy，谈钱 -> hierarchy，其他 ->
  // competence。主导 value ≥70 选第一条模板（更直接/更强硬），<70 选
  // 第二条（更温和/更留有余地）——同一 NPC、同一输入、同一历史，改
  // 主导 value 必换回复。backgroundTags 只作展示，npcReply 从不读它。
  const npc = (typeof NPCS !== 'undefined' ? NPCS : []).find((n) => n.id === npcId) || null;
  const values = (npc && npc.values) || { competence: 50, hierarchy: 50, reciprocity: 50, autonomy: 50 };
  const driving = NPC_INTENT_VALUE[intent] || 'competence';
  const variants = table[intent] || table.default;
  const idx = values[driving] >= 70 ? 0 : (variants.length > 1 ? 1 : 0);
  let text = variants[idx];
  const mem = memory || { trust: 50, history: [] };
  const trust = typeof mem.trust === 'number' ? mem.trust : 50;
  // 记忆：同主题聊过，引用最近一次玩家原话。
  const last = (mem.history || []).filter((h) => !topic || h.topic === topic).slice(-1)[0];
  if (last && last.playerText) {
    const snippet = last.playerText.slice(0, 14);
    text = (npcId === 'interviewer' ? `Last time you mentioned "${snippet}" — ` : `上次你说“${snippet}……”——`) + text;
  }
  if (trust >= 60) text += (NPC_WARM_TAIL[npcId] || '');
  else if (trust <= 20) text += (NPC_GUARDED_TAIL[npcId] || '');
  // 信任变化也读 values：支持性 +5（重人情型多 +1）；敌对 −5；
  // 讲出成果 +3，慕能型 NPC（competence ≥75）多 +2；倾诉 +1，
  // 重人情型（reciprocity ≥75）多 +1；其余 0。
  const t = (input || '').toLowerCase();
  let trustDelta = 0;
  if (['废物', '滚', '别烦', '你懂什么', '闭嘴', 'stupid', 'useless', 'shut up'].some((k) => t.includes(k))) trustDelta = -5;
  else if (['谢谢', '辛苦', '请教', '麻烦你', 'thanks', 'thank you'].some((k) => t.includes(k))) trustDelta = 5 + (values.reciprocity >= 75 ? 1 : 0);
  else if (intent === 'result') trustDelta = 3 + (values.competence >= 75 ? 2 : 0);
  else if (intent === 'vent') trustDelta = 1 + (values.reciprocity >= 75 ? 1 : 0);
  return { text, trustDelta, memoryNote: last ? 'referenced-history' : 'first-time', drivenBy: driving, drivingValue: values[driving] };
}
// 演练主题（不改正式世界线，不涉付费改命）。
const DRILL_TOPICS = [
  { id: 'family', label: '家庭沟通', npc: 'laochen' },
  { id: 'interview', label: '面试', npc: 'interviewer' },
  { id: 'refuse', label: '拒绝不合理要求', npc: 'wang' },
  { id: 'en-interview', label: '英文面试', npc: 'interviewer' },
  { id: 'sanctuary', label: '心灵驿站', npc: 'listener' },
  { id: 'voice', label: '语音面试', npc: 'interviewer' },
];
// 英文面试反馈：长度 / 具体成果 / 结构，三条，每条中英文对照。
function interviewEnFeedback(answer) {
  const text = (answer || '').trim();
  const words = text ? text.split(/\s+/).length : 0;
  const lines = [];
  let score = 0;
  if (words >= 20) { score += 1; lines.push('Answer length is good (20+ words). 回答够完整。'); }
  else if (words >= 8) { lines.push('A bit short — try 20+ words with one example. 回答偏短，试着加一个例子，20 词以上。'); }
  else { lines.push('Too short — one full sentence at least. 太短了，至少一整句话。'); }
  if (/\b(achieved|improved|increased|decreased|led|built|launched|delivered|reduced|grew)\b/i.test(text) || /%|\d+/.test(text)) { score += 1; lines.push('You named a concrete result. 有具体成果，好。'); }
  else { lines.push('Add a concrete result (a number or an outcome). 加一个具体成果（数字或结果）。'); }
  if (/\b(first|then|finally|because|so|as a result)\b/i.test(text)) { score += 1; lines.push('Structure is clear (first / then / finally). 结构清楚。'); }
  else { lines.push('Structure tip: first → then → result. 结构提示：先讲背景，再讲行动，最后讲结果。'); }
  return { score, lines };
}
// 心灵驿站：只陪伴疏导，不诊断、不开处方。出现自伤/自杀相关表述时
// 返回危机回复（含求助热线），不走普通对话模板。
const SANCTUARY_CRISIS_WORDS = ['不想活', '自杀', '活不下去', '伤害自己', 'suicide', 'kill myself', 'end my life'];
function sanctuaryReply(input) {
  const t = (input || '');
  if (SANCTUARY_CRISIS_WORDS.some((k) => t.toLowerCase().includes(k.toLowerCase()))) {
    return { crisis: true, text: '听到你这么说，我很在意你。你不是一个人在扛：请立刻联系可以信任的人，或拨打心理援助热线 12356（24 小时）/ 希望24热线 400-161-9995。如果正在危险中，请拨打 110 / 120。' };
  }
  return { crisis: false, text: null };
}
// ---- v1.2 (P1-7), v1.3 (P1-2 of the 2026-11-20 re-review): 善意帮助的来源 ----
// 关系好：找信任最高的 NPC（trust ≥50）；其次伴侣（H4 ≥30）；再按
// 立场找老李/王姐；人脉 ≥40 找老陈；以上都没有：陌生人善意 / 公共
// 资源 / 社区支持。保证“总能获得一个支持机会”，不保证指定 NPC 变好。
// v1.3：站队/人脉后备路径也要过信任关——信任 <50 的 NPC 不会无条件
// 帮忙，改走社区/陌生人。没打过交道的 NPC 信任记中立 50（立场本身
// 就是一次关系，v1.2 的行为保留）；有明确敌意（trust <50）时不选他。
function npcTrustOf(meta, npcId) {
  const mem = (meta && meta.npcMemory) || {};
  const m = mem[npcId];
  return (m && typeof m.trust === 'number') ? m.trust : 50;
}
function kindnessSource(state, meta) {
  const mem = (meta && meta.npcMemory) || {};
  let best = null;
  for (const id of Object.keys(mem)) {
    const m = mem[id];
    if (m && typeof m.trust === 'number' && m.trust >= 50 && (!best || m.trust > mem[best].trust)) best = id;
  }
  if (best) {
    const npc = (typeof NPCS !== 'undefined' ? NPCS : []).find((n) => n.id === best);
    return { kind: 'npc', npcId: best, label: npc ? npc.name : best };
  }
  if (state.flags && state.flags.relationship === 'partner' && state.sealed && state.sealed.H4 && state.sealed.H4.value >= 30) {
    return { kind: 'partner', npcId: null, label: '伴侣' };
  }
  if (state.flags && state.flags.stance === 'li' && npcTrustOf(meta, 'li') >= 50) return { kind: 'npc', npcId: 'li', label: '老李' };
  if (state.flags && state.flags.stance === 'wang' && npcTrustOf(meta, 'wang') >= 50) return { kind: 'npc', npcId: 'wang', label: '王姐' };
  if ((state.attrs && state.attrs.network || 0) >= 40 && npcTrustOf(meta, 'laochen') >= 50) return { kind: 'npc', npcId: 'laochen', label: '老陈' };
  return { kind: 'stranger', npcId: 'community', label: '社区服务中心的工作人员' };
}

// ---- v1.4.4：住房推导、家庭打钱/助学贷款、OSS 变现、AI 订阅、年初金钱结算 ----
// 全部是纯逻辑（不碰 DOM、不碰 G），供 game.js 的年屏调用、供测试直接断言。

// C2：住房显示按实际人生路径与在读状态推导，删除“turn > T4 = 毕业”
// 的统一判据。代码里没有独立的“在读”字段，从学历分支 / 当前职业 /
// 阶段标志推导；推导不出时按“在读”处理（宁可多显示一学期宿舍，
// 也不把在读玩家错标成毕业）。
function isEnrolled(s) {
  const fl = s.flags || {};
  if (fl.abroad && !(s.commitments && s.commitments.B)) return false; // 海外路径单独列
  if (fl.gradSchool) return true; // 读研在读（游戏内无读研毕业节点）
  if (fl.clinicalPath && !(s.commitments && s.commitments.B)) return true; // 临床 T5 方向、T6 未签工作
  if (s.commitments && s.commitments.B) return false; // 已签工作
  return (s.turn || 0) <= 5; // T2–T5：本科在读（含 T5 毕业选择年，签工作前仍住宿舍）
}

// C2：年屏住房语义。overseas 不满足 home 执念指标的住房项（engine.js
// obsessionScore 只认 dorm/rent）；回国后按实际住处重算。
// 已知局限：overseas 是地点、不是居住稳定性；当前出国路径 T7 即回
// （短期），若以后出现长期海外路径再议。
function housingDisplay(s) {
  const fl = s.flags || {};
  if (fl.housing === 'overseas' || (fl.abroad && !(s.commitments && s.commitments.B))) return '海外住宿';
  if (fl.housing === 'rent') {
    // v1.4.4 Q7：在读但已搬出（不住宿舍）也显示租房，不因在读被改回宿舍。
    if (isEnrolled(s)) return '租房';
    const working = fl.employment === 'employed' || fl.employment === 'startup' || fl.employment === 'freelance';
    return working ? '租房' : '继续租房';
  }
  return isEnrolled(s) ? '宿舍' : '暂住家里';
}

// Q9：国家助学贷款金额（万元），按触发年的游戏年份查表。
// 表驱动（STUDENT_LOAN_TABLE，data.js），不写 if-else 链。
function loanAmountForYear(year) {
  const table = (typeof STUDENT_LOAN_TABLE !== 'undefined') ? STUDENT_LOAN_TABLE : [
    { untilYear: 2013, amount: 0.6 }, { untilYear: 2020, amount: 0.8 },
    { untilYear: 2022, amount: 1.2 }, { untilYear: 2023, amount: 1.6 },
    { untilYear: Infinity, amount: 2.0 },
  ];
  for (let i = 0; i < table.length; i++) {
    if (year <= table[i].untilYear) return table[i].amount;
  }
  return 2.0;
}

// 游戏年份 = 高考年 + 回合 − 1（era.js calendarYearForTurn）。
// 旧存档/测试存档没有 flags.era 时，用出身年份回退。
function gameYearForTurn(s, turn) {
  const era = s.flags && s.flags.era;
  if (era && era.examYear) return era.examYear + turn - 1;
  if (s.origin && s.origin.birthYear) return s.origin.birthYear + 17 + turn;
  return 2010 + turn;
}

// §4：打钱事件与贷款事件的触发年，开局时由种子固定（hashRoll，
// FNV-1a，不动 G.rng——omen 统计 708/1100 = 0.6436 不得变）。
// 两把钥匙只定年份、不定路径：路径开局即定——孤儿只走贷款，
// 非孤儿只走打钱（r7 P0-C）。
function familyGiftTurn(seed) { return 2 + Math.floor(hashRoll(seed, 0, 'family-gift') * 3); }
function orphanLoanTurn(seed) { return 2 + Math.floor(hashRoll(seed, 0, 'orphan-loan') * 3); }

// §4 (r5 规则 4)：打钱事件的捐赠人必须来自真实记录，绝不编造。
// model → 爸妈；absentFather → 妈妈；absentMother → 爸爸；
// absentBoth → 奶奶（出身卡本身写明“你跟着奶奶长大”“奶奶是你真正
// 的监护人”）；orphan → 无（走贷款路径）；npd → 仅 E4 有触发（Q1），
// 其他 E 档无触发。断亲 → 无触发。返回 null = 不触发。
function familyGiftDonor(s) {
  const fl = s.flags || {};
  if (fl.estranged) return null;
  const key = s.origin && s.origin.familyKey;
  const tier = s.origin && s.origin.econ && s.origin.econ.tier;
  if (key === 'model') return { donor: '爸妈', key: 'model' };
  if (key === 'absentFather') return { donor: '妈妈', key: 'absentFather' };
  if (key === 'absentMother') return { donor: '爸爸', key: 'absentMother' };
  if (key === 'absentBoth') return { donor: '奶奶', key: 'absentBoth' };
  if (key === 'npd') return tier === 'E4' ? { donor: '爸妈', key: 'npd', conditional: true } : null;
  return null;
}

// §4 (r5 规则 4)：接受打钱时的家庭线变化——确定性表，只有两行 +1
// （model+爸妈、absentBoth+奶奶）；NPD+E4 接受 → −1（Q1）；其余
// 一切不清楚的 → 0。捐赠人已确认 ≠ 安全关系记录。
function familyGiftLineDelta(s, donor) {
  if (!donor) return 0;
  if (donor.key === 'npd' && donor.conditional) return -1;
  if (donor.key === 'model' && donor.donor === '爸妈') return 1;
  if (donor.key === 'absentBoth' && donor.donor === '奶奶') return 1;
  return 0;
}

// §4 (P0-2)：supportCash 的同一局读数。断亲读 0 与开局常量读数是
// 同一条函数分支（era.js supportCash 的 estranged 参数），不是两处
// 各写死的 0。
function supportCashFor(s) {
  if (!s.origin) return 0;
  return supportCash(s.origin.econ, s.origin.familyKey, !!(s.flags && s.flags.estranged));
}

// §5/§6：可经营年 / 可用学习年 = 该年年屏是否提供开源（或系统学习/
// 考证学习）入口。权威记录是 flags.actionableYears[turn]（通用年屏
// 渲染时写入）；旧存档无记录时回退到回合号规则：T2 起的通用年。
// 特殊年（T5/T6/T9/T12/T14/T16/T18）年屏不提供这些入口——这是代码
// 事实（certHtml / yearActionButtons 只在通用年路径调用），不是按
// 回合号硬编码的规则。
function isActionableYear(s, turn) {
  const fl = s.flags || {};
  if (fl.actionableYears && typeof fl.actionableYears[turn] !== 'undefined') return !!fl.actionableYears[turn];
  const specials = (typeof SPECIAL_TURNS !== 'undefined') ? SPECIAL_TURNS : [5, 6, 9, 12, 14, 16, 18];
  return turn >= 2 && specials.indexOf(turn) === -1;
}
function isAvailableLearningYear(s, turn) {
  const fl = s.flags || {};
  if (fl.learningYears && typeof fl.learningYears[turn] !== 'undefined') return !!fl.learningYears[turn];
  return isActionableYear(s, turn);
}

// §5：影响力档位。50–79 → tier 1；≥80 → tier 2；<50 → 无收益。
function ossTierFor(influence) {
  if (influence >= 80) return 2;
  if (influence >= 50) return 1;
  return 0;
}
// §5：档位金额（万元/年），按收入种拆分。tier 1 全是咨询 2 万；
// tier 2 = 赞助 2 万 + 咨询 2 万。
function ossTierIncome(tier) {
  const table = (typeof OSS_TIER_INCOME !== 'undefined') ? OSS_TIER_INCOME : {
    1: { sponsorship: 0, consulting: 2, total: 2 },
    2: { sponsorship: 2, consulting: 2, total: 4 },
  };
  return table[tier] || { sponsorship: 0, consulting: 0, total: 0 };
}
// §5：变现来源的收入种文案（按 baseKind，不统一写“开源项目赞助”）。
function ossIncomeKindWord(baseKind) {
  if (baseKind === 'content') return '稿酬/内容合作';
  if (baseKind === 'community') return '项目合作/社区服务相关收入';
  return '开源项目赞助/维护合作';
}
// §5：变现资格 = 影响力达标 ∧ 有项目记录（做过开源/社区/内容行动）
// ∧ 该档位尚未建立来源。
function ossQualifies(s) {
  const fl = s.flags || {};
  if (!fl.ossIncome) return ossTierFor((s.attrs && s.attrs.influence) || 0) > 0 && (fl.ossCount || 0) >= 1;
  return false;
}
// §5：当年应发的 OSS 收入。档位跟当前影响力走（上限 = 已确认档位）；
// <50 暂停（来源保留）；连续 3 个可经营年未经营 → 暂停。
// 两个暂停原因独立、须分别列出；可同时成立；收入仍为 0。
function ossIncomeForYear(s, turn) {
  const fl = s.flags || {};
  const inc = fl.ossIncome;
  if (!inc) return null;
  const influence = (s.attrs && s.attrs.influence) || 0;
  const reasons = [];
  if (influence < 50) reasons.push('influence');
  if ((fl.ossIdleActionableYears || 0) >= 3) reasons.push('idle');
  if (reasons.length) return { sponsorship: 0, consulting: 0, total: 0, paused: true, reasons, tier: 0 };
  const tier = Math.min(inc.tier, ossTierFor(influence));
  const amt = ossTierIncome(tier);
  return { sponsorship: amt.sponsorship, consulting: amt.consulting, total: amt.total, paused: false, reasons: [], tier };
}

// §5 (r5 规则 2)：封存 turn−1 年的维护结果。只在进入新年时跑一次，
// 由 flags.ossMaintenanceSettledTurn 守卫（独立于 annualMoneyTurn——
// annualMoneyTurn 守的是本年钱结算，不是去年维护计数，绝不共用）。
// 上一年可经营 + 未做开源行动 → +1；做了行动 → 清零并更新
// lastActiveTurn；上一年无入口 → 计数不变（不计也不清）。
// 特殊年也封存（封存结果是“计数不变”，照样写）。
// 旧存档没有逐年记录时：无证据不加计数，只写封存标记。
function sealOssMaintenance(s, turn) {
  const fl = s.flags = s.flags || {};
  const prev = turn - 1;
  if (fl.ossMaintenanceSettledTurn === prev) return { sealed: false, already: true };
  let count = fl.ossIdleActionableYears || 0;
  let prevActionable = false;
  let prevDidOss = false;
  if (fl.ossIncome) {
    prevActionable = isActionableYear(s, prev);
    prevDidOss = !!(fl.ossActionTurns && fl.ossActionTurns[prev]);
    if (prevActionable) {
      if (prevDidOss) { count = 0; fl.ossIncome.lastActiveTurn = prev; }
      else count += 1;
    }
  }
  fl.ossIdleActionableYears = count;
  fl.ossMaintenanceSettledTurn = prev;
  return { sealed: true, count, prevActionable, prevDidOss };
}

// §5 (r5 规则 1)：同项目同种同年收入取 max。OSS 在年初已付 ossPaid，
// 创业在年末实际到账 ventureRealized——后建业务只补差额。
// 创业预期 4 万但实际到账 0 → 不补；实际 1 万 → 不补（max(2,1)=2）；
// 实际 4 万 → 补 2 万。验收看玩家最终余额，不只看结算日志。
function ossMaxTopUp(ossPaid, ventureRealized) {
  return Math.max(0, Math.round(((ventureRealized || 0) - (ossPaid || 0)) * 10) / 10);
}
// §5 (r5 规则 1)：创业收入归属到 OSS 的哪个收入种。
// ai-tool → 咨询；content → 赞助；opensrc 不产生现金；
// ecommerce / service 等无法按种拆分 → null（走规则 1 第 5 条：
// 先建渠道单一归属 + 建第二家前警告）。
function ventureIncomeKind(archId) {
  if (archId === 'ai-tool') return 'consulting';
  if (archId === 'content') return 'sponsorship';
  return null;
}
// §5：创业原型与 OSS 变现来源的 baseKind 是否同项目。
// opensrc 行动 ↔ opensrc 创业 / ai-tool 创业（公开做的 AI 工具）；
// content 行动 ↔ content 创业；community 行动没有对应创业原型，
// 永不绑定。
function ossKindMatches(archId, baseKind) {
  if (baseKind === 'content') return archId === 'content';
  if (baseKind === 'opensrc') return archId === 'opensrc' || archId === 'ai-tool';
  return false;
}
// §5 (r5 规则 1 第 5 条)：建第二家同源业务前的警告文案（ChatGPT
// 限定措辞，不写“预计增量为 0”）。
function ossOverlapWarningFor(s, archId) {
  const fl = s.flags || {};
  const inc = fl.ossIncome;
  if (!inc) return null;
  if (!ossKindMatches(archId, inc.baseKind)) return null;
  return '当前无法独立核算两条业务的重叠收益。为防止重复结算，同源收益暂按先建立渠道计算；后续业务可能产生的额外收益不会自动叠加。';
}
// §5：创业创建时绑定项目 id（同项目同种同年只结算一次的前提）。
// 返回绑定的 projectId 或 null。先建渠道记录在来源记录里，永不改写。
function bindVentureToOss(s, venture) {
  const fl = s.flags || {};
  const inc = fl.ossIncome;
  if (!inc || !venture) return null;
  if (!ossKindMatches(venture.archetype, inc.baseKind)) return null;
  venture.projectId = inc.projectId;
  venture.incomeChannel = 'oss-first';
  return inc.projectId;
}
// §5：OSS 来源建立时，若已有同种创业在跑，把来源绑到该项目上
// （创业先建，OSS 后建——同一 max 算法，双向都适用）。
function bindOssToVenture(s) {
  const fl = s.flags || {};
  const inc = fl.ossIncome;
  if (!inc) return null;
  const v = (s.ventures || []).find((x) => (x.status === 'active' || x.status === 'running') && ossKindMatches(x.archetype, inc.baseKind));
  if (!v) return null;
  if (!v.projectId) v.projectId = 'v-' + v.id;
  inc.projectId = v.projectId;
  v.incomeChannel = 'venture-first';
  return v.projectId;
}

// §6：AI 订阅状态。flags.aiSub = { paidForTurn, benefitValidTurn,
// autoRenew, pendingNextAvailable }。paidForTurn = 最后付过费的年份；
// benefitValidTurn = 权益有效的年份；autoRenew = 已授权下年自动续费；
// pendingNextAvailable = 已登记“在下一个可用学习年启用订阅”。
// 订阅只在已解锁外网时生效：与 game.js 的 internetUnlocked 同义
// （开局解锁：bg.trading 或 E3/E4；或已集齐 3 条线索）。engine.js
// 的结算逻辑自带此判定，不依赖 game.js 的加载顺序。正常流程里
// autoRenew 为真即已解锁，此处是防呆：未解锁时不扣费、授权保留。
function aiSubInternetUnlocked(s) {
  const o = s.origin || {};
  if (o.bg && o.bg.trading) return true;
  const tier = o.econ && o.econ.tier;
  if (tier === 'E3' || tier === 'E4') return true;
  return !!((s.flags.hiddenPlots || {}).internet || {}).unlocked;
}

function aiSubOf(s) {
  const fl = s.flags = s.flags || {};
  if (!fl.aiSub) fl.aiSub = { paidForTurn: null, benefitValidTurn: null, autoRenew: false, pendingNextAvailable: false };
  return fl.aiSub;
}
// §6：权益当且仅当 benefitValidTurn === 当前回合。
function aiSubBenefit(s, turn) {
  return aiSubOf(s).benefitValidTurn === turn;
}
// §6：AI 订阅年费（万元/年）。
function aiSubPrice() { return (typeof AI_SUB_PRICE !== 'undefined') ? AI_SUB_PRICE : 0.5; }
// §6：游戏年份 ≥2023 才出现订阅卡（2022 是过渡年，不开放）。
function aiSubEraOpen(s, turn) {
  const minYear = (typeof AI_SUB_MIN_YEAR !== 'undefined') ? AI_SUB_MIN_YEAR : 2023;
  return gameYearForTurn(s, turn) >= minYear;
}
// §6 (r5 规则 3)：下一年自动续费 Y 万的预告——打钱卡/贷款卡上的净额行
// 用。willCharge = 授权 ∧ 可用学习年 ∧ 年代已开 ∧ ② 之后现金 ≥0.5 万。
function aiSubRenewalPreview(s, turn, cashAfterCard) {
  const sub = aiSubOf(s);
  const authorized = sub.autoRenew || sub.pendingNextAvailable;
  if (!authorized) return { willCharge: false, amount: 0 };
  if (!aiSubInternetUnlocked(s)) return { willCharge: false, amount: 0 };
  if (!isAvailableLearningYear(s, turn)) return { willCharge: false, amount: 0 };
  if (!aiSubEraOpen(s, turn)) return { willCharge: false, amount: 0 };
  if (sub.paidForTurn === turn) return { willCharge: false, amount: 0 };
  if ((cashAfterCard || 0) < aiSubPrice()) return { willCharge: false, amount: 0 };
  return { willCharge: true, amount: aiSubPrice() };
}

// §6 (r5 规则 3)：步骤 ⑤ 的扣费优先级表——每年新年、处理订阅之前
// 按此顺序判定，一年最多一次扣费决策：
//   已在本年付过（paidForTurn === turn）→ 不再扣费，权益有效；
//     若 pendingNextAvailable 仍为真（本不应发生），已付优先，
//     不扣费，清掉待启用授权。
//   未付 ∧ 有授权（autoRenew 或 pendingNextAvailable）∧ 本年可学
//     → 至多扣一次 0.5 万。
//   未付 ∧ 有授权 ∧ 本年不可学 → 不扣费，授权保留。
//   未付 ∧ 无授权 ∧ 本年可学 → 不自动扣费，可手动购买。
//   未付 ∧ 任何授权 ∧ 无下一个可用年（终局）→ 不产生新的无效购买。
// 扣费成功：更新 paidForTurn / benefitValidTurn、清
// pendingNextAvailable、autoRenew = true；本年不再扣费。
// 余额不足：不扣费、不给权益、保留授权（r5 规则 3 优先于 r4 的
// auto-expire：授权保留，下一个可用学习年重试；玩家也可随时取消）、
// 显示明确的余额不足提示；当年有钱 + 有真实学习机会时可手动重订。
// 通知卡在 ⑥ 落盘之后弹出（写进 flags.aiRenewNotice，由年屏渲染），
// 不得阻塞在 ⑤ 与 ⑥ 之间；⑤ 的扣费与到期判定自带幂等键
// subRenewSettledTurn。
function aiSubRenew(s, turn) {
  const fl = s.flags;
  const sub = aiSubOf(s);
  if (fl.subRenewSettledTurn === turn) return { charged: false, already: true };
  if (sub.paidForTurn === turn) {
    if (sub.pendingNextAvailable) sub.pendingNextAvailable = false;
    fl.subRenewSettledTurn = turn;
    return { charged: false, already: true };
  }
  const authorized = sub.autoRenew || sub.pendingNextAvailable;
  if (!authorized) { fl.subRenewSettledTurn = turn; return { charged: false }; }
  // v1.4.4（r6 §6 末局）：进入 T18 且本年无可学习行动时，未兑现的
  // pendingNextAvailable 授权失效，不带到终局结算之后。
  if (turn === 18 && !isAvailableLearningYear(s, turn)) {
    if (sub.pendingNextAvailable) sub.pendingNextAvailable = false;
    fl.subRenewSettledTurn = turn;
    return { charged: false, deferred: true, lapsed: true };
  }
  if (!isAvailableLearningYear(s, turn)) return { charged: false, deferred: true };
  if (!aiSubInternetUnlocked(s)) return { charged: false, deferred: true };
  if (!aiSubEraOpen(s, turn)) return { charged: false, deferred: true };
  if ((s.attrs.money || 0) < aiSubPrice()) {
    fl.aiRenewNotice = { turn, text: 'AI 订阅到期没钱续了，加成已停。' };
    fl.subRenewSettledTurn = turn;
    return { charged: false, failed: true, line: 'AI 订阅：余额不足，未续费，加成已停。' };
  }
  s.attrs.money = Math.round((s.attrs.money - aiSubPrice()) * 10) / 10;
  sub.paidForTurn = turn;
  sub.benefitValidTurn = turn;
  sub.autoRenew = true;
  sub.pendingNextAvailable = false;
  fl.subRenewSettledTurn = turn;
  return { charged: true, line: 'AI 订阅：自动续费 0.5 万，学习效率 +20%。' };
}

// §5 ④：年初发 OSS 收入。记录当年已付（定位 ④ 完成）；暂停时也记
// 录（暂停原因随记录走）。已发过不重发。
function ossIssueYearStart(s, turn) {
  const fl = s.flags;
  const inc = fl.ossIncome;
  if (!inc) return null;
  inc.paid = inc.paid || {};
  if (inc.paid[turn]) return null;
  const amt = ossIncomeForYear(s, turn);
  inc.paid[turn] = { sponsorship: amt.sponsorship, consulting: amt.consulting, total: amt.total, paused: amt.paused, reasons: amt.reasons };
  const kindWord = ossIncomeKindWord(inc.baseKind);
  if (amt.paused) {
    const reasonText = amt.reasons.map((r) => r === 'influence' ? '影响力不足（<50）' : '项目长时间未维护').join('、');
    return { line: '开源变现：本年暂停（' + reasonText + '），收入 0 万。来源保留：' + kindWord + '。', paid: 0 };
  }
  if (amt.total > 0) s.attrs.money = Math.round(((s.attrs.money || 0) + amt.total) * 10) / 10;
  return { line: '开源变现：' + kindWord + ' +' + amt.total + ' 万（赞助 ' + amt.sponsorship + ' 万、咨询 ' + amt.consulting + ' 万）。', paid: amt.total };
}

// 年初金钱结算（r6 P0-5 / r7 P0-B / r8 P0-D/P0-E / r8.1 §1）。
// 执行序（步骤编号保留 r6，执行顺序如下）：
//   ① 封存上一年度维护结果
//   ③ 进入新年 + 占位写入 flags.annualMoneyClaimedTurn（立即落盘）
//   ④ 发 OSS 收入
//   ② 打钱卡/贷款卡（玩家选择，流程在此等待决定）
//   ⑤ AI 续费检查（用步 ② 之后的现金判定）
//   ⑥ 提交写入 flags.annualMoneyTurn
// ③④⑤⑥ 是同一个结算块，② 是块内唯一等待玩家输入的异步点。
// ③ 的 claim 与 ④ 的收入发放必须在同一帧内同步完成，claim 之后
// 必然执行 ④。⑤ 的续费失败通知卡在 ⑥ 落盘之后弹出，不得阻塞在
// ⑤ 与 ⑥ 之间；若 UI 限制必须阻塞，则 ⑤ 的扣费与到期判定自带幂等键
// subRenewSettledTurn。
// 重入三路：(a) annualMoneyTurn == 当前回合 → 跳过 ④/⑤；
// (b) claimedTurn == 当前回合且 annualMoneyTurn != 当前回合 → 从中断
// 处继续，不重发 OSS、不重扣续费；(c) 两者皆无 → 写 claim 继续。
// 中断处由效果记录定位（④ 看当年 OSS 已付记录、⑤ 看 paidForTurn）。
// ⑤ 的定位规则后加：此判定依赖手动订阅不得早于 ⑥——手动订阅按钮只
// 在 ⑥ 之后（年屏）出现；若有人把订阅按钮移到行动之前，该判定立即
// 误判（另有 subRenewSettledTurn 作 ⑤ 的完成记录，可靠得多）。
function annualMoneySettle(s, turn, persist) {
  const fl = s.flags = s.flags || {};
  if (fl.annualMoneyTurn === turn) {
    const lines = (fl.annualMoneyLines && fl.annualMoneyLines[turn]) || [];
    return { status: 'done', lines };
  }
  if (fl.annualMoneyClaimedTurn === turn) return annualMoneyResume(s, turn, persist);
  // (c) 未开始：①③④ 同步执行。
  sealOssMaintenance(s, turn);
  fl.annualMoneyClaimedTurn = turn;
  const lines = [];
  const oss = ossIssueYearStart(s, turn);
  if (oss) lines.push(oss.line);
  fl.annualMoneyLines = fl.annualMoneyLines || {};
  fl.annualMoneyLines[turn] = lines;
  if (persist) persist();
  const card = step2CardFor(s, turn);
  if (!card) return annualMoneyFinish(s, turn, persist, lines);
  return { status: 'awaiting-card', card, lines };
}

function annualMoneyResume(s, turn, persist) {
  const fl = s.flags;
  const lines = (fl.annualMoneyLines && fl.annualMoneyLines[turn]) || [];
  // ④ 定位：当年 OSS 已付记录存在 → ④ 已完成；无 OSS 来源 → ④ 无事可做。
  // claim 已写但 ④ 未执行（只可能在 claim 写后、④ 执行前中断；同步
  // 实现里这一支基本走不到，留作防呆）：补发 ④。
  const ossDone = !fl.ossIncome || !!(fl.ossIncome.paid && fl.ossIncome.paid[turn]);
  if (!ossDone) {
    const oss = ossIssueYearStart(s, turn);
    if (oss) lines.push(oss.line);
    fl.annualMoneyLines = fl.annualMoneyLines || {};
    fl.annualMoneyLines[turn] = lines;
    if (persist) persist();
  }
  const card = step2CardFor(s, turn);
  if (!card) return annualMoneyFinish(s, turn, persist, lines);
  return { status: 'awaiting-card', card, lines };
}

// 步骤 ② 的卡：种子年才有；孤儿只走贷款，非孤儿只走打钱（r7 P0-C）。
// Debt ≥4 → 贷款卡不触发（P1-7：年屏在种子年显示一次“负债已高，
// 无法再贷”）；Debt = 3 → 卡面提示“接受后 Debt 到 4，距躯体化只差一步”。
function step2CardFor(s, turn) {
  const fl = s.flags || {};
  const isOrphan = s.origin && s.origin.familyKey === 'orphan';
  if (isOrphan) {
    if (fl.orphanLoanStatus && fl.orphanLoanStatus !== 'undecided') return null;
    if (turn !== orphanLoanTurn(s.seed)) return null;
    if ((s.attrs && s.attrs.debt || 0) >= 4) return null;
    return { kind: 'loan', amount: loanAmountForYear(gameYearForTurn(s, turn)), debtWarning: (s.attrs.debt || 0) === 3 };
  }
  if (fl.familyGiftStatus && fl.familyGiftStatus !== 'undecided') return null;
  if (turn !== familyGiftTurn(s.seed)) return null;
  const donor = familyGiftDonor(s);
  if (!donor) return null;
  const cap = supportCashFor(s);
  if (cap < 1) return null;
  return { kind: 'gift', donor, amount: Math.min(2, cap), lineDelta: familyGiftLineDelta(s, donor) };
}

// 步骤 ② 的选择：选择结果与数值变化同一次完整状态提交（状态 +
// 现金 + Debt + 家庭线同批落盘，不得先存状态后存现金或反之）。
// 调用方在返回后立即落盘（persist）。拒绝 → 按原现金走 ⑤。
// 决定后继续 ⑤⑥（续费按步 ② 之后的现金判定）。
function annualMoneyDecide(s, turn, choice, persist) {
  const fl = s.flags;
  const card = step2CardFor(s, turn);
  if (!card) return { ok: false, error: 'no-card' };
  const lines = (fl.annualMoneyLines && fl.annualMoneyLines[turn]) || [];
  if (card.kind === 'gift') {
    if (choice === 'accept') {
      fl.familyGiftStatus = 'accepted';
      s.attrs.money = Math.round(((s.attrs.money || 0) + card.amount) * 10) / 10;
      if (card.lineDelta) s.attrs.family = Math.max(0, (s.attrs.family || 0) + card.lineDelta);
      lines.push('家里打钱：+' + card.amount + ' 万' + (card.lineDelta ? '，家庭线 ' + (card.lineDelta > 0 ? '+' : '') + card.lineDelta : '') + '。');
    } else {
      fl.familyGiftStatus = 'declined';
      lines.push('家里打钱：拒绝了这笔钱。');
    }
  } else {
    if (choice === 'accept') {
      fl.orphanLoanStatus = 'accepted';
      s.attrs.money = Math.round(((s.attrs.money || 0) + card.amount) * 10) / 10;
      s.attrs.debt = Math.min(5, (s.attrs.debt || 0) + 1);
      lines.push('助学贷款：+' + card.amount + ' 万，Debt +1。');
    } else {
      fl.orphanLoanStatus = 'declined';
      lines.push('助学贷款：拒绝了这笔贷款。');
    }
  }
  fl.annualMoneyLines = fl.annualMoneyLines || {};
  fl.annualMoneyLines[turn] = lines;
  const done = annualMoneyFinish(s, turn, persist, lines);
  done.card = card;
  return done;
}

// 步骤 ⑤⑥：AI 续费检查（用步 ② 之后的现金判定）→ 提交写入
// flags.annualMoneyTurn。续费失败通知（flags.aiRenewNotice）只写
// 不弹，由年屏在 ⑥ 落盘之后渲染。
function annualMoneyFinish(s, turn, persist, lines) {
  const fl = s.flags;
  const sub = aiSubRenew(s, turn);
  if (sub.line) lines.push(sub.line);
  fl.annualMoneyTurn = turn;
  fl.annualMoneyLines = fl.annualMoneyLines || {};
  fl.annualMoneyLines[turn] = lines;
  if (persist) persist();
  return { status: 'done', lines };
}

if (typeof module !== 'undefined') {
  module.exports = { SAVE_KEY, META_KEY, VERSION, PRODUCT_VERSION, blankAttrs, newRun, saveGame, loadGame, clearSave, saveKeyForSlot, exportCode, importCode, loadMeta, saveMeta, pressureTier, settleYear, sealDie, omenTrueClaim, omenMisleadingClaim, omenClaimsFor, offerTier, layoffChance, gambleChance, gambleChanceFrom, tierLabel, h5Level, fResilience, careSubjectFor, sealedCareSubject, estrangementScope, migrateSave, severancePay, obsessionScore, counterfactualFlips, postFailureMitigation, classifyVenture, nonVentureReason, startVenture, ventureChance, ventureThemes, resolveVentureYear, rewardText, majorAdmissionLine, bestReachableMajor, resolveAdmission, retirementAgeFor, retirementYearFor, hashRoll, npcReply, npcIntentOf, interviewEnFeedback, sanctuaryReply, kindnessSource, npcTrustOf, DRILL_TOPICS, RENT_MIGRATION_NOTE, isEnrolledForMigration, isEnrolled, housingDisplay, loanAmountForYear, gameYearForTurn, familyGiftTurn, orphanLoanTurn, familyGiftDonor, familyGiftLineDelta, supportCashFor, isActionableYear, isAvailableLearningYear, ossTierFor, ossTierIncome, ossIncomeKindWord, ossQualifies, ossIncomeForYear, sealOssMaintenance, ossMaxTopUp, ventureIncomeKind, ossKindMatches, ossOverlapWarningFor, bindVentureToOss, bindOssToVenture, aiSubOf, aiSubBenefit, aiSubPrice, aiSubEraOpen, aiSubRenewalPreview, aiSubRenew, ossIssueYearStart, annualMoneySettle, annualMoneyResume, step2CardFor, annualMoneyDecide, annualMoneyFinish };
}
