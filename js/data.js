'use strict';
/**
 * Content pools for 《歧路花开》 v5.
 * All content is local and template-based: no network, no model call.
 * Numbers follow the v5 design doc (alipay-emerge-rpg-design-20261116.md).
 */

const DIFFICULTIES = {
  easy:     { name: '简单', recovery: -6, collapseRebound: -30, judgeMod: +10, lockedOptions: 0, note: '世界对你温和一点。恢复更快，判定更宽容。' },
  normal:   { name: '一般', recovery: -4, collapseRebound: -20, judgeMod: 0,  lockedOptions: 0, note: '不多不少，就是人生本来的样子。' },
  hard:     { name: '困难', recovery: -2, collapseRebound: -10, judgeMod: -5,  lockedOptions: 3, note: '社会资本那几条路，有三条不存在。' },
  nightmare:{ name: '噩梦', recovery: 0,  collapseRebound: -5,  judgeMod: -10, lockedOptions: 6, note: '“向家里借钱”“辞职回家休整”“找导师内推”——这几条路压根不存在。' },
};

const OBSESSIONS = [
  { id: 'money',   name: '经济独立', desc: '35 岁时不再为钱低头。' },
  { id: 'seen',    name: '被人看见', desc: '做出一件能署上自己名字的事。' },
  { id: 'home',    name: '回家',     desc: '离父母近一点，别让他们先老。' },
  { id: 'free',    name: '自由支配时间', desc: '时间是自己的，不是公司的。' },
  { id: 'love',    name: '一段稳的关系', desc: '有人一起扛，也有人等你回家。' },
  { id: 'health',  name: '身体不出问题', desc: '别在 35 岁之前把身体先交出去。' },
];

// Family types. Weights follow the design: 缺席类七成走倾向、三成走反例池
// (implemented as: 70% of the time the pool's typical fragments are used,
// 30% a "反例" fragment — e.g. the absent father is the one who backs you).
const FAMILIES = {
  model: {
    name: '模范父母', weight: 5,
    desc: '无条件的爱，父亲好，母亲也好。',
    money: 5, health: 85, stress: 10,
    locale: 'city', // v0.7: 户口地层级 — city 省会 / county 县城 / town 镇上（大事记条件用）
    lines: ['家庭', '父母', '经济', '城市', '一句判词'],
    card: {
      family: '父母都在身边，吵架也当面吵，和好也当面和好。',
      parents: '爸爸话不多，妈妈爱张罗，家里的大事都上桌谈。',
      money: '经济：中产，不富裕，但你从没为学费发过愁。',
      city: '城市：省会，离家三小时车程。',
      verdict: '你没得选的那部分，恰好是温和的那部分。',
    },
    fragments: [
      '小学三年级，你发烧到 39 度，妈妈半夜背你下楼打车，爸爸在后面拎着热水袋追。',
      '初二那年你考砸了，爸爸没骂你，只说了一句：下次把错题抄一遍给我看。',
      '高三那年冬天，你熬夜刷题，妈妈把煮好的鸡蛋塞进你手里，说趁热吃，别凉了。',
    ],
    counter: '高三那年，爸爸第一次在饭桌上说：志愿你自己定，我们兜底。',
  },
  absentFather: {
    name: '父亲缺席', weight: 30,
    desc: '父亲长期不在身边，或在身边也不管。',
    money: 2, health: 75, stress: 20,
    locale: 'county',
    card: {
      family: '爸爸常年在外，一年回家两次，视频里永远在工地或出差的路上。',
      parents: '妈妈一个人扛起了家，脾气越来越急，对你的要求也越来越高。',
      money: '经济：紧巴，妈妈的工资要掰成三份花。',
      city: '城市：县城，离最近的大学城也要两个小时。',
      verdict: '你没得选的那部分，是从小就学会了不麻烦别人。',
    },
    fragments: [
      '你十岁那年给爸爸打电话，他说信号不好，只听到一句“好好听妈妈的话”。',
      '家长会永远是妈妈去，她坐在最后一排，认真记下老师说的每一句话。',
      '你学会了自己修水龙头、自己去医院、自己填表——因为等爸爸回来太慢了。',
    ],
    counter: '高考前一个月，爸爸突然回来了。他没说什么，只是每天早上五点起来给你做早饭。',
  },
  absentMother: {
    name: '母亲缺席', weight: 30,
    desc: '母亲长期不在身边，或在身边也情感缺席。',
    money: 2, health: 75, stress: 20,
    locale: 'county',
    card: {
      family: '妈妈在你很小的时候就去外地打工了，一年回来一次。',
      parents: '爸爸沉默寡言，家里的事他很少过问，只管把饭做熟。',
      money: '经济：紧巴，爸爸的收入只够维持基本开销。',
      city: '城市：县城，妈妈打工的城市在地图另一端。',
      verdict: '你没得选的那部分，是很早就知道思念没有形状。',
    },
    fragments: [
      '你上小学时，每次收到妈妈寄来的包裹，都会先把信读三遍再拆礼物。',
      '爸爸不会做饭，你小学六年吃的最多的就是他煮的面条和鸡蛋。',
      '你第一次遇到不知道怎么开口的身体问题，是同桌的妈妈帮你解了围——你回家没敢跟爸爸说。',
    ],
    counter: '你高三那年，妈妈辞掉了外地的工作回来陪考。她说：这次我不走了。',
  },
  absentBoth: {
    name: '双缺席', weight: 20,
    desc: '父母都不在身边，由祖辈或亲戚带大。',
    money: 0, health: 70, stress: 25,
    locale: 'town',
    card: {
      family: '父母都在外地，你跟着奶奶长大，逢年过节才见他们一面。',
      parents: '奶奶是你真正的监护人，她的话比父母的电话管用。',
      money: '经济：拮据，学费靠父母汇款和奶奶的退休金凑。',
      city: '城市：镇上，最近的高中有四十分钟车程。',
      verdict: '你没得选的那部分，是很早就明白：家是一个需要自己攒的地方。',
    },
    fragments: [
      '奶奶每天四点起床给你做早饭，她说：吃饱了才有力气读书。',
      '你第一次拿到奖学金，奶奶把奖状贴在墙上最显眼的位置。',
      '父母打电话来只问成绩，奶奶才会问你：今天累不累。',
    ],
    counter: '高考前，父母同时回来了。他们说：这次我们陪你考完。',
  },
  orphan: {
    name: '孤儿', weight: 8,
    desc: '无父母线，由其他监护人或机构抚养。',
    money: -3, health: 70, stress: 25,
    locale: 'city',
    card: {
      family: '你没有父母，由福利院和后来的养父母抚养长大。',
      parents: '监护人对你很好，但你始终记得：这份好是别人给的，不是天生的。',
      money: '经济：助学贷款是你 18 岁的第一笔债务，−3 万。',
      city: '城市：你长大的城市，也是你最想离开的城市。',
      verdict: '你没得选的那部分，是连“家”这个词都要先学会拼。',
    },
    fragments: [
      '你第一次意识到自己和别人不一样，是小学的家长会——你的座位空着。',
      '养母给你织了一件毛衣，你穿了整个冬天，舍不得洗。',
      '你 16 岁就开始打零工，因为你想在 18 岁那年，第一次自己交学费。',
    ],
    counter: '福利院的李阿姨在你高考前写了一封信：你不是没人要，你是被很多人一起养大的。',
  },
  npd: {
    name: 'NPD 家庭', weight: 7,
    desc: '父母以自我为中心、情感操控、否认打压。只出现在困难 / 噩梦模式池里。',
    money: 3, health: 72, stress: 35,
    locale: 'city',
    hardOnly: true,
    card: {
      family: '家里的规则是：父母永远是对的，你的感受不算数。',
      parents: '你考第一名，他们说“那是应该的”；你考砸了，他们说“你让我们丢人”。',
      money: '经济：不缺钱，但每一笔花销都要报账、都要听一句“我们为你付出了多少”。',
      city: '城市：大城市，表面光鲜，家里没人敢大声说话。',
      verdict: '你没得选的那部分，是很早就学会了先看脸色再开口。',
    },
    fragments: [
      '你拿了市里的奖，妈妈在亲戚面前说：这孩子从小就让我们操心。',
      '你第一次顶嘴，爸爸三天没跟你说话，妈妈说：你看你把你爸气成什么样。',
      '你学会了把真实的想法写进日记锁起来，因为说出来只会被改写。',
    ],
    counter: '有一年春节，妈妈突然说了一句：其实你小时候，我们也没做好。这句话你记了很久。',
  },
};

// Keyword -> tag mapping for 「照我的来」 (S4-A). Local, transparent:
// the player sees the tags 2s after writing.
const TAG_KEYWORDS = [
  { keys: ['县城', '小县城', '镇上', '农村', '村里'], tag: '小地方长大' },
  { keys: ['爸爸', '父亲', '我爸'], tag: '父亲在场' },
  { keys: ['妈妈', '母亲', '我妈'], tag: '母亲在场' },
  { keys: ['不管', '缺席', '不在', '出差', '打工'], tag: '父母缺席' },
  { keys: ['管得严', '什么都管', '高控制', '不许', '必须'], tag: '母亲高控制' },
  { keys: ['穷', '没钱', '紧巴', '拮据', '贷款'], tag: '经济紧张' },
  { keys: ['奶奶', '爷爷', '外婆', '外公'], tag: '祖辈带大' },
  { keys: ['打', '骂', '吵架', '冷战', '不说话'], tag: '家里常吵架' },
  { keys: ['下岗', '失业', '裁员', '破产'], tag: '家里遭过变故' },
  { keys: ['支持', '鼓励', '相信我', '兜底'], tag: '家里有人撑你' },
  { keys: ['孤儿', '没爸妈', '福利院'], tag: '无父母线' },
];

