/**
 * 從學生的話看出想練或想問什麼（docs/design/chat-teaching.md §3 第 1 點）：大題、技能、難度、指定的單字，以及要題目還是要講解。
 * 純函式、只看關鍵字。寧可漏掉也不亂猜：看不出和英文有關時回傳空的結果，聊天照第一版回答。
 */
import { TEACH_SECTIONS, TIERS, type AssistSection, type AssistSkillCode, type ChatSubject, type Tier } from '@gsat/shared';
import { isFunctionWord } from './words';

/** 考卷代號的開頭：學測、指考、參考試卷。 */
export type ExamKind = 'gsat' | 'ast' | 'ref';

export interface TeachIntent {
  /** question＝要一題來做；explain＝要講解；null＝看不出來。 */
  want: 'question' | 'explain' | null;
  /** 指定的大題（也認得不能在對話裡作答的大題，例如篇章結構：那時不挑候選）。 */
  section: AssistSection | null;
  /** 任一個符合就算（同一個觀念可能標成兩個代碼）。 */
  skills: AssistSkillCode[];
  tier: Tier | null;
  /** 學生指定的英文單字或片語（小寫、照學生打的形式）。 */
  words: string[];
  /** 指定的學年度（「113 學測」「111 到 113 年」）；沒有指定是空陣列。 */
  years: number[];
  /** 指定年度時說的是哪一種考卷。 */
  exam: ExamKind | null;
  /** 指定年度時說的「第 N 題」。 */
  no: number | null;
  /** 主題是沿用前面的對話（「再來一題」）。 */
  follow_up: boolean;
  /** 學生說先不要題目。 */
  no_items: boolean;
}

/** 前面的對話：只看學生說的話（ChatMessage 可以直接傳進來），舊到新。 */
export type TeachHistory = ReadonlyArray<{ text: string }>;

export const EMPTY_INTENT: Readonly<TeachIntent> = Object.freeze({ want: null, section: null, skills: [], tier: null, words: [], years: [], exam: null, no: null, follow_up: false, no_items: false }) as Readonly<TeachIntent>;

export function isEmptyIntent(i: TeachIntent): boolean {
  return i.want === null && i.section === null && i.skills.length === 0 && i.tier === null && i.words.length === 0 && i.no === null;
}

/** 一份新的空結果（陣列不共用）。 */
const emptyIntent = (): TeachIntent => ({ ...EMPTY_INTENT, skills: [], words: [], years: [] });

const TEXT_MAX = 500;
const HISTORY_MAX = 6;
const WORDS_MAX = 4;
const PHRASE_MAX_WORDS = 5;

// 文字先經過 NFKC，全形的 ，！？ 會變成半形；所以「不跨過標點」的字集兩種都要列。
const SECTIONS: ReadonlyArray<readonly [AssistSection, RegExp]> = [
  ['word_bank', /文意選填/],
  ['structure', /篇章結構/],
  ['mixed', /混合題/],
  ['composition', /作文|寫作(?!目的)|\bessays?\b/i],
  ['translation', /中譯英|翻譯題|(?:練|寫|考|題)[^，。！？,!?\n]{0,6}翻譯|翻譯(?:練習|句子)|\btranslation\b/i],
  ['other', /聽力|口說|\blistening\b|\bspeaking\b/i],
  ['cloze', /綜合測驗|綜測|克漏字?|\bcloze\b/i],
  ['reading', /閱讀|閱測|\breading(?:\s+comprehension)?\b/i],
  ['vocabulary', /詞彙|字彙|單字|\bvocab(?:ulary)?\b/i],
];

