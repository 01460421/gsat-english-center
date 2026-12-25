/**
 * 英文產生器共用的動詞：原形、第三人稱單數、過去式、過去分詞、現在分詞、中文。
 * 三態逐字和 data/vocab/lexicon.json 比對過。改動會改變題目，要加各家族的 version。
 */
import { normalizeText } from '../../grade';

export type Num = 'I' | 'sg' | 'pl';
export type Tense = 'present' | 'past' | 'future' | 'present-ing' | 'past-ing' | 'perfect' | 'past-perfect';
export interface Verb {
  base: string;
  s: string;
  past: string;
  pp: string;
  ing: string;
  zh: string;
}
const LIST = `
be is was been being 是
arrive arrives arrived arrived arriving 抵達
ask asks asked asked asking 詢問
become becomes became become becoming 變成
begin begins began begun beginning 開始
break breaks broke broken breaking 打破
bring brings brought brought bringing 帶來
build builds built built building 建造
buy buys bought bought buying 買
call calls called called calling 打電話
carry carries carried carried carrying 搬、提
catch catches caught caught catching 接住、趕上
change changes changed changed changing 改變
choose chooses chose chosen choosing 選擇
clean cleans cleaned cleaned cleaning 打掃
close closes closed closed closing 關上
come comes came come coming 來
cook cooks cooked cooked cooking 煮
cover covers covered covered covering 覆蓋
cry cries cried cried crying 哭
cut cuts cut cut cutting 切、剪
draw draws drew drawn drawing 畫
drink drinks drank drunk drinking 喝
drive drives drove driven driving 開車
eat eats ate eaten eating 吃
fall falls fell fallen falling 掉落
feed feeds fed fed feeding 餵
feel feels felt felt feeling 感覺
find finds found found finding 找到
finish finishes finished finished finishing 完成
fix fixes fixed fixed fixing 修理
fly flies flew flown flying 飛
forget forgets forgot forgotten forgetting 忘記
give gives gave given giving 給
go goes went gone going 去
grow grows grew grown growing 成長、種
have has had had having 有、吃
happen happens happened happened happening 發生
hear hears heard heard hearing 聽見
enjoy enjoys enjoyed enjoyed enjoying 喜歡
help helps helped helped helping 幫助
hide hides hid hidden hiding 躲藏
hold holds held held holding 舉行、握住
join joins joined joined joining 參加
keep keeps kept kept keeping 保持、保存
know knows knew known knowing 知道
laugh laughs laughed laughed laughing 笑
learn learns learned learned learning 學習
leave leaves left left leaving 離開
lend lends lent lent lending 借出
let lets let let letting 讓
listen listens listened listened listening 聽
live lives lived lived living 住
look looks looked looked looking 看、看起來
lose loses lost lost losing 弄丟、輸
make makes made made making 製作
meet meets met met meeting 見面
miss misses missed missed missing 錯過、想念
move moves moved moved moving 搬動、搬家
open opens opened opened opening 打開
paint paints painted painted painting 畫、粉刷
pass passes passed passed passing 通過
pay pays paid paid paying 付錢
plan plans planned planned planning 計畫
plant plants planted planted planting 種
play plays played played playing 玩、演奏
practice practices practiced practiced practicing 練習
put puts put put putting 放
rain rains rained rained raining 下雨
read reads read read reading 閱讀
repair repairs repaired repaired repairing 修理
ride rides rode ridden riding 騎
ring rings rang rung ringing 響
run runs ran run running 跑
save saves saved saved saving 節省、存
say says said said saying 說
see sees saw seen seeing 看見
sell sells sold sold selling 賣
send sends sent sent sending 寄送
sing sings sang sung singing 唱
sit sits sat sat sitting 坐
sleep sleeps slept slept sleeping 睡
speak speaks spoke spoken speaking 說話
spend spends spent spent spending 花費
stand stands stood stood standing 站
start starts started started starting 開始
stay stays stayed stayed staying 停留
steal steals stole stolen stealing 偷
stop stops stopped stopped stopping 停止
study studies studied studied studying 研讀
swim swims swam swum swimming 游泳
take takes took taken taking 拿、搭乘
talk talks talked talked talking 談話
teach teaches taught taught teaching 教
tell tells told told telling 告訴
think thinks thought thought thinking 想
throw throws threw thrown throwing 丟
travel travels traveled traveled traveling 旅行
try tries tried tried trying 嘗試
turn turns turned turned turning 轉向
visit visits visited visited visiting 拜訪、參觀
wait waits waited waited waiting 等待
walk walks walked walked walking 走路
want wants wanted wanted wanting 想要
wash washes washed washed washing 洗
watch watches watched watched watching 觀看
wear wears wore worn wearing 穿戴
win wins won won winning 贏得
work works worked worked working 工作
write writes wrote written writing 寫
`;
export const VERBS: ReadonlyMap<string, Verb> = new Map(
  LIST.trim()
    .split('\n')
    .map((line) => {
      const [base, s, past, pp, ing, zh] = line.split(' ') as [string, string, string, string, string, string];
      return [base, { base, s, past, pp, ing, zh }] as const;
    }),
);
export function verb(base: string): Verb {
  const v = VERBS.get(base);
  if (!v) throw new Error(`verbs.ts 沒有 ${base}`);
  return v;
}

