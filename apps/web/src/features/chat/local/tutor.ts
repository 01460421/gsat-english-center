/**
 * 第一層：出題、單元說明、複習與計畫的入口（docs/design/tutor.md §6）。純函式，不連網、不用登入，答案都是站內寫好的題與說明。
 *
 * 兩種句子的規則不同：
 *   明說要題目（「出一題…」「考我…」）：聊天的 AI 只有英文題可以出，所以一定在這裡處理。找得到單元就出題，對到好幾個給按鈕，
 *   對不到就請學生從單元表選，不用掉 AI 次數。只有「出一題跟剛才一樣的」這種要看對話、或指定英文單字的才交給 AI。
 *   問觀念（「對數是什麼」）：整個詞要出現在單元名稱或名詞裡才處理，其他交給下一關，寧可漏掉也不搶答。
 */
import { TUTOR_SUBJECTS, type ChatSubject, type Tier, type TutorCatalog, type TutorRef, type TutorSubject, type TutorUnitRef } from '@gsat/shared';
import type { TutorTerms } from '../../../data/units';
import { entriesOf, entryOfRef, papersPath, topUnits, type UnitEntry } from '../../tutor/catalog';
import { practicePath, subjectPath, unitPath } from '../../tutor/paths';

/** 聊天頁開著時先載好的索引；還沒載好或沒有開放是 null，這一層就不處理。 */
export interface TutorIndex {
  catalog: TutorCatalog;
  terms: TutorTerms;
}
/** 上一題：「再來一題」「簡單一點」接著它。 */
export interface LastItem {
  unit: TutorUnitRef;
  subject: TutorSubject;
  tier: Tier;
  ref: TutorRef;
}
export interface TutorPlanContext {
  index: TutorIndex | null;
  /** 這段對話的最後一則是本機出的題。 */
  last: LastItem | null;
  /** 學測數學選過的分卷。 */
  track: 'ma' | 'mb' | null;
  /** 準備哪一個考試（家教設定）：「出一題物理」是學測自然還是分科物理。 */
  exam?: 'gsat' | 'ast' | null;
  /** 抽英文詞彙題用；測試給固定的。 */
  random?: () => number;
}

export interface TutorButton {
  label: string;
  /** 按了等於打這一句。 */
  say?: string;
  to?: string;
}
export type TutorPlan =
  | { kind: 'item'; unit: TutorUnitRef; subject: TutorSubject; tier: Tier; not: TutorRef | null }
  | { kind: 'choose'; text: string; buttons: TutorButton[] }
  | { kind: 'unit'; unit: TutorUnitRef; subject: TutorSubject; term: string | null; /** 對不到名詞時，學生打的那個詞：挑講到它的重點。 */ word?: string };

const TIERS: readonly Tier[] = ['basic', 'advanced', 'top'];
const clean = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/台/g, '臺').replace(/[\s?。.!~、,，:：「」『』]/gu, '');