/** 觀念 → 技能代碼；比對到的字先拿掉，才不會把「with 獨立構句」的 with 當成單字。 */
const SKILLS: ReadonlyArray<readonly [readonly AssistSkillCode[], RegExp]> = [
  [['gp:with_construction', 'gp:participle'], /with\s*(?:的)?(?:獨立)?(?:分詞)?構句|獨立分詞構句/i],
  [['gp:participle'], /(?:現在|過去)?分詞(?:構句|片語)?|\bparticip(?:le|ial)s?\b/i],
  [['gp:relative_clause'], /關係(?:子句|代名詞|副詞)|關代|形容詞子句|\brelative\s+(?:clause|pronoun)s?\b/i],
  [['gp:noun_clause'], /名詞子句|\bnoun\s+clauses?\b/i],
  [['gp:adverb_clause'], /副詞子句|\badverb(?:ial)?\s+clauses?\b/i],
  [['gp:subjunctive', 'gp:conditional'], /假設語氣|與事實相反|虛擬語氣|\bsubjunctives?\b/i],
  [['gp:conditional', 'gp:subjunctive'], /條件句|if\s*子句|\bconditionals?\b/i],
  [['gp:passive'], /被動(?:語態|式)?|\bpassive(?:\s+voice)?\b/i],
  [['gp:inversion'], /倒裝句?|\binversions?\b/i],
  [['gp:comparison'], /比較(?:級|句)|最高級|\bcomparatives?\b/i],
  [['gp:infinitive_gerund'], /不定詞(?:[和跟與、/]*動名詞)?|動名詞(?:[和跟與、/]*不定詞)?|to\s*V(?![a-z])\s*(?:[和跟與、/]|還是|vs\.?)*\s*V-?ing|\bgerunds?\b|\binfinitives?\b/i],
  [['gp:agreement'], /主詞(?:和|與|跟)?動詞(?:的)?一致|主動詞一致|\bsubject-verb\s+agreement\b/i],
  [['gp:modal'], /(?:情態)?助動詞|\bmodals?(?:\s+verbs?)?\b/i],
  [['gp:tense'], /時態|\b(?:has|have|had)\s+(?:been|p\.?p\.?|vpp)(?:\s+v-?ing)?(?!\s*[a-z])|(?:現在|過去|未來)?(?:完成|進行)式|過去式|\b(?:verb\s+)?tenses?\b/i],
  [['gp:causative'], /使役動詞/],
  [['gp:emphasis'], /強調句|分裂句/],
  [['gp:article'], /冠詞/],
  [['gp:preposition'], /介系詞|介詞|\bprepositions?\b/i],
  [['gp:degree'], /so\s*(?:…|\.{2,}|⋯+|~|～)?\s*that\s*(?:的)?句型|too\s*(?:…|\.{2,}|⋯+|~|～)?\s*to\s*(?:的)?句型/i],
  [['tp:connective'], /轉折(?:詞|語)?|轉承(?:詞|語)?|連接(?:副)?詞|承轉(?:詞|語)|\bconnectives?\b|\btransition(?:al)?\s+words?\b/i],
  [['it:reference'], /指涉|代名詞(?:題|指)|指的是(?:什麼|誰)的?題/],
  [['gp:pronoun'], /代名詞/],
  [['tp:collocation'], /搭配(?:詞|字|用法)?|\bcollocations?\b/i],
  [['tp:phrase'], /片語|慣用語|\bphras(?:es?|al\s+verbs?)\b|\bidioms?\b/i],
  [['sn:conversion'], /轉品/],
  [['sn:extended'], /延伸義|一字多義|多義字|熟字生義/],
  [['tp:word_form'], /詞性變化|字形變化|\bword\s+forms?\b/i],
  [['tp:discourse'], /上下文邏輯|前後文邏輯/],
  [['it:main_idea'], /主旨|大意|\bmain\s+ideas?\b/i],
  [['it:title'], /標題題|(?:選|下|找)標題|最佳標題/],
  [['it:purpose'], /(?:寫作|作者(?:的)?|文章(?:的)?)目的|目的題/],
  [['it:vocab_in_context'], /字義推測|猜(?:單)?字(?:義|題)?|推測?字義|(?:從|用|靠)(?:上下文|前後文)[^，。！？,!?\n]{0,4}(?:猜|推)|\bvocab(?:ulary)?\s+in\s+context\b/i],
  [['it:inference'], /推論|推理題|\binferences?\b/i],
  [['it:tone_attitude'], /(?:作者(?:的)?|文章(?:的)?)(?:語氣|態度)|語氣題|態度題|\btone\b/i],
  [['it:not_mentioned'], /未提及|沒(?:有)?提到的?|\bNOT\s*(?:TRUE)?\s*(?:的)?題|\bnot\s+mentioned\b/i],
  [['it:chart_reading'], /圖表|\bcharts?\b/i],
  [['it:sequencing'], /順序題|排序題/],
  [['it:structure'], /文章結構|段落結構|組織架構/],
  [['it:detail'], /細節|\bdetail\s+questions?\b/i],
];
/** 「remember to V 跟 remember Ving」：動詞重複寫，兩種形式不相鄰。 */
const TO_V = /\bto\s*\+?\s*V\b(?!-)/gi;
const V_ING = /\bV-?ing\b/gi;
/** 「文法」：有更明確的文法點時不加。 */
const GRAMMAR = /文法|\bgrammar\b/i;

