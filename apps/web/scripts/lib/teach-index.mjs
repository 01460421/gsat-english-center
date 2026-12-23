// @ts-check
/**
 * 聊天教學的候選索引 teach/english.json（docs/design/chat-teaching.md §3）：歷屆試題與題庫裡可以在對話中當場作答的英文單選題。
 * 型別是 packages/shared/src/chat-teach.ts 的 TeachIndexFile；Worker 每次讀整份，所以鍵名短、題目文字不放進來。
 *
 * 收錄：詞彙、綜合測驗、閱讀的單選題，而且只靠文字就能作答。不收：
 *   - 例外計分的題目（送分、複選答案：scoring_exception 或 accepted_answers）、答案不在選項裡的題目；
 *   - 需要看圖、但圖沒有文字描述的題目（圖標了題號時只影響那一題，沒標題號時影響整組）；選項是圖、又沒有描述的題目；
 *   - 來源停用、過期或授權不含 ai_assist 的出版社題組（Worker 每次還會再查一次來源登記）。
 *
 * k 和作答紀錄的技能代碼同一個規則（bank-paper-skills.mjs 的 questionSkills，未正規化）。
 * w 是原形：第一個一定是這一題考的字（正確選項；閱讀的字義推測題是被問的那個字），後面是其他選項；片語整個放一筆。
 * 順序固定：歷屆照 exams/index.json 的順序，題庫照 uid@版本；同樣的輸入得到同樣的位元組。
 */
import { fileURLToPath } from 'node:url';
import { questionSkills } from './bank-paper-skills.mjs';

/** 這個檔案的路徑：build-data.mjs 把它算進資料版本雜湊。 */
export const TEACH_INDEX_SCRIPT = fileURLToPath(import.meta.url);
/** 輸出路徑（相對 public/data/）。 */
export const TEACH_INDEX_PATH = 'teach/english.json';
/** 檔案大小上限：Worker 每次要解析整份。 */
export const TEACH_INDEX_MAX_BYTES = 1_200_000;

/** 同 shared 的 TEACH_SECTIONS（.mjs 不能匯入 TS；真實資料的測試會比對）。 */
const SECTIONS = new Set(['vocabulary', 'cloze', 'reading']);
/** 片語最多幾個字才放進 w（更長的是子句，學生不會拿它來找題）。 */
const PHRASE_MAX_WORDS = 5;

/**
 * @typedef {Record<string, unknown>} JsonObject
 * @typedef {{ word: string, pos: readonly string[], variants?: readonly string[], forms?: Record<string, string> }} LemmaEntry
 * @typedef {{ r: string, s: 'vocabulary' | 'cloze' | 'reading', t: 'basic' | 'advanced' | 'top' | null, k: string[], w: string[], p: number | null, y: number | null, src?: string }} TeachEntry
 * @typedef {{ version: string, count: number, entries: TeachEntry[] }} TeachIndex
 * @typedef {(text: string, answerPos?: unknown) => string | null} Lemmatize
 */