// Yearly actions (3 AP per year). stress = pressure delta, effects applied on use.
const ACTIONS = [
  { id: 'overtime', name: '加班 / 接私活', ap: 1, stress: +6, desc: '按阶段计酬：学生兼职 1 万，在职接单 3 万，专业 +2。硬撑（紧绷）多耗压力，不加钱。', fx: { money: 3, skill: 2 } },
  { id: 'study',    name: '系统学习', ap: 1, stress: +3, desc: '专业或表达 +5（× 专业系数 k）。', fx: { skill: 5 } },
  { id: 'social',   name: '社交局', ap: 1, stress: +4, desc: '人脉 +6。', fx: { network: 6 } },
  { id: 'exercise', name: '体育锻炼', ap: 1, stress: -8, desc: '跑步、打球、健身。出汗是最便宜的回血。', fx: { health: 6 } },
  { id: 'health',   name: '体检 / 就医', ap: 1, stress: -4, desc: '做一次全面健康管理：体检、复查、遵医嘱休养。健康 +8。', fx: { health: 8 }, cash: -0.2 },
  { id: 'family',   name: '陪家人 / 伴侣', ap: 1, stress: -10, desc: '关系线 +1。', fx: { family: 1 } },
  { id: 'opensrc',  name: '开源 / 社区 / 内容', ap: 1, stress: +2, desc: '影响力 +6。影响力 ≥50 且有开源/社区/内容项目时，可建立变现来源：每年 +2 万（按项目类型：赞助 / 稿酬 / 合作收入），≥80 后可升级到 +4 万；连续 3 个可经营年不经营会暂停；影响力回落时收益随档位变化。结算时单独列出。', fx: { influence: 6 } },
  { id: 'sidejob',  name: '兼职 / 副业', ap: 1, stress: +5, desc: '钱 +3 万。副业做满 3 年可转主线。', fx: { money: 3 } },
  { id: 'rest',     name: '躺平（刷手机）', ap: 1, stress: -6, desc: '无收益。就是喘口气，不产生下一年效果。', fx: {} },
];

// v1.4.2 (Allen 2026-11-21 16:06 补充 B)：考证系统。
// Allen 的模型：成功看三项——考试难度、你的天赋、付出的时间；
// 10000 小时后必过；天赋是时间乘数。实现口径（对 Allen 原话的
// 解读，如他纠正再改）：有效小时 = 投入小时 × 天赋乘数；每种证书
// 有难度（以所需有效小时计）；有效小时 ≥ 难度即通过。天赋乘数 =
// 专业系数 k（开局封存，0.80–1.30；study 行动已用同一乘数，见
// applyAction），不另建天赋 stat。1 AP 考证学习 = 500 投入小时。
// v1.5.1 (D4)：当前版本以专业学习效率系数 k，统一表示学习匹配程度
// 及既有教育资源差异，暂不设置独立天赋属性。k 示例（AI 订阅加成
// 5 × k × 1.2）：k=0.80 → 4.8，k=1.10 → 6.6，k=1.30 → 7.8。
// v1.4.3（§9 校准，报告真实值）：旧难度整体高估 2–8 倍，按报告
// §2.5 的区间上限取：四级 250（0.5 AP）、六级 500、教资 750、
// 软考 1000、法考 1500（客观 1000 + 主观 500）、执业医师 1500
// （技能 500 + 综合 1000）、注会 2000（§2 复核 2026-11-21 已核实：
// 六科、60 分合格、单科 5 年有效、无专业限制）。备考小时数是培训
// 机构口径，未核实官方统计，见设计文档。注会/法考 = 2000/1500 ≈
// 1.33：两者均取区间上限，报告 §9.2 的“真实 ~2”是下限口径
// （1500/800 ≈ 1.9）；顺序（注会最难）仍成立。10000 小时必过
// （Allen 模型）仍成立：最难的证只要 2000 有效小时。
// 法考两阶段 + 客观题两年有效（§1 已核实）；执业医师两阶段 +
// 技能 2 年有效（§6；备考小时数未找到，1500 为判断值）；教资在校
// 三年级以上可报（ntce 已核实，T3 起）；软考两科同次通过 / 45/75
// 分 / 证书有效期年限未核实（ruankao.org.cn 被防火墙拦截），不建模。
// 证书按游戏内专业挑：计算机→软考，法学→法考，会计/金融→注会，
// 师范→教资，英语/通用→四六级；临床医学→执业医师（T7 起，见习满 1 年）。
const CERT_HOURS_PER_AP = 500;
const CERTS = [
  { id: 'cet4', name: '大学英语四级', difficulty: 250, bonus: { express: 5 }, bonusText: '表达 +5', desc: '成绩不设官方及格线（425 分只是报六级的门槛）。' },
  { id: 'cet6', name: '大学英语六级', difficulty: 500, bonus: { express: 5 }, bonusText: '表达 +5', requires: { cert: 'cet4' }, desc: '报六级须四级 ≥425（报名门槛，不是及格线）。' },
  { id: 'teacher', name: '教师资格证', difficulty: 750, bonus: { skill: 5 }, bonusText: '专业 +5', requires: { minTurn: 3 }, desc: '面试=结构化+试讲+答辩；笔试单科 2 年有效，面试合格证明 3 年；在校三年级以上可报。' },
  { id: 'soft', name: '软考中级（软件设计师）', difficulty: 1000, bonus: { skill: 10 }, bonusText: '专业 +10', desc: '中级 15 个专业之一，每年两次，无学历资历条件，证书全国有效。' },
  { id: 'law', name: '法律职业资格证（法考）', bonus: { skill: 10, influence: 5 }, bonusText: '专业 +10，影响力 +5', requiresMajor: '法学',
    stages: [
      { id: 'law-obj', name: '客观题', difficulty: 1000, validityTurns: 1 },
      { id: 'law-subj', name: '主观题', difficulty: 500, requires: 'law-obj' },
    ],
    desc: '客观题 2 卷 300 分、180 合格；主观题 180 分、108 合格；客观题成绩本年度及下一考试年度有效。' },
  { id: 'doctor', name: '医师资格证（执业医师）', bonus: { skill: 10 }, bonusText: '专业 +10（临床执业资格：可持证上岗行医）', requiresMajor: '临床医学', requires: { minTurn: 7 },
    stages: [
      { id: 'doctor-skill', name: '实践技能', difficulty: 500, validityTurns: 1 },
      { id: 'doctor-exam', name: '医学综合', difficulty: 1000, requires: 'doctor-skill' },
    ],
    desc: '实践技能 60/100，医学综合 360/600；技能合格 2 年有效；一年两试试点。' },
  { id: 'cpa', name: '注册会计师（全科）', difficulty: 2000, bonus: { skill: 10, money: 5 }, bonusText: '专业 +10，钱 +5 万', desc: '六科：会计/审计/财管/战略/经济法/税法；一年可报 1–6 科；每科 60 分合格；单科成绩 5 年内有效；无专业限制。' },
];