const THIS_ITEM = '(?:這|那|上|前|此)(?:一|兩|幾)?(?:題|道)|第\\s*[\\d一二三四五六七八九十]+\\s*題';
const WANT_QUESTION: readonly RegExp[] = [
  /(?:出|給|來|再來?|換|找|挑|考|練|做|寫)(?:我|個)?\s*(?:[一二兩三四五幾\d]+|些|多)\s*(?:題|道|個題目)/,
  /(?:出|給我|來(?:個|點|些)|再來|找|挑|想練|想做|想寫|要練|有沒有|哪裡有|(?<![會有常])考)[^，。！？,!?\n]{0,24}(?:題|克漏字|綜合測驗)(?!目?(?:方向|趨勢|老師|重點|頻率|機率))/,
  /(?:想|我)要[^，。！？,!?\n]{0,4}[一二兩三四五幾\d]+\s*(?:題|道)|(?:題|克漏字|綜合測驗|閱讀)\s*[一二兩三四五六七八九十\d]+\s*題/,
  /考考我|考我(?!們老師)|測驗我|測試我|下一題|想練習?|(?:我要|來|開始)練習?|隨堂考|小考一下|再來(?:一個|一次)?\s*[!！。~～]*$/,
  /\bquiz\s+me\b|\btest\s+me\b|\b(?:give|show|send|find)\s+me\b[^.?!\n]{0,40}\b(?:questions?|quiz|exercises?|one)\b|\banother\s+(?:one|question)\b|\bone\s+more\b|\bnext\s+question\b|\bpractice\s+questions?\b/i,
];
/** 「差別、分別、特別」的別不是「不要」；「要不要出題」也不是。 */
const NO_ITEMS = /(?:(?<!要)不要|(?<!用)不用|(?<![差分特區個類級性派道識辨告離])別|先不|(?<!想)不想)[^，。！？,!?\n]{0,6}(?:出題|題目|給題|做題|寫題|考我|練習)/;
/** 「英文會考幾題閱讀」問的是考試，不是要題目（「考我幾題」才是）。 */
const HOW_MANY = /考(?:了|過)?\s*(?:幾|多少)\s*(?:大)?題(?![^，。！？,!?\n]{0,10}(?:給我|吧|練))/g;
const WANT_EXPLAIN =
  /意思|怎麼(?:用|看|判斷|寫|解|選|找|分|記|唸|讀|翻|辦|考)|用法|差別|差在|差異|不同|區別|分別|為什麼|為何|解釋|講解|解說|說明|教我|是什麼|什麼是|不懂|不會|不太會|搞不|分不清|舉例|例句|例子|翻譯|觀念|\bexplain\b|\bwhat\s+(?:does|is|are|do)\b|\bwhat's\b|\bdifferences?\b|\bhow\s+(?:to|do|can)\b|\bwhy\b|\bmeaning\b|\bdefine\b/i;
const FOLLOW_UP = /再|換|下一題|繼續|同樣|一樣的|類似|更|太難|太簡單|(?:難|簡單|容易)一(?:點|些)|舉例|例子|\banother\b|\bone\s+more\b|\bnext\b|\bharder\b|\beasier\b/i;

const HARDER = /太簡單|難一(?:點|些)|難(?:點|些)的|更難|再難|\bharder\b|\btoo\s+easy\b/i;
const EASIER = /太難|(?:簡單|容易)一(?:點|些)|(?:簡單|容易)(?:點|些)的|更(?:簡單|容易)|再(?:簡單|容易)|\beasier\b|\btoo\s+(?:hard|difficult)\b/i;
const TIER_WORDS: ReadonlyArray<readonly [Tier, RegExp]> = [
  ['top', /超越頂標|頂標|最難(?![忘過得以])|高難度|困難的|(?:很|超|有點)?難的|難題|有?挑戰性|\b(?:hard|difficult|challenging)\b/i],
  ['basic', /(?:很|超|最)?(?:簡單|容易)的|基礎|入門|基本(?:的|題)|\b(?:easy|basic)\b/i],
  ['advanced', /中等|中間程度|普通難度|進階|\bmedium\b/i],
];