/** @param {unknown} v @returns {v is JsonObject} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 題目標註的詞性 → 詞彙表的詞類。 @type {Record<string, string>} */
const LEXICON_POS = { noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', preposition: 'prep.', conjunction: 'conj.', pronoun: 'pron.' };

/** 屈折形式 → 詞類。 @type {Record<string, readonly string[]>} */
const FORM_POS = {
  plural: ['n.'],
  past: ['v.'],
  past_participle: ['v.'],
  present_participle: ['v.'],
  third_person: ['v.'],
  comparative: ['adj.', 'adv.'],
  superlative: ['adj.', 'adv.'],
};

/**
 * 用詞彙表做詞形還原。left、found、saw 這種「自己也是一個條目」的形式，依題目標註的詞性決定：
 * 詞性相符的條目優先，其次是詞性相符的屈折形式，都對不上時保留原字。
 * @param {Iterable<LemmaEntry>} entries
 * @returns {Lemmatize}
 */
export function makeLemmatizer(entries) {
  /** 條目的字 → 詞類。 @type {Map<string, Set<string>>} */
  const heads = new Map();
  /** 屈折形式 → 原形與詞類（先出現的優先）。 @type {Map<string, { lemma: string, pos: readonly string[] }[]>} */
  const forms = new Map();
  for (const e of entries) {
    const lemma = e.word.toLowerCase();
    for (const w of [lemma, ...(e.variants ?? []).map((v) => v.toLowerCase())]) {
      const pos = heads.get(w) ?? new Set();
      for (const p of e.pos) pos.add(p);
      heads.set(w, pos);
    }
    for (const [key, form] of Object.entries(e.forms ?? {})) {
      const f = form.toLowerCase();
      const list = forms.get(f) ?? [];
      list.push({ lemma, pos: FORM_POS[key] ?? [] });
      forms.set(f, list);
    }
  }
  /** @param {string} word @param {string | undefined} pos */
  const one = (word, pos) => {
    const head = heads.get(word);
    const inflected = forms.get(word) ?? [];
    if (head && (pos === undefined || head.has(pos))) return word;
    const same = inflected.find((f) => pos !== undefined && f.pos.includes(pos));
    if (same) return same.lemma;
    return head ? word : (inflected[0]?.lemma ?? word);
  };
  return (text, answerPos) => {
    const words = text
      .replace(/<[^>]*>/g, '')
      .replace(/’/g, "'")
      .toLowerCase()
      .replace(/^[^a-z]+|[^a-z]+$/g, '')
      .split(/\s+/)
      .filter((w) => w !== '');
    const first = words[0];
    if (first === undefined || words.length > PHRASE_MAX_WORDS || !words.every((w) => /^[a-z][a-z',.-]*$/.test(w))) return null;
    if (words.length === 1) return one(first, typeof answerPos === 'string' ? LEXICON_POS[answerPos] : undefined);
    // 片語只還原第一個字（taking care of → take care of）；第一個字自己是介系詞或形容詞時保留（interested in）。
    const verb = (forms.get(first) ?? []).find((f) => f.pos.includes('v.'));
    return [verb && !['prep.', 'adj.'].some((p) => heads.get(first)?.has(p)) ? verb.lemma : one(first, undefined), ...words.slice(1)].join(' ');
  };
}

/** 選項是圖（「［圖］…」）但沒有描述。 @param {string} text */
const emptyOption = (text) => text.replace(/^［圖］/, '').trim() === '';

/** 圖有沒有文字描述（描述或表格內容）。 @param {JsonObject} f */
const described = (f) => (typeof f.description === 'string' && f.description.trim() !== '') || (Array.isArray(f.rows) && f.rows.length > 0);

/**
 * 這一題能不能只靠文字在對話裡作答。
 * @param {JsonObject} group @param {JsonObject} q
 */
export function isTextAnswerable(group, q) {
  if (q.mode !== 'single_choice' || typeof q.answer !== 'string' || !isObject(q.options)) return false;
  if (q.scoring_exception || (Array.isArray(q.accepted_answers) && q.accepted_answers.length > 0)) return false;
  const options = Object.values(q.options);
  if (options.length < 2 || !Object.hasOwn(q.options, q.answer) || !options.every((o) => typeof o === 'string' && !emptyOption(o))) return false;
  const figures = Array.isArray(group.figures) ? group.figures.filter(isObject) : [];
  if (figures.some((f) => !described(f) && (f.question_no === null || f.question_no === undefined || f.question_no === q.no))) return false;
  const hasPassage = (typeof group.passage === 'string' && group.passage.trim() !== '') || (Array.isArray(group.passage_parts) && group.passage_parts.length > 0);
  return hasPassage || (typeof q.stem === 'string' && q.stem.trim() !== '');
}

/** @param {string} section @param {JsonObject} q @param {Lemmatize} lemma @returns {string[]} */
function wordsOf(section, q, lemma) {
  const tags = isObject(q.tags) ? q.tags : {};
  /** @type {(string | null)[]} */
  let words = [];
  if (section === 'reading') {
    if (tags.item_type === 'vocab_in_context' && isObject(q.refers_to) && typeof q.refers_to.text === 'string') words = [lemma(q.refers_to.text)];
  } else {
    const options = /** @type {Record<string, string>} */ (q.options);
    const answer = /** @type {string} */ (q.answer);
    const rest = Object.keys(options).filter((k) => k !== answer).sort();
    words = [answer, ...rest].map((k) => lemma(options[k] ?? '', tags.answer_pos));
    // 正確選項太長或不是英文時整題不放字：第一個字一定要是考的字。
    if (words[0] === null) words = [];
  }
  return [...new Set(words.filter((w) => w !== null))];
}

/**
 * 產生候選索引。
 * @param {{
 *   version?: string,
 *   exams: readonly JsonObject[],
 *   practice: readonly { uid: string, version: number, section_type: string, tier: string, group?: unknown, annotations?: unknown, skills?: unknown, source?: unknown }[],
 *   aiSources: ReadonlySet<string>,
 *   lexicon: Iterable<LemmaEntry>,
 * }} options
 *   exams：exams/{id}.json 的內容，依 exams/index.json 的順序；practice：bank/groups/* 的內容；
 *   aiSources：現在有效、授權包含 ai_assist 的出版社來源 id；lexicon：vocab/L*.json 的條目
 * @returns {TeachIndex}
 */
export function buildTeachIndex(options) {
  const lemma = makeLemmatizer(options.lexicon);
  /** @type {TeachEntry[]} */
  const entries = [];
  /** @param {string} ref @param {string} section @param {Omit<TeachEntry, 'r' | 's' | 'w'>} rest @param {JsonObject} q */
  const add = (ref, section, rest, q) => entries.push({ r: ref, s: /** @type {TeachEntry['s']} */ (section), t: rest.t, k: rest.k, w: wordsOf(section, q, lemma), p: rest.p, y: rest.y, ...(rest.src ? { src: rest.src } : {}) });
  /** @param {unknown} v @returns {JsonObject[]} */
  const list = (v) => (Array.isArray(v) ? v.filter(isObject) : []);

  for (const exam of options.exams) {
    for (const s of list(exam.sections)) {
      if (typeof s.type !== 'string' || !SECTIONS.has(s.type)) continue;
      for (const g of list(s.groups)) {
        for (const q of list(g.questions)) {
          if (!isTextAnswerable(g, q)) continue;
          const rate = isObject(q.stats) && typeof q.stats.correct_rate === 'number' ? Math.round(q.stats.correct_rate * 100) : null;
          const k = questionSkills({ uid: '', version: 0, section_type: s.type, tier: '' }, q);
          add(`exam:${String(exam.id)}#${String(q.no)}`, s.type, { t: null, k, p: rate, y: Number(exam.year) }, q);
        }
      }
    }
  }
  const practice = [...options.practice].sort((a, b) => (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : a.version - b.version));
  for (const file of practice) {
    if (!SECTIONS.has(file.section_type) || !isObject(file.group)) continue;
    const src = isObject(file.source) && typeof file.source.id === 'string' ? file.source.id : undefined;
    // 出版社題組一定要有來源；沒有來源或授權不含 AI 就不收（fail closed）。
    if ((file.uid.startsWith('pb.') || file.source !== undefined) && (src === undefined || !options.aiSources.has(src))) continue;
    for (const q of list(file.group.questions)) {
      if (!isTextAnswerable(file.group, q)) continue;
      add(`bank:${file.uid}@${file.version}#${String(q.no)}`, file.section_type, { t: /** @type {TeachEntry['t']} */ (file.tier), k: questionSkills(file, q), p: null, y: null, ...(src ? { src } : {}) }, q);
    }
  }
  return { version: options.version ?? '', count: entries.length, entries };
}