// Generic yearly events (fast-forward years). Each has a small choice.
// Gates (ChatGPT audit 2026-11-16, v0.2): an event must pass THREE checks,
// not just age — minTurn/maxTurn, plus `requires` (student / employment /
// housing / hasVenture / family). Omens are present-tense facts, not
// predictions: only a sealed commitment's omen gets the 65% rule.
const YEAR_EVENTS = [
  { id: 'ev-aid', minTurn: 2, maxTurn: 4, requires: { student: true }, title: '奖助学金申请窗口快关闭了', body: '学校发布了一批奖助学金和勤工助学名额，你可能符合条件，但申请要准备证明材料，还可能得跟家里谈经济情况。', options: [
    { text: '申请，材料自己想办法凑', fx: { money: 1, express: 2, stress: 4 }, omen: '你交表的那天，辅导员说你的材料还差一张证明。' },
    { text: '算了，不折腾', fx: {}, omen: '申请截止那天，你在食堂听见有人在聊自己拿到了。' },
  ]},
  { id: 'ev-race', minTurn: 5, requires: { employment: 'employed' }, title: '部门征集内部创新项目', body: '公司准备办一次内部创新挑战赛，获选项目有展示机会和一定奖励。主管鼓励新人参加，但要占用两个周末，也不保证成果被采用。', options: [
    { text: '报名参与', fx: { skill: 3, stress: 6 }, omen: '你把名字写在了报名表最后一行。' },
    { text: '暂时不参加', fx: { stress: -4 }, omen: '你退出的那天，工位对面的同事替你去了。' },
  ]},
  { id: 'ev-mentor', minTurn: 3, variants: {
    student: { title: '一位研究生学长邀请你参加实验室的小项目', body: '他说如果顺利完成，可以在成果展示时注明你的贡献。但这个项目目前没有经费，也可能占用期末复习时间。', options: [
      { text: '跟他干', fx: { network: 4, skill: 2, stress: 4 }, omen: '他第一次在组会上提你名字时，你正在改数据。' },
      { text: '先把手头的事做完', fx: { skill: 1 }, omen: '他后来找了别人。那个项目在学院的成果展上拿了个小奖。' },
    ]},
    work: { title: '一位资深同事邀请你参加一个不在计划里的项目', body: '他口头承诺会认可你的贡献，但团队还没有明确项目分工和成果署名方式。', options: [
      { text: '跟他干', fx: { network: 4, skill: 2, stress: 4 }, omen: '他第一次在会上提你名字时，你正在改 bug。' },
      { text: '先把手头的事做完', fx: { skill: 1 }, omen: '他后来找了别人。那个项目上了公司的内网首页。' },
    ]},
  }},
  { id: 'ev-intern', minTurn: 3, maxTurn: 6, requires: { student: true }, title: '实习负责人临时加了一项任务', body: '实习负责人希望你在原定工作之外完成一个项目，却没有明确报酬、时间或成果归属。', options: [
    { text: '接下来，干完再说', fx: { skill: 3, stress: 6 }, omen: '你接下任务的那天，负责人拍了拍你的肩膀。' },
    { text: '先谈清楚再接', fx: { express: 2, stress: 2 }, omen: '你问了一句“这个算谁的”，会议室安静了两秒。' },
    { text: '拒绝，守住边界', fx: { network: -1, stress: -2 }, omen: '你说完“手头的事还没做完”，负责人点了点头，没再说什么。' },
  ]},
  { id: 'ev-rent', minTurn: 5, requires: { housing: 'rent' }, title: '房东提出续租涨价', body: '租约还有一个月到期。房东提出新合同每月涨租 800 元。你可以续租、寻找更远的房子，或者与合租室友商量重新分摊费用。', options: [
    { text: '续租，省得折腾', fx: { money: -1, stress: 2 }, omen: '签完新合同的那个晚上，你算了一下存款。' },
    { text: '搬去远一点的地方', fx: { money: -0.5, stress: 5 }, omen: '新家的通勤多 40 分钟，你开始在地铁上看书。' },
    { text: '跟室友商量重新分摊', fx: { stress: 2, network: 1 }, omen: '你们在客厅开了个小会，算了一晚上账。' },
  ]},
  { id: 'ev-friend', minTurn: 7, title: '大学同学发来了婚礼邀请', body: '大学时关系不错的同学下个月结婚，邀请你去参加婚礼。预计礼金 1000 元，如果赴宴，还需要交通费和一天假期。', options: [
    { text: '去，好好聚一次', fx: { money: -0.1, stress: -4, network: 2 }, omen: '婚礼上你们聊起了毕业那年的打算。' },
    { text: '发个红包，人就不去了', fx: { money: -0.1 }, omen: '你看着朋友圈的照片，忽然有点想他们。' },
    { text: '私下解释最近的难处，约改天见', fx: { stress: 2 }, omen: '对方回了一句“没事，等你有空”。' },
  ]},
  { id: 'ev-health', title: '体检报告上出现了需要关注的指标', body: '体检有一项指标超出参考范围。医生建议结合个人情况复查，以确认它是暂时波动还是需要进一步处理。', options: [
    { text: '按建议复查', fx: { health: 1, stress: 2, money: -0.2 }, omen: '复查的报告要等三天才能取。' },
    { text: '先问清复查时限和注意事项', fx: { stress: 1 }, omen: '医生在你的报告上圈了一个日期。' },
    { text: '暂时不安排', fx: { health: -1 }, omen: '那张报告你夹进了抽屉，没再打开过。' },
  ]},
  { id: 'ev-boundary', minTurn: 5, maxTurn: 14, requires: { employment: 'employed' }, title: '工作群深夜响了', body: '晚上 11 点，领导在群里要求明早提交一份临时报告。你已经连续几天没有休息好。', options: [
    { text: '爬起来做完', fx: { stress: 8, network: 1 }, omen: '你交报告的时候，天刚亮。' },
    { text: '回一句“明天一早交”', fx: { express: 2, stress: 2 }, omen: '领导回了个“好”，群里没人再说话。' },
    { text: '不回，明早再说', fx: { stress: -2 }, omen: '你把手机调成静音，睡了一个整觉。' },
  ]},
  { id: 'ev-cofounder', minTurn: 4, maxTurn: 15, requires: { hasVenture: true }, title: '朋友说，赚了钱再谈分成', body: '一位熟人想跟你一起经营项目，但希望先开始工作，等盈利后再商量分工和收益分配。', options: [
    { text: '先谈好分成再干', fx: { network: 2, stress: 2 }, omen: '你们在白板上写下了第一版分成比例。' },
    { text: '先干活，赚钱了再说', fx: { money: -1, stress: 4 }, omen: '你开始干活的那天，对方说“你放心”。' },
    { text: '拒绝，守住自己的节奏', fx: { stress: -2 }, omen: '对方笑了笑，说“以后有机会再合作”。' },
  ]},
  { id: 'ev-move', minTurn: 5, maxTurn: 14, title: '一个机会要求你搬到另一座城市', body: '你收到一个外地的工作、进修或合作机会，可能改善职业发展，却意味着重新安排住房、现有关系和生活成本。', options: [
    { text: '去，换个城市重新开始', fx: { money: -2, network: 3, stress: 6 }, omen: '你拖着行李箱站在新城市的地铁站口。' },
    { text: '不去，守住现在的生活', fx: {}, omen: '你把那封邀约邮件存进了收藏夹。' },
    { text: '先去看看，再决定', fx: { express: 1, stress: 2 }, omen: '你订了一张周末的车票。' },
  ]},
  { id: 'ev-care', minTurn: 8, maxTurn: 17, requires: { family: true }, title: '有人开始需要你的照顾', body: '一位与你关系重要的人近期需要持续帮助，而你手头也有无法轻易放下的工作与生活安排。', options: [
    { text: '接过来自己照顾', fx: { stress: 8, family: 1 }, omen: '你把自己的日程表重新排了一遍。' },
    { text: '请人帮忙，分摊费用', fx: { money: -2, family: 1 }, omen: '护工来的第一天，你在门口站了很久。' },
    { text: '暂时顾不上，先稳住自己', fx: { family: -1, stress: 2 }, omen: '电话那头沉默了几秒，说“你先忙”。' },
  ]},
  { id: 'ev-idea', input: true, title: '你有个赚钱的点子', body: '写下来，系统会按你的想法生成一条专属的线：启动成本、里程碑、风险与回报。做起来要时间、要钱、要人——但这条线是你自己的。', placeholder: '比如：我想创业做一个 AI 求职助手，帮人改简历、模拟面试。' },
  // v1.4.2 (Allen 2026-11-21 16:10)：体制内选择事件（requires.public）。
  // 站队已在 T6（对所有在职玩家），这里不重复建；补收礼 / 帮人办事 /
  // 借调三个，都有代价、有后果，不是纯 flavor。minTurn 6：体制内
  // 从 T6 才存在。
  { id: 'ev-gift', minTurn: 6, requires: { public: true }, title: '有人给你送了东西', body: '一位来办事的群众临走时留下一个袋子，说是“一点土特产”。袋子有点沉。', options: [
    { text: '收下', fx: { money: 2, influence: -3, stress: 5 }, omen: '袋子里的东西，你晚上才敢打开看。' },
    { text: '退回去', fx: { influence: 3, stress: -2 }, omen: '对方愣了一下，说“那下次再来”。' },
  ]},
  { id: 'ev-favor', minTurn: 6, requires: { public: true }, title: '亲戚找你帮忙办事', body: '一位远房亲戚找上门，想让你帮他孩子进你们单位下属的一个岗位。你手里没有这个权力，但“帮着问问”似乎也不难。', options: [
    { text: '帮着问问', fx: { network: 4, stress: 6, money: -1 }, omen: '你打了几个电话，事情没成，人情欠下了。' },
    { text: '推掉', fx: { network: -3, family: -1, stress: -2 }, omen: '亲戚走的时候，脸色不太好看。' },
  ]},
  { id: 'ev-secondment', minTurn: 6, requires: { public: true }, title: '上级部门要借调你', body: '上级部门缺人手，想借调你去帮三个月。借调能露脸，但本职工作会落下，考核也可能受影响。', options: [
    { text: '去', fx: { influence: 5, skill: 2, stress: 8 }, omen: '借调的第一个月，你天天加班到九点。' },
    { text: '不去', fx: { stress: -2 }, omen: '名额给了隔壁科的小王。' },
  ]},
  // v1.5.1 (F1)：新增 16 条年度事件（池子 15 → 31 条）。全部带普通
  // omen（当前事实/观察线索，不预测未来，不参与 65% 封存校准）。
  // 375px 限长（B11）：body ≤60 字、选项 ≤15 字、omen ≤25 字。
  { id: 'ev-club', minTurn: 2, maxTurn: 4, requires: { student: true }, title: '社团招新，学长学姐在摆摊', body: '开学社团招新，辩论队、话剧社和志愿者协会都在摆摊。加入要每周花一个晚上，但能认识不同专业的人。', options: [
    { text: '加入辩论队', fx: { network: 3, express: 1, stress: 2 }, omen: '你第一次上台辩论，话筒有点抖。' },
    { text: '加入志愿者协会', fx: { network: 2, express: 1, stress: 1 }, omen: '你第一次去社区服务，回来时天已经黑了。' },
    { text: '都不加，先看看', fx: { stress: -1 }, omen: '招新的摊子撤了，你路过那片空地。' },
  ]},
  { id: 'ev-parttime', minTurn: 2, maxTurn: 4, requires: { student: true }, title: '有人介绍一份家教', body: '一位学长问你要不要接一份家教，每周两次，时薪比校内兼职高。但要固定占用两个晚上，期末那阵可能撞上复习。', options: [
    { text: '接下来，做完这一阶段家教', fx: { money: 1, stress: 3, skill: 1 }, omen: '你第一次去学生家里，备课备到了半夜。' },
    { text: '先问清时间和要求', fx: { express: 1, stress: 1 }, omen: '你问了一句“每周固定吗”，对方说“看你时间”。' },
    { text: '不接，专心上课', fx: { stress: -1 }, omen: '那个家教名额给了别人，你在图书馆多坐了一晚。' },
  ]},
  { id: 'ev-dorm', minTurn: 2, maxTurn: 4, requires: { housing: 'dorm', student: true }, title: '室友的作息跟你撞上了', body: '宿舍里有人习惯半夜打游戏、开着语音，你第二天有早课。已经忍了几天了。', options: [
    { text: '好好谈一次，定个熄灯时间', fx: { express: 2, network: 1, stress: 1 }, omen: '你们在熄灯前把话说开了，宿舍安静了下来。' },
    { text: '买副耳塞，忍着', fx: { stress: 3, health: -1 }, omen: '你戴上耳塞的那晚，还是听见了键盘声。' },
  ]},
  { id: 'ev-exam', minTurn: 2, maxTurn: 4, requires: { student: true }, title: '考试周，图书馆没座位了', body: '临近期末，图书馆一早就满了。你手里还有两门课没复习完，时间不太够。', options: [
    { text: '通宵冲两天', fx: { skill: 2, stress: 5, health: -1 }, omen: '你通宵的那晚，宿舍楼道里的灯一直亮着。' },
    { text: '按计划复习，不熬夜', fx: { skill: 1, stress: 1 }, omen: '你按计划合上书，剩下的留到明早。' },
    { text: '先睡好，起来再学', fx: { health: 1, stress: -2 }, omen: '你睡了个整觉，早上六点自然醒了。' },
  ]},
  { id: 'ev-review', minTurn: 7, maxTurn: 8, requires: { employment: 'employed' }, title: '年度述职，主管让你写自评', body: '到了写年度自评的时候。主管暗示今年组里有一个晋升名额，但自评写得好不好、写多少，都是你自己定。', options: [
    { text: '认真写，把成绩列清楚', fx: { influence: 2, stress: 3 }, omen: '你交自评的那天，主管多看了你一眼。' },
    { text: '随便写两句交差', fx: { stress: -1, influence: -1 }, omen: '你把自评发出去，只写了三行。' },
  ]},
  { id: 'ev-side', minTurn: 7, maxTurn: 8, requires: { employment: 'freelance' }, title: '一个客户拖了两个月没结款', body: '你给一个客户做了两个月的活，尾款一直没结。对方说“流程在走”，但你这个月的生活费已经有点紧了。', options: [
    { text: '正式催一次，写清账期', fx: { express: 2, money: 1, stress: 2 }, omen: '你发出催款消息的第二天，尾款到账了。' },
    { text: '再等等，不想撕破脸', fx: { stress: 1 }, omen: '你又等了一周，账上还是没有那笔钱。' },
    { text: '降一点价，换立刻结款', fx: { money: 0.5, stress: -2 }, omen: '钱到账了，比全额少一半，但不用再等了。' },
  ]},
  { id: 'ev-thesis', minTurn: 7, maxTurn: 8, requires: { employment: 'grad' }, title: '开题报告要交了', body: '导师让你这周交开题报告初稿。你手里的数据还差一点，写出来的东西自己也不太满意。', options: [
    { text: '熬夜赶一版出来', fx: { skill: 2, stress: 5, health: -1 }, omen: '你交初稿的那天早上，导师的办公室门还关着。' },
    { text: '先交框架，边写边改', fx: { skill: 1, stress: 2 }, omen: '导师在你的框架上圈了三个问题。' },
    { text: '申请晚一周交', fx: { stress: -2 }, omen: '导师回了句“好，下周三之前”。' },
  ]},
  { id: 'ev-rentroom', minTurn: 10, maxTurn: 14, requires: { housing: 'rent', employment: 'employed' }, title: '合租室友突然要搬走', body: '合租的室友找到对象要搬走，下个月房租得你一个人扛，或者重新找人合租。', options: [
    { text: '一个人扛下整租', fx: { money: -1, stress: 1 }, omen: '你付完整租的那个月，存款少了一大截。' },
    { text: '赶紧找新室友', fx: { money: -0.5, network: 1, stress: 3 }, omen: '你发了招租帖子，手机响了一整天。' },
  ]},
  { id: 'ev-skill', minTurn: 10, maxTurn: 14, requires: { employment: 'employed' }, title: '组里开始用一个新工具', body: '公司引入了一个新工具，年轻同事上手很快。你要不要花自己的时间学，还是等公司安排培训。', options: [
    { text: '下班自己学', fx: { skill: 3, stress: 3 }, omen: '你下班后打开教程，看到半夜一点。' },
    { text: '等公司培训', fx: { skill: 1, stress: 1 }, omen: '培训排到了下个月，你先把手册翻了一遍。' },
    { text: '先不学，看看再说', fx: { stress: -2 }, omen: '你看着同事们用新工具，没说话。' },
  ]},
  { id: 'ev-parent', minTurn: 10, maxTurn: 14, requires: { family: true }, title: '家里第一次认真问你的人生规划', body: '家里打来电话，第一次很认真地问你：打算什么时候结婚、要不要回老家、买房的事怎么想。你一时不知道怎么答。', options: [
    { text: '认真聊一次，把想法说清楚', fx: { family: 1, express: 1, stress: 2 }, omen: '你们把想法都说清楚了，挂掉时你松了口气。' },
    { text: '含糊过去，说“以后再说”', fx: { stress: -1, family: -1 }, omen: '你挂了电话，家里那头也没再追问。' },
  ]},
  { id: 'ev-mortgage', minTurn: 13, maxTurn: 17, requires: { housing: 'mortgage' }, title: '这个月多了一笔住房开销', body: '这个月除了月供，还有一笔额外的住房开销要付：可能是维修，也可能是物业费。手头不算宽裕，你得想办法把这个月对付过去。', options: [
    { text: '用存款承担这次额外支出', fx: { money: -1, stress: 3 }, omen: '你付了那笔钱，存款少了一大截。' },
    { text: '压缩开支，减少实际现金缺口', fx: { money: -0.5, stress: 2 }, omen: '你把这个月的外卖和打车全砍了，账算平了。' },
    { text: '接外快覆盖这次额外支出', fx: { money: 0, stress: 4 }, omen: '你接了个周末的活，干完天已经黑了。' },
  ]},
  { id: 'ev-burnout', minTurn: 13, maxTurn: 15, title: '你发现自己有点撑不住了', body: '最近生活和工作中的事情堆在一起，你开始觉得疲惫。', options: [
    { text: '请几天假，彻底歇一下', fx: { health: 1, stress: -2, money: -0.2 }, omen: '你请假的那几天，手机一整天没响。' },
    { text: '硬扛，咬咬牙就过去了', fx: { stress: 4, health: -1 }, omen: '你硬扛的那个月，体检单上的数字又变了。' },
    { text: '换个节奏，少接一点', fx: { stress: -2, influence: -1 }, omen: '你推掉了一个加班的活，同事多看了你一眼。' },
  ]},
  { id: 'ev-venture2', minTurn: 10, maxTurn: 17, requires: { hasVenture: true }, title: '你的项目到了要不要追加投入的节点', body: '手里的项目跑了一阵，到了一个节点：追加一笔钱和时间，可能做得更大；也可能就停在这里。', options: [
    { text: '追加投入，赌一把', fx: { money: -1, influence: 2, stress: 3 }, omen: '你追加投入的那天，把账本重新算了一遍。' },
    { text: '维持现状，稳着来', fx: { stress: -1 }, omen: '你决定先不追加，看看这个月的流水。' },
    { text: '缩小项目范围，减少后续投入', fx: { money: 0, stress: -2, influence: -1 }, omen: '你砍掉了一部分计划，项目变小了，但你轻松了一点。' },
  ]},
  { id: 'ev-inspection', minTurn: 8, maxTurn: 17, requires: { public: true }, title: '上级要来检查了', body: '上面通知要来检查，你负责的那一块要准备材料。同事们都在加班整理，你手里的活也不少。', options: [
    { text: '认真准备，一项一项对', fx: { influence: 2, stress: 4 }, omen: '检查那天，材料整整齐齐摆在桌上。' },
    { text: '按平时来，不额外加班', fx: { influence: -1, stress: 1 }, omen: '检查组路过你的工位，只看了一眼。' },
    { text: '找同事搭把手，分着干', fx: { network: 1, stress: 2 }, omen: '你们分了工，晚上九点才各自回家。' },
  ]},
  { id: 'ev-legacy', minTurn: 17, maxTurn: 17, title: '快 35 岁了，你翻到一张老照片', body: '收拾东西时，你翻到一张很多年前的照片：那时候的你刚上大学，什么都还没发生。35 岁就在眼前了。', options: [
    { text: '联系一位仍有往来的旧友', fx: { network: 2, stress: -2 }, omen: '你给一位旧友发了消息，对方很快回了过来。' },
    { text: '把想说的话写下来', fx: { express: 2, stress: -1 }, omen: '你写了半页纸，写到一半停住了。' },
    { text: '收起来，继续往前走', fx: { express: 1, stress: -2 }, omen: '你把照片放回抽屉，合上了盖子。' },
  ]},
  { id: 'ev-rest', minTurn: 15, maxTurn: 17, title: '你决定给自己放一个真正的周末', body: '连着忙了很久，这个周末你决定什么都不安排。手机静音，时间全归自己。', options: [
    { text: '睡个整觉，补回来', fx: { health: 1, stress: -2 }, omen: '你一觉睡到中午，醒来时房间里很安静。' },
    { text: '去公园走走，晒晒太阳', fx: { stress: -2, express: 1 }, omen: '你在公园的长椅上坐了一下午，什么都没想。' },
    { text: '约个朋友吃顿饭', fx: { network: 1, stress: -2 }, omen: '你们聊到很晚，结账时谁也没抢单。' },
  ]},
];