/** 只在英文科與讀書方法看題目；其他科要明說英文。 */
const ENGLISH_NAMED = /英文|英語|\bEnglish\b/i;
const ENGLISH_ONLY_SECTION = /克漏字|綜合測驗|文意選填|詞彙題|中譯英/;
/** 打開「參考我的錯題」時，這些話說的是那份英文次數。 */
const MISTAKES = /錯題|弱點|弱項|最弱|常錯|最需要/;
const OTHER_SUBJECT = /國文|國寫|文言|白話文|數學|物理|化學|生物|地科|歷史|地理|公民|社會科|自然科/;

/** 學年度：後面要有「年」或考試名稱，才不會把分數、題數當成年度。 */
const YEAR = '(?:8[3-9]|9\\d|1[0-2]\\d)';
const EXAM_NAME = '(?:學測|指考|分科|參考試卷|學科能力測驗)';
const YEAR_RANGE = new RegExp(`(?<!\\d)(${YEAR})\\s*(?:學?年度?)?\\s*(?:到|至|[-~–—])\\s*(${YEAR})\\s*(?:學?年|(?=${EXAM_NAME}))`, 'g');
const YEAR_ONE = new RegExp(`(?<!\\d)(${YEAR})\\s*(?:學?年(?![前後內級])|(?=${EXAM_NAME}))|${EXAM_NAME}\\s*(${YEAR})(?!\\s*(?:\\d|天|分|級|題|週|個|多|幾))`, 'g');
/** 「我是 117 學測的考生」說的是自己，不是要那一年的題目。 */
const OWN_YEAR = new RegExp(`(?:我是|我要考|要考|準備)\\s*${YEAR}\\s*(?:學?年度?)?\\s*的?\\s*(?:${EXAM_NAME}|考生)`, 'g');

/** 學生指定的考卷與題號；沒說年度時全部是空的（「第 3 題」不知道是哪一份）。 */
function paperOf(raw: string): Pick<TeachIntent, 'years' | 'exam' | 'no'> {
  const years = new Set<number>();
  const text = raw.replace(OWN_YEAR, '，').replace(YEAR_RANGE, (_m, a: string, b: string) => {
    for (let y = Math.min(Number(a), Number(b)); y <= Math.max(Number(a), Number(b)); y += 1) years.add(y);
    return '，';
  });
  for (const m of text.matchAll(YEAR_ONE)) years.add(Number(m[1] ?? m[2]));
  if (years.size === 0) return { years: [], exam: null, no: null };
  const exam = /參考試卷/.test(raw) ? 'ref' : /指考|分科/.test(raw) ? 'ast' : /學測|學科能力測驗/.test(raw) ? 'gsat' : null;
  const no = years.size === 1 ? /第\s*(\d{1,2})\s*題/.exec(raw)?.[1] : undefined;
  return { years: [...years].sort((a, b) => a - b), exam, no: no === undefined ? null : Number(no) };
}

/** 不當成單字的英文字（問候、縮寫、文法符號、出題用語）。 */
const NOT_WORDS = new Set(
  ('ai app pdf gsat ok okay hi hello hey thanks thank please pls sorry yes no lol toeic toefl ielts sv svo svc svoo svoc v ving v-ing vpp pp p.p n adj adv prep conj s o c vs etc ' +
    'english question questions quiz test exam word words sentence sentences mean means meaning example examples me my i you we it is are a an the can could would give some one more another next harder easier hard easy difficult about use').split(' '),
);

const COMPARE = /怎麼分|差別|差在|差異|不同|區別|分別|分不清|搞混/;
const SUBJECT_START = /^(?:i|he|she|we|they|you|it|there)['’\s]/i;
const HAN = /[㐀-鿿]/;
const ENGLISH_RUN = /[A-Za-z][A-Za-z'’-]*(?:[ \t]+[A-Za-z][A-Za-z'’-]*)*/g;