interface Asked {
  subject: TutorSubject | 'math';
  /** 社會、自然裡的一科：單元代碼的開頭。 */
  group?: { prefix: string; label: string };
}
const group = (subject: TutorSubject, prefix: string, label: string): Asked => ({ subject, group: { prefix, label } });
/** 科目的說法；同一個位置時前面的先（「分科物理」要先於「物理」）。 */
const SUBJECT_WORDS: ReadonlyArray<readonly [RegExp, Asked, ast?: TutorSubject]> = [
  [/分科數學甲?|數學甲|數甲/, { subject: 'mj' }],
  [/分科數學乙|數學乙|數乙/, { subject: 'my' }],
  [/分科物理/, { subject: 'ph' }],
  [/分科化學/, { subject: 'ch' }],
  [/分科生物/, { subject: 'bi' }],
  [/數學a|數a/, { subject: 'ma' }],
  [/數學b|數b/, { subject: 'mb' }],
  [/數學/, { subject: 'math' }],
  [/英文|英語/, { subject: 'en' }],
  [/國綜|國文|國語文/, { subject: 'zh' }],
  [/社會科?/, { subject: 'so' }],
  [/自然科?/, { subject: 'ns' }],
  [/歷史科?/, group('so', 'his', '歷史')],
  [/地理科?/, group('so', 'geo', '地理')],
  [/公民(?:與社會)?科?/, group('so', 'civ', '公民')],
  [/物理科?/, group('ns', 'phy_', '物理'), 'ph'],
  [/化學科?/, group('ns', 'chem_', '化學'), 'ch'],
  [/生物科?/, group('ns', 'bio_', '生物'), 'bi'],
  [/地球科學|地科/, group('ns', 'earth_', '地球科學')],
];
/** 最前面的那個科目說法；沒有是 null。 */
function subjectIn(text: string, exam: TutorPlanContext['exam']): { asked: Asked; rest: string } | null {
  let best: { at: number; len: number; asked: Asked } | null = null;
  for (const [re, asked, ast] of SUBJECT_WORDS) {
    const m = re.exec(text);
    if (m && (best === null || m.index < best.at)) best = { at: m.index, len: m[0].length, asked: exam === 'ast' && ast ? { subject: ast } : asked };
  }
  return best && { asked: best.asked, rest: text.slice(0, best.at) + text.slice(best.at + best.len) };
}
/** 學生常用、但單元名稱裡沒有的說法 → 單元。只收意思確定的。 */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  log: ['ma/exp_log'],
  三角函數: ['ma/trig', 'mb/trig_periodic'],
  排列組合: ['ma/logic_count'],
  微積分: ['mj/derivative', 'mj/integral', 'my/poly_derivative'],
  虛擬語氣: ['en/comparison_subjunctive'],
  關代: ['en/clauses'],
  關係子句: ['en/clauses'],
  分詞構句: ['en/nonfinite'],
  文言文: ['zh/classical_unseen', 'zh/classical_core'],
  文言: ['zh/classical_unseen', 'zh/classical_core'],
  白話文: ['zh/prose_fiction', 'zh/info_text'],
  新詩: ['zh/poetry_modern'],
  詩詞: ['zh/poetry_classical'],
  古詩: ['zh/poetry_classical'],
  唐詩: ['zh/poetry_classical'],
  宋詞: ['zh/poetry_classical'],
  字音字形: ['zh/glyph_sound'],
  臺灣史: ['so/his05', 'so/his03', 'so/his02'],
  供給與需求: ['so/civ06'],
  供給需求: ['so/civ06'],
  地震: ['ns/earth_solid'],
  週期表: ['ns/chem_bond_periodic'],
  國寫: ['zw/analytic', 'zw/expressive'],
  作文: ['en/composition'],
  英文作文: ['en/composition'],
  翻譯: ['en/translation'],
  中譯英: ['en/translation'],
  等差數列: ['ma/sequence', 'mb/sequence'],
  等比數列: ['ma/sequence', 'mb/sequence'],
  牛頓: ['ns/phy_motion_force', 'ph/newton'],
  牛頓定律: ['ns/phy_motion_force', 'ph/newton'],
  月相: ['ns/earth_space'],
};
/** 這個說法指的單元；不在表上是空的。 */
export const aliasUnits = (text: string): readonly string[] => (Object.hasOwn(ALIASES, clean(text)) ? ALIASES[clean(text)]! : []);
/** 英文的題型 → 單元。 */
const ENGLISH_TYPES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/詞彙|字彙|單字/, ['context_meaning', 'collocation', 'word_forms']],
  [/綜合測驗|克漏字/, ['cloze']],
  [/文意選填/, ['word_bank']],
  [/篇章結構/, ['structure']],
  [/閱讀測驗|閱讀理解|閱讀/, ['reading_main', 'reading_detail']],
  [/混合題?/, ['mixed']],
  [/文法/, ['sentence', 'tense_voice', 'clauses', 'nonfinite', 'comparison_subjunctive']],
];
const TIER_WORDS: ReadonlyArray<readonly [RegExp, Tier]> = [
  [/最難|頂標|很難/, 'top'],
  [/進階|中等|難一點|比較難|難/, 'advanced'],
  [/基礎|簡單一點|簡單|容易/, 'basic'],
];
const TIER_SAY: Readonly<Record<Tier, string>> = { basic: '', advanced: '進階', top: '頂標' };
/** 「出一題」「給我一題」「再來一題」「我要做一題」。 */
const ASK = /^考考?我(?!一?題)|(?:再?(?:出|來|給|做|考)(?:我)?|再)(?:[一1]個?)?(?:題|道題)|(?:出|考)(?:[一1]?道)?題(?:給我|考我)|隨機[一1]題/;
const FILLER = /請|幫我|可以|可不可以|能不能|我想要?|我要|給我|讓我|做做看|練習|練|做|寫|考我|看看|一下|題目|題|隨便|隨機|學測|的|吧|嗎|嘛|啦|喔|好嗎|來|一|1|個|道|關於|有關/g;