// v1.5.1 (F2)：H9 六种结果。触发 14% 走主 G.rng；正负判定与细分
// 选择走隔离确定性随机源（seed + turn + 'h9-sign' / 'h9-result'，
// 见 game.js h9OutcomeFor），不消耗主 G.rng。数值边界：影响力正向
// ≤ +4；现金单次绝对变化 ≤ 1 万；压力单次绝对变化 ≤ 5；不新增健康、
// Debt 直接影响；不改写重大承诺、H2。类别：职业机会 / 个人生活 /
// 社会关系各 2 种，正负各 3 种。正负各占 50%，同极性内等概率。
const H9_OUTCOMES = {
  good: [
    { text: '一位贵人在行业群里转发了你的文章。', fx: { influence: 4 }, kind: '职业机会' },
    { text: '你把一批旧物挂上二手平台，很快卖了个好价钱。', fx: { money: 0.5, stress: -1 }, kind: '个人生活' },
    { text: '一位前辈主动联系你，说想交流一下你的近况和想法。', fx: { network: 2, influence: 1 }, kind: '社会关系' },
  ],
  bad: [
    { text: '年终评估结果出来，你的档位比预期低了一级。', fx: { money: -1, stress: 5 }, kind: '职业机会' },
    { text: '手机屏幕摔碎了，修了一笔。', fx: { money: -0.5, stress: 3 }, kind: '个人生活' },
    { text: '和一位朋友闹了点别扭，好几天没说话。', fx: { network: -1, stress: 3 }, kind: '社会关系' },
  ],
};

// v1.5.1 (F3 / B3)：保岗次级变体。只改叙事，不承诺具体机制，不写
// 「降薪」。揭晓时由隔离确定性随机源（seed + turn + 'h9-keep'，
// 见 game.js keptJobVariantFor）选 1 种，不消耗主 G.rng，不碰 65%
// 校准，不需要新 CG。仅用于未争取转岗的保岗情形；争取转岗成功
// 的已有专属文案（转到了新项目组）。
const KEPT_JOB_VARIANTS = [
  '你留在了原来的岗位上，工作内容没变。',
  '之前听说岗位要动，最后没动成，你还是坐在原来的位置上。',
  '你留在了原组，只是换了汇报对象。',
  '你跟的项目整体转手了，你跟着项目一起过去，活儿还是那些活儿。',
];