function wordCount(s: string): number {
  return s.trim().split(/\s+/).length;
}

/** 從去掉題型、觀念名稱的文字找學生指定的單字。整句英文不當成單字。 */
function targetWords(text: string): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const w = raw.replace(/’/g, "'").replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').replace(/\s+/g, ' ').toLowerCase();
    if (w.length < 2 || wordCount(w) > PHRASE_MAX_WORDS || w.split(' ').every((x) => NOT_WORDS.has(x)) || out.includes(w)) return;
    out.push(w);
  };
  // Unit 3、Lesson 5 是課次，不是單字。
  let rest = text.replace(/\b(?:unit|lesson|chapter|book|part)\s*\d+/gi, '，');
  // 引號裡的字最明確。
  rest = rest.replace(/[「『“"]([A-Za-z][A-Za-z'’ -]{0,40})[」』”"]/g, (_m, w: string) => {
    add(w);
    return '，';
  });
  if (HAN.test(rest)) {
    const runs = [...rest.matchAll(ENGLISH_RUN)];
    for (const m of runs) {
      // 很長的是貼上的句子，不是要查的字。
      const parts = m[0].split(/\s+(?:and|or|vs|versus)\s+/i);
      if (parts.some((p) => wordCount(p) > PHRASE_MAX_WORDS) || (parts.length > 1 && wordCount(m[0]) > 2 * PHRASE_MAX_WORDS)) continue;
      // 「spend take cost pay 怎麼分」：整句只有這一串才拆開；「take place 和 happen」兩邊已經分好了，片語不拆。
      const run = m[0].split(/\s+/);
      if (runs.length === 1 && out.length === 0 && parts.length === 1 && run.length <= WORDS_MAX && COMPARE.test(rest) && !run.some((w) => isFunctionWord(w.toLowerCase()))) run.forEach(add);
      // 「I am boring in class 對嗎」：主詞開頭的是句子。
      else parts.filter((p) => !SUBJECT_START.test(p)).forEach(add);
    }
  } else {
    const between = /\bdifferences?\s+between\s+([a-z'-]+(?:\s[a-z'-]+){0,2})\s+and\s+([a-z'-]+(?:\s[a-z'-]+){0,2})/i.exec(rest);
    const one = /\b(?:what\s+(?:does|do)|how\s+(?:do\s+(?:i|you|we)|to|can\s+i)\s+use|meaning\s+of|definition\s+of|define|explain|the\s+words?|using)\s+(?:the\s+(?:word|phrase)\s+)?([a-z'-]+(?:\s[a-z'-]+){0,3}?)(?=\s+(?:means?|in|please|correctly)\b|\s*[?.!,]|\s*$)/i.exec(rest);
    if (between) [between[1], between[2]].forEach((w) => add(w ?? ''));
    else if (one) add(one[1] ?? '');
    else {
      const bare = rest.replace(/[?!.,，。？！]/g, ' ').trim();
      const parts = bare.split(/\s+(?:and|or|vs|versus)\s+/i);
      if (bare !== '' && parts.every((p) => wordCount(p) <= 2)) parts.forEach(add);
    }
  }
  return out.slice(0, WORDS_MAX);
}

function tierOf(text: string, previous: Tier | null): Tier | null {
  const step = HARDER.test(text) ? 1 : EASIER.test(text) ? -1 : 0;
  if (step !== 0) {
    // 沒說過難度時從中間算起。
    const at = TIERS.indexOf(previous ?? 'advanced') + step;
    return TIERS[Math.min(TIERS.length - 1, Math.max(0, at))] ?? null;
  }
  return TIER_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;
}