const SUBJECT_OF: Partial<Record<ChatSubject, TutorSubject | 'math'>> = { english: 'en', chinese: 'zh', math: 'math', social: 'so', science: 'ns' };
const SUBJECT_LINK: Readonly<Record<TutorSubject | 'math', string>> = { ...(Object.fromEntries(Object.entries(TUTOR_SUBJECTS).map(([k, v]) => [k, v.label])) as Record<TutorSubject, string>), math: '數學' };

const hasItems = (e: UnitEntry): boolean => e.unit.ready && e.unit.bank.some((n) => n > 0);
/** 有這個難度的題就用它，沒有就用最接近的。 */
function tierFor(e: UnitEntry, want: Tier): Tier {
  const at = TIERS.indexOf(want);
  const near = [at, at - 1, at + 1, at - 2, at + 2].find((i) => (e.unit.bank[i] ?? 0) > 0);
  return near === undefined ? want : TIERS[near]!;
}

interface Hit {
  entry: UnitEntry;
  term: string | null;
  score: number;
}
const partsOf = (name: string): string[] => name.split(/[、：:與和及的，,（）()／/]/).map(clean).filter((p) => p.length >= 2);
/** 太常見、單獨出現時不知道在問哪一個單元的字。 */
const VAGUE = /^(?:重點|題目|答案|意思|公式|定義|方法|技巧|觀念|單元|應用|規則|文章|作者|主旨|標題|語氣|內容|作用|關係|性質|結構|構造|特色|原因|影響|比較|判讀|分析|計算|實驗|選項|句子|文意|段落|單字|文法|社會|科學|歷史|地理|公民|物理|化學|生物|數學|英文|國文|自然)$/;

/**
 * 這個詞在哪些單元裡，最像的在前面。分數的十位數是像的程度：
 * 100 名稱、名詞或技能完全一樣，或是上面的別名；90 名稱裡的一段（「指數與對數」的「對數」）；80 名詞裡的一段；70 名稱包含它；50 名詞包含它；40 技能包含它；
 * 個位數只在一樣像時分先後：目前的科目 +5、準備的考試 +3。
 */