// 赚钱点子的专属线：自由输入 → 关键词分类 → 一条可经营的项目线。
// v0.2 (ChatGPT audit 2026-11-16): each archetype has its own relevant
// attribute, running income and completion reward — open source does NOT pay
// cash; a running line is not a flat +2 for everyone. `validation` is the
// free first step for players who can't afford the startup cost yet.
const VENTURE_ARCHETYPES = [
  { id: 'ai-tool', name: 'AI 工具创业', cost: 2, attr: 'skill', risk: '技术迭代快，获客成本高。', requiredCapabilities: ['编程', '产品设计', '用户访谈'],
    validation: '访谈 10 个潜在用户，确认他们真的会为这个付费。',
    running: { money: 3 }, complete: { money: 5, influence: 5 },
    keys: ['ai', '人工智能', '智能', '求职', '简历', '面试', '助手', '工具', 'app', '小程序', '软件', '程序'],
    milestones: [
      { name: '做出可测试原型', reward: { skill: 3 } },
      { name: '找到真实用户并获得付费反馈', reward: { influence: 6 } },
      { name: '建立可维护的产品与收入渠道', reward: { money: 6 } },
    ] },
  { id: 'content', name: '内容 / 自媒体', cost: 0.5, attr: 'express', risk: '平台规则一变，流量就没了。', requiredCapabilities: ['内容创作', '平台运营', '持续更新'],
    validation: '连更两周，看有没有人真的留下来。',
    running: { money: 2 }, complete: { money: 4, influence: 6 },
    keys: ['视频', '直播', '公众号', '小红书', '抖音', '博主', '写作', '拍视频', '内容', '账号', '粉丝'],
    milestones: [
      { name: '持续发布并观察受众', reward: { influence: 4 } },
      { name: '获得第一笔有效商业收入', reward: { influence: 8 } },
      { name: '形成稳定内容与收入模式', reward: { money: 4 } },
    ] },
  { id: 'opensrc', name: '开源项目', cost: 0, attr: 'skill', risk: '维护成本高，没有直接收入。', requiredCapabilities: ['编程', '社区运营', '文档写作'],
    validation: '把最小可用的版本发出来，看有没有人真的用。',
    running: { influence: 3 }, complete: { influence: 8, network: 3 },
    keys: ['开源', 'github', '代码', '库', '框架', '插件', '工具库'],
    milestones: [
      { name: '发布可复用作品和许可证', reward: { influence: 4 } },
      { name: '建立真实使用者或贡献者群体', reward: { influence: 6, network: 3 } },
      { name: '获得赞助、服务收入或其他可持续支持', reward: { network: 5, influence: 5 } },
    ] },
  { id: 'ecommerce', name: '电商 / 带货', cost: 3, attr: 'network', risk: '压货风险，平台扣点。', requiredCapabilities: ['选品', '供应链', '客服'],
    validation: '小批量拿 20 件货，测测真实转化和退货率。',
    running: { money: 4 }, complete: { money: 6, influence: 4 },
    keys: ['电商', '带货', '淘宝', '拼多多', '卖货', '开店', '选品', '进货'],
    milestones: [
      { name: '小批量选品测试', reward: { money: 2 } },
      { name: '完成真实订单及售后', reward: { money: 5 } },
      { name: '单位经济模型合理，建立稳定复购', reward: { money: 8, influence: 4 } },
    ] },
  { id: 'service', name: '技能服务 / 接单', cost: 0, attr: 'express', risk: '时间换钱，天花板低。', requiredCapabilities: ['专业技能', '客户沟通', '作品集'],
    validation: '做一份作品集，拿到第一位愿意试单的客户。',
    running: { money: 3 }, complete: { money: 5, network: 3 },
    keys: ['接单', '家教', '设计', '翻译', '咨询', '摄影', '写稿', '兼职'],
    milestones: [
      { name: '完成作品集与服务说明', reward: { money: 2 } },
      { name: '获得第一位付费客户', reward: { money: 3, network: 3 } },
      { name: '实现重复接单或转介绍', reward: { money: 5 } },
    ] },
  { id: 'knowledge', name: '知识产品', cost: 1, attr: 'express', risk: '做出来容易，卖出去难，售后也占时间。', requiredCapabilities: ['内容创作', '教学', '社群运营'],
    validation: '做一节免费样课，看有没有人愿意为完整版付费。',
    running: { money: 2 }, complete: { money: 5, influence: 5 },
    keys: ['课程', '电子书', '资料', '培训', '教学', '训练营'],
    milestones: [
      { name: '制作样品并验证需求', reward: { express: 3 } },
      { name: '拿到第一笔真实付费', reward: { money: 3 } },
      { name: '稳定交付并处理后续更新与服务', reward: { money: 5, influence: 3 } },
    ] },
  { id: 'local', name: '本地实体经营', cost: 5, attr: 'network', risk: '租金、设备、许可，样样都要先付钱。', requiredCapabilities: ['选址', '资金管理', '本地获客'],
    validation: '在目标地段摆一周摊，测客流和真实客单价。',
    running: { money: 5 }, complete: { money: 8 },
    keys: ['奶茶', '餐饮', '咖啡', '花店', '工作室', '维修', '理发', '小店'],
    milestones: [
      { name: '验证地点、客群与成本', reward: { network: 3 } },
      { name: '合规开业并完成首批交易', reward: { money: 3 } },
      { name: '现金流能覆盖持续经营成本', reward: { money: 8 } },
    ] },
  { id: 'generic', name: '创业项目', cost: 2, attr: 'skill', risk: '方向不明，先跑起来再说。', requiredCapabilities: ['执行力', '用户访谈'],
    validation: '找 5 个可能付钱的人聊聊，他们到底为什么需要这个。',
    running: { money: 2 }, complete: { money: 5, influence: 5 },
    keys: [],
    milestones: [
      { name: '做出最小版本', reward: { skill: 3 } },
      { name: '找到第一批用户', reward: { influence: 4 } },
      { name: '收支打平', reward: { money: 5 } },
    ] },
];

// Theme tags (second classification layer, v0.2): revenue model (archetype)
// + theme, so "AI 求职助手" is software × AI × 求职, not just "AI 工具".
const THEME_KEYWORDS = [
  { keys: ['ai', '人工智能', '智能'], tag: 'AI' },
  { keys: ['求职', '简历', '面试'], tag: '求职' },
  { keys: ['教育', '学习', '考试', '考研'], tag: '教育' },
  { keys: ['法律', '合同', '仲裁'], tag: '法律' },
  { keys: ['金融', '理财', '股票'], tag: '金融' },
  { keys: ['宠物', '狗', '猫'], tag: '宠物' },
  { keys: ['游戏'], tag: '游戏' },
  { keys: ['硬件', '单片机', '机器人'], tag: '硬件' },
  { keys: ['摄影', '拍照'], tag: '摄影' },
  { keys: ['留学', '出国'], tag: '留学' },
  { keys: ['美食', '做饭', '烘焙'], tag: '美食' },
  { keys: ['健康', '健身', '运动'], tag: '健康' },
  { keys: ['音乐', '唱歌'], tag: '音乐' },
];

// Gaokao regions (v0.4). Start with Shandong — the game is named Qilu.
// Policy verified 2026-11-16 from the 2026 Shandong admission rules
// (省招考院 2026-06-25: 特招线 525, 一段线 442, 二段线 150) and the 2026
// 夏季高考工作实施办法: 3+3, 750 total, 常规批 96 parallel
// "专业+学校" choices, 特殊类型批 cancelled from 2026. These lines are
// REAL 2026 numbers. Per-major lines below are GAME reference lines
// (offsets above 一段线), not real admission data. Add a province by
// adding one entry here.
const GAOKAO_REGIONS = {
  shandong: {
    id: 'shandong', name: '山东', year: 2026,
    model: '3+3', total: 750,
    line1: 442, specialLine: 525, line2: 150,
    specialCancelled: true, // v1.4.3（§9.15）：特殊类型批 2026 年起取消，线值保留只作历史参考，不再当作在招批次展示
    batchName: '常规批', batchChoices: 96, batchUnit: '“专业+学校”平行志愿',
    note: '普通类分提前批+常规批；2026年起取消特殊类型批；常规批3次填报，每次最多96个“专业+学校”平行志愿；一段线按本科计划1:1.2划定。',
  },
  // Northeast (v0.5). All three run 3+1+2, so the game uses the 物理类
  // lines (历史类 lines are in each note; subject-track choice is not
  // modelled yet). Batch counts verified 2026-11-16 from the 2026
  // provincial admission rules.
  liaoning: {
    id: 'liaoning', name: '辽宁', year: 2026,
    model: '3+1+2', total: 750, track: '物理类',
    line1: 344, specialLine: 508, line2: 150,
    batchName: '本科批', batchChoices: 112, batchUnit: '“专业+学校”平行志愿',
    note: '普通类分本科提前批、本科批、高职（专科）提前批、高职（专科）批；按物理类线（历史类本科 442、特殊类型 527）；本科批 112 个“专业+学校”平行志愿。',
  },
  jilin: {
    id: 'jilin', name: '吉林', year: 2026,
    model: '3+1+2', total: 750, track: '物理类',
    line1: 321, specialLine: 473, line2: 160,
    batchName: '本科批', batchChoices: 50, batchUnit: '院校专业组平行志愿',
    note: '普通类分提前批、本科批、专科批；按物理类线（历史类本科 343、特殊类型 478）；本科批 50 个院校专业组平行志愿。',
  },
  heilongjiang: {
    id: 'heilongjiang', name: '黑龙江', year: 2026,
    model: '3+1+2', total: 750, track: '物理类',
    line1: 340, specialLine: 464, line2: 150,
    batchName: '本科批', batchChoices: 45, batchUnit: '院校专业组平行志愿',
    note: '普通类分本科提前批、本科批、高职（专科）提前批、高职（专科）批；按物理类线（历史类本科 385、特殊类型 466）；本科批 45 个院校专业组平行志愿。',
  },
};
const GAOKAO_DEFAULT_REGION = 'shandong';
// Major reference lines: offset above 一段线. Game simplification, NOT
// real admission data. 艺术设计 v1.4.3（§9.16）修正为 −111：艺术类
// 本科文化线是 331（一段线 442 的 75%），不是一段线本身；旧值 0
// 把艺术设计当成一段线，约高 111 分。艺术设计仍是调剂 floor
// （331 < 442，一段线上的玩家总有可达专业）。
const MAJOR_LINE_OFFSETS = {
  '临床医学': 160, '计算机': 140, '金融': 120, '法学': 110, '会计': 90,
  '新闻传播': 70, '师范': 70, '土木': 50, '英语': 50, '艺术设计': -111,
};
const MAJOR_LINE_DEFAULT_OFFSET = 60;
// v0.5.1 (Allen 2026-11-17): the ad boost is gone. Two experts agreed it
// fought the sealed die, and Allen decided to convert it into 志愿诊断 —
// information only, never a score change. No ad constants remain; the
// score rolled at region pick is final (see game.js t1DiagnosisHtml).