/** 看一句話；previous 是前面的對話累積的結果。 */
function parseOne(raw: string, previous: TeachIntent): TeachIntent {
  const text = raw.normalize('NFKC').slice(0, TEXT_MAX);
  let rest = text;
  const skills = new Set<AssistSkillCode>();
  for (const [codes, re] of SKILLS) {
    if (!re.test(rest)) continue;
    codes.forEach((c) => skills.add(c));
    rest = rest.replace(new RegExp(re.source, `${re.flags}g`), '，');
  }
  const toV = rest.search(TO_V) >= 0;
  const vIng = rest.search(V_ING) >= 0;
  if ((toV && vIng) || ((toV || vIng) && /[接加]/.test(rest))) skills.add('gp:infinitive_gerund');
  rest = rest.replace(TO_V, '，').replace(V_ING, '，');
  if (GRAMMAR.test(rest)) {
    if (![...skills].some((s) => s.startsWith('gp:'))) skills.add('tp:grammar');
    rest = rest.replace(new RegExp(GRAMMAR.source, 'gi'), '，');
  }
  let section: AssistSection | null = null;
  for (const [s, re] of SECTIONS) {
    if (!re.test(rest)) continue;
    section ??= s;
    rest = rest.replace(new RegExp(re.source, `${re.flags}g`), '，');
  }
  const noItems = NO_ITEMS.test(text);
  // 「這一題為什麼選 B」不是要新的一題。
  const asked = text.replace(new RegExp(THIS_ITEM, 'g'), '，').replace(HOW_MANY, '，');
  const question = !noItems && WANT_QUESTION.some((re) => re.test(asked));
  const words = targetWords(rest);
  const paper = paperOf(text);
  const tier = tierOf(asked, previous.tier);
  // 「頂標程度的閱讀題」：說了難度與大題，就是想要那樣的題目。只看對話裡能作答的大題：作文常常是「寫一段困難的經驗」。
  const described = !noItems && tier !== null && (TEACH_SECTIONS as readonly (string | null)[]).includes(section) && !WANT_EXPLAIN.test(text);
  const want = question || described ? 'question' : WANT_EXPLAIN.test(text) ? 'explain' : null;

  const topic = section !== null || skills.size > 0 || words.length > 0;
  if (!topic && FOLLOW_UP.test(asked) && (want !== null || tier !== null || paper.years.length > 0 || /^\s*繼續/.test(text))) {
    const inherits = previous.section !== null || previous.skills.length > 0 || previous.words.length > 0 || previous.years.length > 0;
    // 「太難了，換簡單的」沒有再說要題目，但前面就是在做題。
    const resumed = want ?? (previous.want === 'question' ? 'question' : null);
    return { ...previous, want: resumed, tier: tier ?? previous.tier, ...(paper.years.length > 0 ? paper : { no: null }), follow_up: inherits, no_items: noItems };
  }
  return { want, section, skills: [...skills], tier: tier ?? (question ? previous.tier : null), words, ...paper, follow_up: false, no_items: noItems };
}

/**
 * 看出學生要什麼。history 是這段對話先前的提問（舊到新）；「再來一題」「難一點」沿用前面的主題與難度。
 * 其他科目、或看不出和英文有關時回傳空的結果。weak＝這一則附了錯題次數（只有英文的），「讀書方法」裡說錯題就是英文。
 */
export function parseTeachIntent(text: string, history: TeachHistory, subject: ChatSubject, weak = false): TeachIntent {
  const related = (t: string): boolean => {
    if (ENGLISH_NAMED.test(t)) return true;
    if (OTHER_SUBJECT.test(t)) return false;
    return subject === 'english' || (subject === 'study' && (ENGLISH_ONLY_SECTION.test(t) || (weak && MISTAKES.test(t))));
  };
  let state = emptyIntent();
  for (const turn of history.slice(-HISTORY_MAX)) {
    if (!related(turn.text)) continue;
    const next = parseOne(turn.text, state);
    // 中間的閒聊、追問（沒有主題）不清掉前面的主題。
    if (next.section !== null || next.skills.length > 0 || next.words.length > 0 || next.no !== null || next.want === 'question') state = next;
    else if (next.tier !== null) state = { ...state, tier: next.tier };
  }
  // 其他科目的對話裡「再來一題」也要接得上剛才的英文題。
  if (!related(text) && !(subject !== 'english' && !OTHER_SUBJECT.test(text) && !isEmptyIntent(state) && FOLLOW_UP.test(text) && text.length <= 20)) return emptyIntent();
  const out = parseOne(text, state);
  const topic = out.section !== null || out.skills.length > 0 || out.words.length > 0 || out.no !== null;
  // 只有「為什麼」「我不懂」、沒有主題：沒有資料可以找。
  return topic || out.want === 'question' ? out : emptyIntent();
}