export function findUnits(index: TutorIndex, text: string, o: { subject?: TutorSubject | 'math' | null; prefer?: TutorSubject | 'math' | null; track: 'ma' | 'mb' | null; exam?: TutorPlanContext['exam']; skills?: boolean }): Hit[] {
  const q = clean(text);
  if (q.length < 2) return [];
  const alias = aliasUnits(q);
  const vague = VAGUE.test(q);
  const fits = (s: TutorSubject, want: TutorSubject | 'math'): boolean => (want === 'math' ? s === 'ma' || s === 'mb' : s === want);
  const out: Hit[] = [];
  for (const [key, [name, skills, words]] of Object.entries(index.terms.units)) {
    const [s, unit] = key.split('/') as [TutorSubject, string];
    const entry = entryOfRef(index.catalog, { subject: s, unit }, o.track);
    if (!entry?.unit.ready) continue;
    // 選過數A 或數B 的，不列另一份才有的單元。
    if (o.track !== null && (entry.subject === 'ma' || entry.subject === 'mb') && entry.subject !== o.track) continue;
    const term = words.find((w) => clean(w) === q || clean(w.replace(/[（(].*?[)）]/g, '')) === q) ?? null;
    const near = term ?? (vague ? null : (words.find((w) => partsOf(w).includes(q)) ?? words.find((w) => clean(w).includes(q)) ?? null));
    const like =
      clean(name) === q || term !== null || alias.includes(key) || skills.some((k) => clean(k) === q) ? 100
      : vague ? 0
      : partsOf(name).includes(q) ? 90
      : near !== null && partsOf(near).includes(q) ? 80
      : clean(name).includes(q) ? 70
      : near !== null ? 50
      : o.skills !== false && skills.some((k) => clean(k).includes(q)) ? 40
      : 0;
    if (like === 0) continue;
    const bonus = (o.prefer && fits(entry.subject, o.prefer) ? 5 : 0) + (TUTOR_SUBJECTS[entry.subject].exam === (o.exam ?? 'gsat') ? 3 : 0);
    out.push({ entry, term: like === 100 || like === 80 || like === 50 ? near : null, score: like + bonus });
  }
  out.sort((a, b) => b.score - a.score || b.entry.unit.exam_count - a.entry.unit.exam_count);
  const wanted = o.subject ? out.filter((h) => fits(h.entry.subject, o.subject!)) : [];
  return wanted.length > 0 ? wanted : out;
}
/** 一樣像的最多三個；第一名明顯比較像就只有它。 */
const best = (hits: readonly Hit[]): Hit[] => hits.filter((h) => h.score === hits[0]!.score).slice(0, 3);
const nameOf = (e: UnitEntry): string => `${TUTOR_SUBJECTS[e.subject].label}・${e.unit.name}`;

const itemPlan = (e: UnitEntry, want: Tier, not: TutorRef | null = null): TutorPlan => ({ kind: 'item', unit: e.ref, subject: e.subject, tier: tierFor(e, want), not });

/** 要看對話內容、或指定英文單字的：交給 AI（它看得到對話，也有依單字找題的索引）。 */
const NEEDS_CONTEXT = /這[一1]?[題篇段句]|那[一1]?題|剛才|剛剛|上面|上一|前面|一樣|類似|同樣|像|[a-z]{3,}/;
/** 「為什麼會出一題這種的」「出一題要多久」：在問事情，不是要題目。 */
const ASKS_ABOUT = /為什麼|為何|怎麼|如何|多久|重點|方向|範圍|幾[題分]|什麼時候|哪/;