// T1 major quick picks (tap to fill the input; the player may also type
// any major). The only major word the game showed before v0.3.1 was 会计,
// and only as a childhood omen line ("你妈说隔壁家孩子学了会计") —
// there were no major options at all.
const T1_MAJORS = ['计算机', '临床医学', '法学', '金融', '会计', '新闻传播', '土木', '英语', '艺术设计', '师范'];
const T5_JOBS = [
  { id: 'bigtech', name: '大厂', desc: '钱高，压力 +8/年。', money: 18, stress: 8, industry: '互联网' },
  { id: 'stable',  name: '体制内', desc: '稳，但影响力上限 40。须通过国考 / 省考入职。', money: 9, stress: 2, industry: '体制内' },
  { id: 'hometown',name: '回老家', desc: '家庭线 +2，事业慢。', money: 7, stress: 1, industry: '本地服务' },
  { id: 'startup', name: '创业公司', desc: '专业成长 ×1.5，但 3 年内倒闭率 35%。', money: 11, stress: 6, industry: '创业公司' },
  // v1.2 (P0-7): 自由职业与读研进入 T5——没有雇佣关系的人不走 H2
  // 裁员线，走各自的 T9 危机分支（见 T9_SLICE.branchSecond）。
  { id: 'freelance', name: '自由职业', desc: '自己接单，收入不稳但自由。', money: 8, stress: 3, industry: '自由职业' },
  { id: 'grad', name: '读研', desc: '继续读书，毕业晚三年，T9 走论文/毕业危机。', money: 0, stress: 2, industry: '在读' },
  // v1.4.3：出国留学——学费+生活费 20 万，家人付或贷款；晚一年入职，
  // T7 回来再选工作（B 卡 T7 签）。money 0：入职奖励在回国选工作时发。
  { id: 'abroad', name: '出国留学', desc: '去国外读一年书：学费+生活费 20 万，家人付或贷款。晚一年入职。', money: 0, stress: 0, industry: '出国留学' },
];

// v1.4.3：出国留学费用（GAME_BALANCE）：学费+生活费共 20 万。
// 家人付：现金 −20；贷款：Debt +2（Debt 是 0–5 抽象档，见 engine.js）。
const ABROAD_COST = 20;

// 专业类别（报告 §5）：国考/省考职位表按专业类限岗，游戏内只做
// 法检岗一处硬性限岗。'师范'是方向不是专业名，按报告 §5 记为 education。
const MAJOR_CATS = { '计算机': 'computer', '临床医学': 'clinical', '法学': 'law', '金融': 'finance', '会计': 'accounting', '新闻传播': 'journalism', '土木': 'civil', '英语': 'english', '艺术设计': 'art', '师范': 'education' };
const MAJOR_CAT_NAMES = { computer: '计算机类', clinical: '临床医学类', law: '法学类', finance: '金融类', accounting: '会计类', journalism: '新闻传播类', civil: '土木类', english: '英语类', art: '艺术设计类', education: '师范类' };

// v1.4.2 (Allen 2026-11-21 16:06 补充 A)：体制内入职考试。
// 国考 / 省考 → 省份（省考）→ 职位 → 报名 → 笔试 → 面试，
// 通过才入职（sector='public'）。笔试（行测+申论）以综合能力
// 判定——游戏内以专业数值简化，真实笔试不直接考专业知识；面试
// 看表达与综合素质（综合分析、计划组织、应急应变、人际沟通、
// 言语表达、岗位匹配），游戏内以表达数值简化。
// v1.4.3（§9.7–9.12 校准）：确定性阈值改成排名制——过线只拿到
// 进面资格，1:3 排名进面（笔试分高低定；游戏内：分差 ≥5 稳进，
// 分差 <5 时国考 50% / 省考 70% 进——GAME_BALANCE，国考更卷）；
// 进面≠录用：面试后还有体检、考察、公示（游戏内一关，90% 通过，
// GAME_BALANCE）与 1 年试用期。报名流程补齐：资格审查→报名确认
// 缴费→准考证打印→笔试→成绩/划线→资格复审→面试→体检→考察→
// 公示→试用期 1 年（确认屏展示）。不花 AP（T5 本身没有 AP 经济）；
// 成本是准备本身——笔试看专业、面试看表达，低于阈值一定落榜。
// 落榜可改报其他职位、换考试类型，或放弃考公回 T5 选别的工作。
const CIVIL_EXAM = {
  types: [
    { id: 'national', name: '国考', desc: '全国统一招录，竞争最激烈，1:3 排名进面更难。', writtenMod: 0 },
    { id: 'provincial', name: '省考', desc: '分省招录，各省竞争程度不同。', writtenMod: 0 },
  ],
  // 综合成绩权重（§9.10，已核实）：国考 5:5、山东 4:6、吉林 6:4、
  // 辽宁 5:5、黑龙江 5:5。综合成绩 = 笔试分×权重 + 面试分×权重，
  // 算出并展示在考上屏；录用判定用体检/考察/公示（0.9），不另设
  // 综合线——游戏不建 1:1.2 排名池，见设计文档。
  weights: { national: [5, 5], shandong: [4, 6], liaoning: [5, 5], jilin: [6, 4], heilongjiang: [5, 5] },
  // 省份修正（笔试）：山东最卷 +5，辽宁 0，吉林 / 黑龙江 −5。
  // 省份取游戏已有的 GAOKAO_REGIONS 四省，不另建名单。
  provinces: [
    { id: 'shandong', name: '山东', writtenMod: 5 },
    { id: 'liaoning', name: '辽宁', writtenMod: 0 },
    { id: 'jilin', name: '吉林', writtenMod: -5 },
    { id: 'heilongjiang', name: '黑龙江', writtenMod: -5 },
  ],
  positions: [
    { id: 'hot', name: '热门岗（部委 / 省直）', writtenMin: 35, interviewMin: 24, desc: '竞争最激烈，待遇和发展都好一档。' },
    { id: 'normal', name: '普通岗', writtenMin: 30, interviewMin: 22, desc: '常规岗位，稳稳当当。' },
    { id: 'grassroots', name: '基层岗', writtenMin: 25, interviewMin: 20, desc: '乡镇街道一线，门槛最低，最容易进。' },
    // v1.4.3（§9.20）：法检岗是硬性限岗示例——只限法学类专业。
    // 热门/普通/基层三岗为通用抽象，不设专业门槛（真实职位表按
    // 专业类限岗，游戏未建全量职位表，见设计文档）。
    { id: 'legal', name: '法检岗（法院 / 检察院）', writtenMin: 30, interviewMin: 22, cats: ['law'], desc: '只限法学类专业。' },
  ],
};

// ---- v1.2 (P1-3): 行业分类 ----
// employerType（公司性质，T5_JOBS 的 id）与 sector（行业）分开；
// sector 下再分 subsector（学科类校外培训的政策暴露只属于它）。
// T9 的行业修正表按 sector 的中文名查（见 SECTOR_DISPLAY），
// subsector 只用于 2023 教培的门控。
const SECTORS = [
  { id: 'internet', name: '互联网', subsectors: [] },
  { id: 'education', name: '教培', subsectors: [
    { id: 'k12_subject_tutoring', name: '学科类校外培训', policyExposure: true },
    { id: 'quality', name: '素质教育', policyExposure: false },
    { id: 'vocational', name: '职业培训', policyExposure: false },
  ] },
  { id: 'offline', name: '线下服务', subsectors: [] },
  { id: 'finance', name: '金融', subsectors: [] },
  { id: 'manufacturing', name: '制造业', subsectors: [] },
  { id: 'healthcare', name: '医疗健康', subsectors: [] },
  { id: 'public', name: '体制内 / 公共服务', subsectors: [] },
  { id: 'web3', name: 'Web3 / 数字资产', subsectors: [] },
  { id: 'other', name: '其他', subsectors: [] },
];
const SECTOR_DISPLAY = { internet: '互联网', education: '教培', offline: '线下服务', finance: '金融', manufacturing: '制造业', healthcare: '医疗健康', public: '体制内', web3: 'Web3 / 数字资产', other: '其他' };

// ---- v1.2 (P1-1): NPC ----
// 结构：id / name / role / backgroundTags / values / traits。
// backgroundTags（地域、出身）只用于界面展示与成长叙事，绝不参与
// 回复逻辑（engine.js npcReply 只读 values 与意图）；王姐是
// “慕强、重结果”，不是“关系偏好+饭局敬酒”。
// values：competence 慕能 / hierarchy 重秩序层级 / reciprocity 重人情
// 互惠 / autonomy 重自主（0–100）。
const NPCS = [
  { id: 'wang', name: '王姐', role: '直属领导', backgroundTags: ['山东', '资源型管理者', '体制内出身'], values: { competence: 85, hierarchy: 60, reciprocity: 40, autonomy: 55 }, traits: '慕强、重结果' },
  { id: 'li', name: '老李', role: '资深同事', backgroundTags: ['辽宁', '技术出身', '老国企'], values: { competence: 90, hierarchy: 25, reciprocity: 70, autonomy: 80 }, traits: '能力偏好型，不护短' },
  { id: 'laochen', name: '老陈', role: '前直属领导', backgroundTags: ['山东', '销售出身', '爱张罗'], values: { competence: 60, hierarchy: 40, reciprocity: 85, autonomy: 60 }, traits: '讲义气' },
  { id: 'interviewer', name: 'Ms. Carter', role: '外企面试官', backgroundTags: ['上海', '外企 HR', '双语'], values: { competence: 80, hierarchy: 70, reciprocity: 50, autonomy: 60 }, traits: '看结果、看结构' },
  { id: 'listener', name: '阿静', role: '心灵驿站倾听者', backgroundTags: ['吉林', '心理咨询志愿者'], values: { competence: 55, hierarchy: 15, reciprocity: 90, autonomy: 75 }, traits: '只陪伴，不诊断' },
  { id: 'community', name: '小周', role: '社区工作者', backgroundTags: ['本地', '社区服务中心'], values: { competence: 65, hierarchy: 55, reciprocity: 80, autonomy: 70 }, traits: '有资源、讲程序' },
];

// 英文面试三问（P1-1 / Q1：文本英文面试流程）。
const EN_INTERVIEW_QUESTIONS = [
  'Tell me about yourself.',
  'Describe a challenge you faced at work and how you handled it.',
  'Why do you want to join our company?',
];