/** 組出動詞片語：時態＋主詞 → 字串。 */
export function vp(base: string, tense: Tense, num: Num): string {
  const v = verb(base);
  const sg = num === 'sg';
  switch (tense) {
    case 'present':
      return sg ? v.s : v.base;
    case 'past':
      return v.past;
    case 'future':
      return `will ${v.base}`;
    case 'present-ing':
      return `${num === 'I' ? 'am' : sg ? 'is' : 'are'} ${v.ing}`;
    case 'past-ing':
      return `${num === 'pl' ? 'were' : 'was'} ${v.ing}`;
    case 'perfect':
      return `${sg ? 'has' : 'have'} ${v.pp}`;
    case 'past-perfect':
      return `had ${v.pp}`;
  }
}
type Reading = { tense: Tense; nums: readonly Num[] };
const ANY: readonly Num[] = ['I', 'sg', 'pl'];
/** 助動詞＋動詞字形 → 時態與可以配的主詞。judge 專用，和 vp 分開寫，兩邊互相檢查。 */
const READ: ReadonlyArray<readonly [aux: string, form: keyof Verb, tense: Tense, nums: readonly Num[]]> = [
  ['', 's', 'present', ['sg']],
  ['', 'base', 'present', ['I', 'pl']],
  ['', 'past', 'past', ANY],
  ['will', 'base', 'future', ANY],
  ['am', 'ing', 'present-ing', ['I']],
  ['is', 'ing', 'present-ing', ['sg']],
  ['are', 'ing', 'present-ing', ['pl']],
  ['was', 'ing', 'past-ing', ['I', 'sg']],
  ['were', 'ing', 'past-ing', ['pl']],
  ['has', 'pp', 'perfect', ['sg']],
  ['have', 'pp', 'perfect', ['I', 'pl']],
  ['had', 'pp', 'past-perfect', ANY],
];
/** 拆開一個動詞片語；拆不出來回空陣列。拼法一樣的字（cut、read）會有兩種讀法。 */
export function readVp(text: string, base: string): Reading[] {
  const w = normalizeText(text).split(' ');
  const last = w.pop()!;
  const aux = w.join(' ');
  const v = verb(base);
  return READ.filter(([a, f]) => a === aux && v[f] === last).map(([, , tense, nums]) => ({ tense, nums }));
}
export const isVp = (text: string, base: string, tense: Tense, num: Num): boolean => readVp(text, base).some((r) => r.tense === tense && r.nums.includes(num));