function planItem(text: string, chat: ChatSubject, c: TutorPlanContext, index: TutorIndex): TutorPlan | null {
  const q = clean(text);
  const last = c.last;
  const lastEntry = last && entryOfRef(index.catalog, last.unit, last.subject);
  if (last && lastEntry && hasItems(lastEntry)) {
    const at = TIERS.indexOf(last.tier);
    if (/^(?:再|來個?|給我)?(?:來|出)?[一1]?(?:題|個)?(?:再)?(?:簡單|容易)[一1]?點(?:的|的題目?)?$|^太難了?$/.test(q)) return itemPlan(lastEntry, TIERS[Math.max(0, at - 1)]!, last.ref);
    if (/^(?:再|來個?|給我)?(?:來|出)?[一1]?(?:題|個)?(?:再)?難[一1]?點(?:的|的題目?)?$|^太簡單了?$/.test(q)) return itemPlan(lastEntry, TIERS[Math.min(2, at + 1)]!, last.ref);
    if (/^(?:再(?:來|出|給我|做)?[一1]題|下[一1]題|還要|再[一1]個|類似的題目?)$/.test(q)) return itemPlan(lastEntry, last.tier, last.ref);
  }
  if (!ASK.test(q) || q.length > 30) return null;
  let rest = q.replace(ASK, '');
  if (ASKS_ABOUT.test(rest)) return null;
  // 說了年度就是要考卷上的那一題：給歷屆試題的頁，不假裝有題目卡。
  const year = /(?:民國)?1[01]\d年?(?:學測|分科)?/.test(rest);
  const topicOf = (t: string): string => t.replace(/^(?:請|幫我|可以|我想要?|我要|關於|有關|跟|和|與|的)+|(?:有關|相關)?(?:的?(?:題目?|單元|考題|觀念)|的|嗎|吧|好嗎)+$/g, '');
  const prefer = SUBJECT_OF[chat] ?? null;
  const find = (t: string, subject: TutorSubject | 'math' | null): Hit[] => findUnits(index, t, { subject, prefer, track: c.track, exam: c.exam });
  /** 完全對得上名稱、名詞的先試，免得「化學鍵與週期表」「地球歷史」被當成科目名稱拆開。 */
  const exact = (t: string, subject: TutorSubject | 'math' | null): Hit[] => find(topicOf(t), subject).filter((h) => h.score >= 90);

  let asked: Asked | null = null;
  let tier: Tier = 'basic';
  let hits = year ? [] : exact(rest, null);
  if (hits.length === 0) {
    const named = subjectIn(rest, c.exam);
    if (named) {
      asked = named.asked;
      rest = named.rest;
      // 「社會科的歷史」：後面那個才是要的。
      const inner = asked.group ? null : subjectIn(rest, 'gsat');
      if (inner?.asked.group && inner.asked.subject === asked.subject && exact(rest, asked.subject).length === 0) ({ asked, rest } = inner);
      if (!year) hits = exact(rest, asked.subject);
    }
  }
  if (hits.length === 0) {
    for (const [re, t] of TIER_WORDS) {
      if (!re.test(rest)) continue;
      tier = t;
      rest = rest.replace(re, '');
      break;
    }
    if (!year) hits = exact(rest, asked?.subject ?? null);
  }
  let units: readonly string[] | null = null;
  if (hits.length === 0 && (asked === null || asked.subject === 'en')) {
    for (const [re, codes] of ENGLISH_TYPES) {
      if (!re.test(rest)) continue;
      units = codes;
      asked = { subject: 'en' };
      rest = rest.replace(re, '');
      break;
    }
  }
  const main = asked?.subject ?? prefer ?? 'en';
  if (year) {
    const to = papersPath(main === 'math' ? (c.track ?? 'ma') : main);
    return { kind: 'choose', text: '指定年度的題目在歷屆試題裡，可以看原題和答案。', buttons: [{ label: to ? `看${SUBJECT_LINK[main]}歷屆試題` : '看單元複習', to: to ?? subjectPath(main === 'math' ? 'ma' : main) }] };
  }
  const topic = topicOf(rest);
  const unknown = rest.replace(FILLER, '') !== '';
  if (hits.length === 0 && unknown && NEEDS_CONTEXT.test(rest)) return null;
  if (hits.length === 0 && units === null && topic.replace(FILLER, '') !== '') hits = find(topic, asked?.subject ?? null);
  if (hits.length > 0) {
    const same = best(hits);
    const doable = same.filter((h) => hasItems(h.entry));
    // 翻譯、作文、國寫是自己寫、自己對照的，沒有可以當場對答案的題目卡。
    if (doable.length === 0) return { kind: 'choose', text: '這種題要自己動筆，在單元的「寫一寫」有題目和對照的重點。', buttons: same.map((h) => ({ label: nameOf(h.entry), to: practicePath(h.entry.subject, h.entry.unit.code, 'write=1') })) };
    if (doable.length === 1) return itemPlan(doable[0]!.entry, tier);
    return { kind: 'choose', text: '有幾個單元都有，要練哪一個？', buttons: doable.map((h) => ({ label: nameOf(h.entry), say: `出一題${TIER_SAY[tier]}${TUTOR_SUBJECTS[h.entry.subject].label}${h.entry.unit.name}` })) };
  }
  const lost = unknown && units === null ? '站內沒有完全符合的單元。' : '';

  if (main === 'math' && c.track === null) {
    return { kind: 'choose', text: `${lost}數學A 還是數學B？`, buttons: (['ma', 'mb'] as const).map((s) => ({ label: TUTOR_SUBJECTS[s].label, say: `出一題${TUTOR_SUBJECTS[s].label}` })) };
  }
  // 沒說科目、也對不到單元：不猜是哪一科。
  if (lost !== '' && asked === null) return { kind: 'choose', text: `${lost}從單元表選一個，就能出題。`, buttons: [{ label: '看全部單元', to: subjectPath(main === 'math' ? c.track! : main) }] };
  const code = main === 'math' ? c.track! : main;
  const within = asked?.group ?? null;
  const entries = entriesOf(index.catalog, code).filter((e) => hasItems(e) && (within === null || e.unit.code.startsWith(within.prefix)));
  if (code === 'en' && lost === '') {
    const codes = units ?? ['context_meaning', 'collocation', 'word_forms'];
    const list = entries.filter((e) => codes.includes(e.unit.code));
    const one = list[Math.floor((c.random ?? Math.random)() * list.length)];
    if (one) return itemPlan(one, tier);
  }
  const top = topUnits(entries, 4);
  const label = within?.label ?? TUTOR_SUBJECTS[code].label;
  const all = { label: '看全部單元', to: subjectPath(code) };
  if (top.length === 0) return { kind: 'choose', text: `${label}現在沒有可以馬上出的題，可以先看單元。`, buttons: [all] };
  return { kind: 'choose', text: `${lost}${label}要練哪一個單元？`, buttons: [...top.map((e) => ({ label: e.unit.name, say: `出一題${TIER_SAY[tier]}${TUTOR_SUBJECTS[code].label}${e.unit.name}` })), all] };
}