// T9 裁员之夜 (the 3-minute slice). Three decisions, first within 90s.
// v0.2 (ChatGPT audit 2026-11-16): the slice is now framed PRE-notice —
// HR has scheduled a talk, no formal dismissal notice has been served.
// The layoff die (H2) is sealed when the slice is entered, not by these
// decisions. N+1 is not a flat label: compensation derives from tenure and
// salary (N by years; the +1 代通知金 only for specific 劳动合同法 Art. 40
// cases). Arbitration is a statutory right — no 口碑 penalty attached.
const T9_SLICE = {
  intro: '26 岁，周二晚上 21:47。部门在调整预算，主管说公司可能取消部分岗位。HR 约你明早 10 点谈话，目前尚未送达正式解除通知。今晚要决定三件事。',
  decisions: [
    {
      id: 'call-laochen', title: '第一件事：今晚找谁聊聊？',
      body: '老陈是你两年前合作过的直属领导，后来跳槽到另一家企业。你们偶尔保持联系，他曾经说过，有合适机会可以帮你推荐。现在，你不知道这句话还有多少分量。',
      options: [
        { text: '打电话给老陈', fx: { network: 2, stress: -3 }, seal: '你拨通了老陈的电话。他接了，第一句话是：“我听说了。”', omen: '老陈在电话那头停顿了两秒。' },
        { text: '先发微信探探口风', fx: { network: 1 }, seal: '你发了一条微信：“陈总，最近还好吗？”他回了一个“在开会，晚点说”。', omen: '微信发出去之后，对方正在输入……又停了。' },
        { text: '先准备简历和证据材料', fx: { skill: 1, stress: 2 }, seal: '你打开电脑，把简历和这三年的项目清单重新整理了一遍。', omen: '你翻到一张旧工牌，照片上的你比现在瘦一点。' },
      ],
    },
    {
      id: 'hr-talk', title: '第二件事：明早 HR 谈话，你想怎么谈？',
      body: '解除补偿不是统一价：经济补偿按本单位工作年限算 N，额外一个月工资的代通知金只适用于《劳动合同法》第四十条的特定解除情形，不是所有裁员都有 N+1。内部转岗需要有真实可用的岗位，改合同也要协商一致。申请仲裁是法定权利，不收费，不会因为维权本身损害你的行业口碑。',
      options: [
        { text: '先了解解除依据和补偿方案', fx: { stress: 5 }, seal: '你决定先问清楚：解除的依据是什么，补偿按什么算。', omen: '你把劳动合同从抽屉里翻了出来。' },
        { text: '争取内部转岗', fx: { stress: 10 }, seal: '你决定争取内部转岗。但有没有真实岗位、降薪多少，都要谈了才知道。', omen: '你想起走廊尽头那个空了两个月的工位。' },
        { text: '要求时间审阅文件', fx: { stress: 5 }, seal: '你决定不现场签字：先把文件拿回来，慢慢看。', omen: 'HR 点了点头，说“可以，明天下午之前给我答复”。' },
      ],
    },
    {
      id: 'borrow-home', title: '第三件事：跟家里借钱吗？',
      body: '空窗期至少三个月。房租、社保、生活费加起来，3 万是个坎。家里不是没有，但开口的那一刻，有些东西就变了。具体借多少，看你手头有多少钱——系统会按你的存款算一个缺口。',
      dynamic: 'borrow', // options rendered from the player's cash (see sliceBorrowOptions); statics below are the fallback
      options: [
        { text: '借，跟家里开口', fx: { money: 3, family: -1, stress: -5 }, seal: '妈妈没问为什么，只说了一句：“卡号发来。”家庭线 −1——不是关系坏了，是你开始记账了。', omen: '转账到账的短信提示音，在深夜格外响。' },
        { text: '不借，自己扛', fx: { stress: 6 }, seal: '你没开口。这三个月会很难，但你想试试不靠家里能走多远。', omen: '你打开存款 App，看了一眼余额，又关上了。' },
        { text: '借一半，1.5 万', fx: { money: 1.5, stress: -2 }, seal: '你借了 1.5 万。一半靠家里，一半靠自己——这是你能接受的中间态。', omen: '妈妈多转了 5000，备注写着“别省着”。' },
      ],
    },
  ],
  outro: '三件事都决定了。承诺 C（裁员应对）已经封存，兑现从 T10 开始。至于裁员本身——那颗骰子在今晚开始前就掷好了，结局在下面。',
  // v1.2 (P0-7): 非雇员的 T9 危机分支。没有雇佣关系的人不掷 H2、不领
  // 补偿，走自己的危机线：创业（账上只剩三个月钱）/ 读研（论文与毕业）
  // / 自由职业（大客户断约）。第一、第二件事按分支换文案，第三件事
  // （跟家里借钱）所有分支共用。
  branchIntros: {
    startup: '26 岁，周二晚上 21:47。账上的钱只够烧三个月，投资人的电话一直没打通。今晚要决定三件事。',
    grad: '26 岁，周二晚上 21:47。论文卡住了，导师的邮件躺在收件箱里，毕业答辩还有三个月。今晚要决定三件事。',
    freelance: '26 岁，周二晚上 21:47。最大的客户刚发来消息：下个季度的单子要停了。今晚要决定三件事。',
    public: '26 岁，周二晚上 21:47。单位里传着机构改革的消息，有人说要轮岗，有人说要借调，考核的风声也比往年紧。今晚要决定三件事。',
  },
  branchFirst: {
    startup: {
      id: 'call-partner', title: '第一件事：今晚找谁聊聊？',
      body: '合伙人最近也在愁钱，你们上次见面还是半个月前。投资人那边，你不知道这句话还有多少分量。',
      options: [
        { text: '打电话给合伙人', fx: { network: 2, stress: -3 }, seal: '你拨通了合伙人的电话。他接了，第一句话是：“我也在算账。”', omen: '合伙人在电话那头停顿了两秒。' },
        { text: '先发微信给投资人', fx: { network: 1 }, seal: '你发了一条微信：“最近有个进展想跟您同步一下。”他回了一个“在开会，晚点说”。', omen: '微信发出去之后，对方正在输入……又停了。' },
        { text: '先算一遍账', fx: { skill: 1, stress: 2 }, seal: '你打开表格，把三个月的现金流重新算了一遍。', omen: '你翻到一张旧名片，是第一位客户留下的。' },
      ],
    },
    grad: {
      id: 'call-mentor', title: '第一件事：今晚找谁聊聊？',
      body: '师兄去年刚毕业，他走过的路你正在走。导师的邮件还躺在收件箱里，你不知道这句话还有多少分量。',
      options: [
        { text: '打电话给师兄', fx: { network: 2, stress: -3 }, seal: '你拨通了师兄的电话。他接了，第一句话是：“我听说了，论文卡住了吧。”', omen: '师兄在电话那头停顿了两秒。' },
        { text: '给导师发邮件', fx: { network: 1 }, seal: '你写了一封邮件：“老师，论文遇到点问题，想跟您约个时间。”发出去之后，你盯着收件箱看了很久。', omen: '邮件发出去之后，收件箱一直没有新消息。' },
        { text: '先列论文大纲', fx: { skill: 1, stress: 2 }, seal: '你打开文档，把论文大纲重新列了一遍，卡住的那一节标了红。', omen: '你翻到一张旧的学生证，照片上的你比现在瘦一点。' },
      ],
    },
    freelance: {
      id: 'call-client', title: '第一件事：今晚找谁聊聊？',
      body: '老客户是你合作最久的人，他介绍过来的单子占了你收入的一半。你们偶尔保持联系，他曾经说过，有合适的单子会先想到你。',
      options: [
        { text: '打电话给老客户', fx: { network: 2, stress: -3 }, seal: '你拨通了老客户的电话。他接了，第一句话是：“我听说了。”', omen: '老客户在电话那头停顿了两秒。' },
        { text: '在同行群里问问', fx: { network: 1 }, seal: '你在同行群里发了一句：“最近有单子吗？”有人回了一个“最近都难”。', omen: '群里发出去的消息，半天没人接话。' },
        { text: '先整理作品集', fx: { skill: 1, stress: 2 }, seal: '你打开电脑，把作品集和这三年的项目清单重新整理了一遍。', omen: '你翻到一张旧合同，是第一单留下的。' },
      ],
    },
    // v1.4.2：体制内分支。第一件事是找老前辈聊聊（不是 HR 谈话），
    // 文案里不出现裁员 / 解雇 / 补偿 / 劳动合同法。
    public: {
      id: 'call-senior', title: '第一件事：今晚找谁聊聊？',
      body: '单位里一位老前辈带过你，他经历过上一次机构改革。你想问问他，这次的风声到底有多大。',
      options: [
        { text: '打电话给老前辈', fx: { network: 2, stress: -3 }, seal: '你拨通了老前辈的电话。他接了，第一句话是：“我听说了，考核要动真格。”', omen: '老前辈在电话那头停顿了两秒。' },
        { text: '先在单位群里探探口风', fx: { network: 1 }, seal: '你在群里发了一句：“听说要轮岗了？”有人回了一个“先别传”。', omen: '群里发出去的消息，半天没人接话。' },
        { text: '先把自己的考核材料整理一遍', fx: { skill: 1, stress: 2 }, seal: '你打开电脑，把这三年的考核材料和工作台账重新整理了一遍。', omen: '你翻到一张旧工牌，照片上的你比现在瘦一点。' },
      ],
    },
  },
  branchSecond: {
    startup: {
      id: 'runway', title: '第二件事：账上只剩三个月钱，怎么办？',
      body: '三个月之后发不出工资。投资人没回话，合伙人也在等你的决定。降成本、找钱、关业务——每一条都要真金白银地疼。',
      options: [
        { text: '找投资人谈续命', fx: { stress: 5 }, seal: '你决定找投资人谈：再撑一轮，条件可以谈。', omen: '你把商业计划书从抽屉里翻了出来。' },
        { text: '降成本，先裁员', fx: { stress: 10 }, seal: '你决定先降成本。但裁谁、怎么谈，都要你自己去谈。', omen: '你想起办公室里那个空了两个月的工位。' },
        { text: '关掉一条业务线', fx: { stress: 5 }, seal: '你决定关掉最烧钱的那条线，先保住主业。', omen: '合伙人点了点头，说“可以，先保主业”。' },
      ],
    },
    grad: {
      id: 'thesis', title: '第二件事：论文卡住了，怎么办？',
      body: '毕业答辩还有三个月，论文的核心章节还没写出来。延期、换题、硬写——每一条都要你自己扛。',
      options: [
        { text: '找导师谈延期', fx: { stress: 5 }, seal: '你决定找导师谈：申请延期，把论文写扎实。', omen: '你把开题报告从抽屉里翻了出来。' },
        { text: '换个更小的题目', fx: { stress: 10 }, seal: '你决定换个更小的题目。但换题要重新开题，时间更紧。', omen: '你想起图书馆里那个空了两个月的座位。' },
        { text: '先写完一章再说', fx: { stress: 5 }, seal: '你决定不纠结：先把能写的那一章写完，再看。', omen: '导师回了邮件，说“先写出来再说”。' },
      ],
    },
    freelance: {
      id: 'client', title: '第二件事：大客户断约，怎么办？',
      body: '大客户的单子占了你收入的一半，下个季度说停就停。问原因、降价留人、找新客户——每一条都要你自己谈。',
      options: [
        { text: '问清楚断约原因', fx: { stress: 5 }, seal: '你决定先问清楚：是预算问题，还是对你的交付不满意。', omen: '你把上一单的合同从抽屉里翻了出来。' },
        { text: '降价留住客户', fx: { stress: 10 }, seal: '你决定降价留住客户。但降多少、降多久，都要谈了才知道。', omen: '你想起上个月那个被砍掉的单子。' },
        { text: '先找新客户', fx: { stress: 5 }, seal: '你决定不纠缠：先把手头的作品集发出去，找新客户。', omen: '老客户回了一句，说“以后有单子再找你”。' },
      ],
    },
    // v1.4.2：体制内分支。第二件事是考核与轮岗（id 不是 hr-talk，
    // 不触发 t9Branch 的转岗判定）。文案里不出现裁员 / 解雇 / 补偿 /
    // 劳动合同法；你的编制还在，考核与轮岗才是这一夜的主题。
    public: {
      id: 'review-response', title: '第二件事：考核与轮岗，你怎么应对？',
      body: '今年的考核比往年严，末位要轮岗，也有人要借调去上级部门帮一阵子。你的编制还在，考核与轮岗才是这一夜的主题——去哪、跟谁，都要你自己选。',
      options: [
        { text: '主动申请借调', fx: { stress: 5 }, seal: '你决定主动申请借调：去上级部门帮一阵子，露脸也学东西。', omen: '你把借调申请表从抽屉里翻了出来。' },
        { text: '争取留在原岗位', fx: { stress: 10 }, seal: '你决定争取留在原岗位。但轮岗名单怎么定，要谈了才知道。', omen: '你想起走廊尽头那个空了两个月的工位。' },
        { text: '先把考核材料做扎实', fx: { stress: 5 }, seal: '你决定不纠结：先把能做的材料做扎实，再看。', omen: '科长回了一句，说“材料先备好再说”。' },
      ],
    },
  },
  // v1.4.3：体制内第三件事不再沿用大厂的 borrow-home（“空窗期至少
  // 三个月”文案只属于裁员线）。体制内是借调去外地三个月，家里怎么办。
  branchThird: {
    public: {
      id: 'transfer-home', title: '第三件事：借调去外地，家里的事怎么办？',
      body: '上级部门想借调你去外地帮三个月。去，能露脸、学东西，但家里这一摊就顾不上了；不去，守住现在，但借调的名额就给了别人。',
      options: [
        { text: '带着伴侣/家人一起去', fx: { money: -1, family: 1, stress: 2 }, seal: '你决定带着家人一起去外地三个月。安顿下来花了 1 万，但家里没散。', omen: '出发那天，家人在车站送你。' },
        { text: '自己去异地三个月', fx: { family: -1, stress: 5 }, seal: '你一个人去了外地。三个月里家里的事只能电话里说，家庭线 −1。', omen: '第一个月过去，你开始想家。' },
        { text: '推掉借调，守住现在', fx: { stress: -2 }, seal: '你推掉了借调。名额给了隔壁科的人，你留在原岗位，睡了个安稳觉。', omen: '借调名单公布那天，你的名字不在上面。' },
      ],
    },
  },
};

// v1.4.3（Allen 2026-11-21 17:11 定方案 B）：退休年龄。
// 口径：全国人大常委会《关于实施渐进式延迟法定退休年龄的决定》
// （2024-09-13 通过，2025-01-01 起实施），15 年过渡期（2025–2039）：
// 男 60→63、女干部/管理技术岗 55→58、女工人/生产操作岗 50→55；
// 男与原 55 女每 4 个月 +1 个月，原 50 女每 2 个月 +1 个月；弹性退休
// 最多提前/推迟 3 年（本游戏不建弹性选择）；最低缴费年限 15→20 年
// （2030 年起，本游戏不建模）。游戏内出生年份 1992–2004 与 2008
// 全部在过渡期结束后退休，取顶格：男 63、女干部 58、女工人 55。
// step：每多少个月 +1 个月延迟；maxDelayMonths：最多延迟月数。
const RETIREMENT_CATEGORIES = [
  { id: 'male', name: '男职工', baseYears: 60, step: 4, maxDelayMonths: 36, finalYears: 63, desc: '原法定 60 岁，每 4 个月延迟 1 个月，顶格 63 岁。' },
  { id: 'female-cadre', name: '女职工（管理/技术岗）', baseYears: 55, step: 4, maxDelayMonths: 36, finalYears: 58, desc: '原法定 55 岁，每 4 个月延迟 1 个月，顶格 58 岁。' },
  { id: 'female-worker', name: '女职工（生产操作岗）', baseYears: 50, step: 2, maxDelayMonths: 60, finalYears: 55, desc: '原法定 50 岁，每 2 个月延迟 1 个月，顶格 55 岁。' },
];
// 退休后的事（GAME_BALANCE）：36 岁到退休年龄是压缩的尾声，不是
// 一年一年过的回合；选最多 2 项，各结算一次小额属性变化。
const RETIREMENT_ACTIVITIES = [
  { id: 'rehired', name: '返聘', desc: '回原单位或同行带新人。', fx: { money: 2, skill: 2 } },
  { id: 'grandkids', name: '带孙辈 / 帮衬子女', desc: '家里多了一代人。', fx: { family: 2, stress: -5 } },
  { id: 'travel', name: '旅行', desc: '去一直想去的地方。', fx: { money: -2, stress: -8, health: 2 } },
  { id: 'venture', name: '创业 / 小生意', desc: '开个小店试试。', fx: { money: 3, stress: 5 } },
  { id: 'volunteer', name: '志愿者', desc: '去社区帮忙。', fx: { influence: 5, stress: -3 } },
  { id: 'learn', name: '学习 / 考证', desc: '活到老学到老。', fx: { skill: 5, express: 2 } },
  { id: 'idle', name: '什么都不做', desc: '歇着。', fx: { stress: -10 } },
];

// v1.4.3：隐藏剧情——新信息渠道。外网（能登陆外网）是第一个。
// 开局即有：家庭从事外贸/制造（bg.trading，era.js rollFamilyBg）或
// 经济档 E3/E4（“层次高”）；普通家庭须攒 3 条“意外”线索（每年
// 15% 随机听到 + 第一次开源活动给 1 条），或在文字尝试里写出可行
// 的办法（条件见 game.js attemptHiddenUnlock）。不是所有点子都给
// 达成：要看条件与可行性。
const HIDDEN_PLOTS = [
  { id: 'internet', name: '能登陆外网', desc: '解锁后，年屏多一个 AI 助手选项：能用 Muse / ChatGPT 这类工具（订阅制，按年付费），写代码、查文档、写材料都快一截。2023 年起可用。', cluesNeeded: 3 },
];

// v1.4.4：国家助学贷款年度最高额度（万元，表驱动，查表不用 if-else 链）。
// 来源：设计文档 r7 P0-A（ChatGPT r6 提供、r7 逐年复核；教育部公开政策）。
// 2025–2026 沿用已核实政策；2027 年及以后按游戏架空未来规则，沿用 2 万。
// 额度是“年度最高可贷”，不是保证获批；贷款优先用于学费与住宿，生活费
// 只能从超出部分出——游戏现金是简化余额，卡面与文档必须披露这一点。
const STUDENT_LOAN_TABLE = [
  { untilYear: 2013, amount: 0.6 },
  { untilYear: 2020, amount: 0.8 },
  { untilYear: 2022, amount: 1.2 },
  { untilYear: 2023, amount: 1.6 },
  { untilYear: Infinity, amount: 2.0 },
];

// v1.4.4：开源变现档位（万元/年）。tier 1（影响力 50–79）+2 万；
// tier 2（影响力 ≥80）+4 万 = 赞助 2 万 + 咨询 2 万（两种收入，分开结算）。
const OSS_TIER_INCOME = {
  1: { sponsorship: 0, consulting: 2, total: 2 },
  2: { sponsorship: 2, consulting: 2, total: 4 },
};

// v1.4.4：AI 助手订阅年费（万元/年）。0.5 万 = 学生兼职 1 个 AP 收入的一半。
const AI_SUB_PRICE = 0.5;
// v1.4.4：AI 订阅的年代门禁——游戏年份 ≥2023 才出现订阅卡。
const AI_SUB_MIN_YEAR = 2023;

// v1.4.4：通用年（年屏提供系统学习/考证学习/开源行动入口的年份）。
// 特殊年（T5/T6/T9/T12/T14/T16/T18）年屏不提供这些入口——
// 这是代码事实（certHtml / yearActionButtons 只在通用年路径调用），
// 不是按回合号硬编码的规则；判定函数在 engine.js（isActionableYear /
// isAvailableLearningYear），以年屏实际提供的入口为准。
const SPECIAL_TURNS = [5, 6, 9, 12, 14, 16, 18];

if (typeof module !== 'undefined') {
  module.exports = { DIFFICULTIES, OBSESSIONS, FAMILIES, TAG_KEYWORDS, ACTIONS, CERTS, CERT_HOURS_PER_AP, YEAR_EVENTS, H9_OUTCOMES, KEPT_JOB_VARIANTS, T1_MAJORS, GAOKAO_REGIONS, GAOKAO_DEFAULT_REGION, MAJOR_LINE_OFFSETS, MAJOR_LINE_DEFAULT_OFFSET, T5_JOBS, ABROAD_COST, MAJOR_CATS, MAJOR_CAT_NAMES, CIVIL_EXAM, T9_SLICE, VENTURE_ARCHETYPES, THEME_KEYWORDS, NPCS, SECTORS, SECTOR_DISPLAY, EN_INTERVIEW_QUESTIONS, RETIREMENT_CATEGORIES, RETIREMENT_ACTIVITIES, HIDDEN_PLOTS, STUDENT_LOAN_TABLE, OSS_TIER_INCOME, AI_SUB_PRICE, AI_SUB_MIN_YEAR, SPECIAL_TURNS };
}