const EXPLAIN = /^(?:請問|什麼是|何謂)?(.+?)(?:是什麼意思|是什麼|的公式是什麼|的公式|公式|怎麼用|什麼意思|的意思|的定義)?$/;

function planUnit(text: string, chat: ChatSubject, c: TutorPlanContext, index: TutorIndex): TutorPlan | null {
  const q = clean(text);
  if (q.length > 24) return null;
  const find = (t: string, atLeast: number): Hit[] => findUnits(index, t, { prefer: SUBJECT_OF[chat] ?? null, track: c.track, exam: c.exam, skills: false }).filter((h) => h.score >= atLeast);
  const word = EXPLAIN.exec(q)?.[1] ?? '';
  // 只打一個詞、沒有問句：整段對得上，或夠長的詞才算。
  const bare = word === q;
  const hits = [find(q, bare && q.length < 4 ? 90 : 50), bare ? [] : find(word, 50)].find((h) => h.length > 0);
  if (!hits) return null;
  const same = best(hits);
  if (same.length === 1) return { kind: 'unit', unit: same[0]!.entry.ref, subject: same[0]!.entry.subject, term: same[0]!.term, word };
  return { kind: 'choose', text: '這個在幾個單元都有，要看哪一個？', buttons: same.map((h) => ({ label: nameOf(h.entry), to: unitPath(h.entry.subject, h.entry.unit.code) })) };
}

/** 上課還沒開放、AI 也不能用時：講到哪一個單元就給那一頁，不出題（docs/design/one-study.md §4.6）。 */
export function planUnitPage(text: string, chat: ChatSubject, c: TutorPlanContext): TutorPlan | null {
  const plan = c.index && planUnit(text, chat, c, c.index);
  if (plan?.kind !== 'unit') return plan;
  const entry = entryOfRef(c.index!.catalog, plan.unit, plan.subject);
  return entry && { kind: 'choose', text: '這個單元的重點和練習在這裡。', buttons: [{ label: nameOf(entry), to: unitPath(entry.subject, entry.unit.code) }] };
}

/** 明說要題目：索引沒載好也不該交給 AI。 */
export const asksForItem = (text: string): boolean => {
  const q = clean(text);
  return q.length <= 30 && ASK.test(q) && !ASKS_ABOUT.test(q) && !NEEDS_CONTEXT.test(q);
};

export function planTutor(text: string, chat: ChatSubject, c: TutorPlanContext): TutorPlan | null {
  if (c.index === null) return null;
  return planItem(text, chat, c, c.index) ?? planUnit(text, chat, c, c.index);
}
