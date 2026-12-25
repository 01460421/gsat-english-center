// @ts-check
/**
 * 單元的題庫、英文轉題、提示檢查、名詞索引與「先要會」（docs/design/one-study.md §5.3）。輸出檔案由 units-data.mjs 負責，這裡只有轉換用的函式。
 *
 * 規則（批改格式、提示有沒有洩漏答案、題目代號）只用 packages/shared/src/tutor-items.ts，這裡不另寫一份（shared-rules.mjs）。
 * 英文由題庫練習已發布的本站題組轉，只收 ai. 開頭的（出版社授權題會到期，不進單元檔）；有 bank-src 的單元再接上起步短題（只有基礎，不取代轉來的題）。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SHARED_RULES_INPUTS, rules } from './shared-rules.mjs';
import { jsonProblem } from './json-error.mjs';

export const TUTOR_DATA_INPUTS = [fileURLToPath(import.meta.url), ...SHARED_RULES_INPUTS];
/** 單元內容有問題（units-data.mjs 也用這一個）。 */
export class UnitsDataError extends Error {}

/** 英文每單元每級最多幾題、同一篇最多幾題。 */
const EN_PER_TIER = 16;
const EN_PER_GROUP = 3;
export const UNIT_TIERS = /** @type {const} */ (['basic', 'advanced', 'top']);

/**
 * @typedef {any} Json
 * @typedef {import('../../../../packages/shared/src/tutor-items').TutorItem} TutorItem
 * @typedef {import('../../../../packages/shared/src/tutor-items').TutorSubject} TutorSubject
 * @typedef {import('../../../../packages/shared/src/tutor-items').TutorFigure} TutorFigure
 * @typedef {import('../../../../packages/shared/src/tutor-items').TutorTable} TutorTable
 * @typedef {{ issues: string[] }} Log 有問題而沒有輸出的東西
 * @typedef {{ take: (raw: Json, at: string, log: Log) => TutorFigure | null }} FigureTaker
 * @typedef {{ ref: string, layer: number, why: string[], hint: string }} HintTodo
 */

/** @param {unknown} ok @param {string} message @returns {asserts ok} */
export function check(ok, message) {
  if (!ok) throw new UnitsDataError(message);
}
/** @param {string} file @returns {Json} */
export const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new UnitsDataError(`${file} 讀不到或不是 JSON：${jsonProblem(err)}`);
  }
};
/** @param {string} s */
const sha = (s) => createHash('sha256').update(s).digest('hex');
/** @param {unknown} v */
export const text = (v) => (typeof v === 'string' ? v.trim() : '');
/** 題目內容的雜湊：題幹、選項、答案改過就不同（提示與說明改了不算）。 @param {Pick<TutorItem, 'passage' | 'stem' | 'options' | 'answer' | 'template'>} it */
export const itemRev = (it) => sha(JSON.stringify([it.passage, it.stem, it.options, it.answer, it.template ?? null])).slice(0, 8);

/** 表格：沒有欄名列時 head 是空陣列。原始檔可以用 head，也可以用 header_rows 說第一列是欄名。 @param {Json} t @returns {TutorTable | null} */
export function outTable(t) {
  if (!t || !Array.isArray(t.rows)) return null;
  const rows = t.rows.map((/** @type {Json} */ r) => (Array.isArray(r) ? r : []).map(String));
  const head = (Array.isArray(t.head) ? t.head : []).map(String);
  const first = head.length === 0 && Number(t.header_rows ?? 0) > 0;
  return {
    head: first ? (rows[0] ?? []) : head,
    rows: first ? rows.slice(1) : rows,
    ...(text(t.caption) ? { caption: text(t.caption) } : {}),
    ...(text(t.source) ? { source: text(t.source) } : {}),
  };
}

const MODES = /** @type {const} */ ({ single: 'single', multi: 'multi', fill: 'cells', short: 'short', constructed: 'self' });

/**
 * 選項說明在第一次答錯時就會出現：直接寫出數字答案的（「…＝20」）畫面不會給，這裡列進待改清單（layer 0）。提示裡有數字答案的也列出來，
 * 但因為誤報多，不自動拿掉。
 * @param {TutorItem} it @param {HintTodo[]} todo
 */
function listNumbers(it, todo) {
  if (it.mode === 'self') return;
  for (const [k, note] of Object.entries(it.option_notes)) {
    if (it.mode === 'single' && k !== it.answer && rules.statesNumber(note, it)) todo.push({ ref: it.ref, layer: 0, why: ['states_number'], hint: `(${k}) ${note}` });
  }
}

/** 提示文字的雜湊（data/subjects/hint-review.json 用）：提示改一個字就不同，人看過的結論跟著失效。 @param {string} hint */
export const hintSha = (hint) => sha(hint.trim()).slice(0, 16);

/**
 * 人看過的提示（data/subjects/hint-review.json），一筆是「題目代號＋第幾層＋提示文字的雜湊」：
 *   ok    自動檢查誤抓的，照樣發布
 *   leak  自動檢查抓不到、但人看過會說出答案的，這一層與更深的不發布
 * 三樣都要對得上才算；提示改過就回到自動檢查，並在 stale 列出來請人重看。
 */
export class HintReview {
  /** @param {string} file @param {(f: string) => string} relative */
  constructor(file, relative) {
    /** @type {Map<string, { sha: string, verdict: 'ok' | 'leak' }>} */
    this.entries = new Map();
    /** @type {Set<string>} */
    this.stale = new Set();
    /** @type {Set<string>} */
    this.cleared = new Set();
    if (!existsSync(file)) return;
    const raw = readJson(file);
    const at = relative(file);
    check(raw.schema === 'gsat-hint-review/v1' && Array.isArray(raw.entries), `${at}：schema 不對或沒有 entries`);
    for (const e of raw.entries) {
      const where = `${at} 的 ${String(e?.ref)} 第 ${String(e?.layer)} 層`;
      check(rules.isTutorRef(e.ref) && [1, 2, 3].includes(e.layer), `${where}：代號或層數不對`);
      check(/^[0-9a-f]{16}$/.test(e.sha), `${where}：sha 不對`);
      check(e.verdict === 'ok' || e.verdict === 'leak', `${where}：verdict 只能是 ok 或 leak`);
      check(text(e.why) !== '', `${where}：沒有寫理由`);
      const key = `${e.ref} ${e.layer}`;
      check(!this.entries.has(key), `${where}：重複`);
      this.entries.set(key, { sha: e.sha, verdict: e.verdict });
    }
  }
  /** @param {string} ref @param {number} layer @param {string} hint @returns {'ok' | 'leak' | null} */
  verdict(ref, layer, hint) {
    const key = `${ref} ${layer}`;
    const e = this.entries.get(key);
    if (!e) return null;
    if (e.sha === hintSha(hint)) return e.verdict;
    this.stale.add(key);
    return null;
  }
}

/** 洩漏的提示拿掉（和更深的），記進待改清單。 @param {TutorItem} it @param {HintTodo[]} todo @param {HintReview} review */
export function withSafeHints(it, todo, review) {
  const hints = it.hints.map(text).filter(Boolean).slice(0, 3);
  hints.forEach((h, i) => {
    const seen = review.verdict(it.ref, i + 1, h);
    /** @type {string[]} */
    const why = rules.tutorHintLeaks(h, it);
    if (why.length === 0 && rules.statesNumber(h, it)) why.push('states_number');
    if (seen === 'leak') why.unshift('reviewed_leak');
    if (seen === 'ok' && why.length > 0) review.cleared.add(`${it.ref} ${i + 1}`);
    else if (why.length > 0) todo.push({ ref: it.ref, layer: i + 1, why, hint: h });
  });
  listNumbers(it, todo);
  return { ...it, hints: it.mode === 'self' ? hints : rules.safeHints(hints, it, (h, layer) => review.verdict(it.ref, layer, h)) };
}

/**
 * bank-src 的一題；有問題就丟出錯誤，由 bankOf 記下來、不輸出那一題。
 * @param {Json} i @param {Json} g @param {TutorSubject} subject @param {string} unit @param {ReadonlySet<string> | null} skills 單元複習列的技能
 */
function itemOf(i, g, subject, unit, skills) {
  const mode = MODES[/** @type {keyof typeof MODES} */ (i.type)];
  check(mode !== undefined, `不認得的題型 ${i.type}`);
  check(text(i.stem) !== '', '沒有題目');
  const ref = rules.unitItemRef({ subject, unit }, g.key, i.no);
  check(rules.parseTutorRef(ref) !== null, '代號不對');
  const options = Object.entries(i.options ?? {}).map(([key, t]) => ({ key, text: String(t) }));
  const answer =
    mode === 'cells' ? i.fill?.cells?.map((/** @type {unknown} */ c) => String(c).replace('−', '-'))
    : mode === 'short' ? i.accepted
    : mode === 'self' ? [i.model_answer, ...(i.self_check ?? [])]
    : i.answer;
  if (mode === 'cells') {
    check(Array.isArray(answer) && (text(i.fill?.template).match(/\\square/g) ?? []).length === answer.length, '選填的格數和答案對不上');
    check(answer.every((/** @type {string} */ c) => /^(?:[0-9]|-|±)$/.test(c)), '選填的格子只能是 0–9、−、±');
  }
  check(typeof answer === 'string' ? text(answer) !== '' : Array.isArray(answer) && answer.length > 0 && answer.every((a) => text(a) !== ''), '沒有答案');
  const keys = options.map((o) => o.key);
  if (mode === 'single') check(typeof answer === 'string', '單選題只能有一個答案');
  if (mode === 'multi') check(Array.isArray(answer), '多選題的答案要是陣列');
  if (mode === 'single' || mode === 'multi') check(keys.length >= 2 && [answer].flat().every((a) => keys.includes(a)), '答案不在選項裡');
  check(Array.isArray(i.skills) && i.skills.length > 0, '沒有技能');
  const lost = i.skills.filter((/** @type {string} */ s) => skills && !skills.has(s));
  check(lost.length === 0, `題目用了單元複習沒有的技能 ${lost.join('、')}`);
  return {
    ref, rev: '', unit: { subject, unit }, mode, tier: g.tier, skills: i.skills,
    group: g.stem || g.items.length > 1 ? `${unit}.${g.key}` : null,
    passage: g.stem ? String(g.stem) : null, stem: String(i.stem), options,
    ...(mode === 'cells' ? { template: text(i.fill.template) } : {}),
    answer, hints: i.hints ?? [], steps: i.steps ?? [], option_notes: i.option_notes ?? {}, mistake: text(i.mistake) || null,
  };
}

/**
 * bank-src/{單元}.json → TutorItem[]。有問題的題、圖不輸出，記進 log（標成寫完的單元有任何一筆就建置失敗，見 units-data.mjs）。
 * @param {Json} raw @param {TutorSubject} subject @param {string} unit
 * @param {{ figs: FigureTaker, log: Log, todo: HintTodo[], review: HintReview, skills: ReadonlySet<string> | null }} o
 * @returns {TutorItem[]}
 */
export function bankOf(raw, subject, unit, { figs, log, todo, review, skills }) {
  const at = `${subject}/${unit} 題庫`;
  if (raw?.schema !== 'gsat-bank-src/v1' || raw.subject !== subject || raw.unit !== unit || !Array.isArray(raw.groups)) {
    log.issues.push(`${at}：schema、科目或單元不對`);
    return [];
  }
  /** @type {Set<string>} */
  const keys = new Set();
  /** @type {TutorItem[]} */
  const out = [];
  for (const g of raw.groups) {
    const where = `${at} ${g.key}`;
    if (!UNIT_TIERS.includes(g.tier) || keys.has(g.key)) {
      log.issues.push(`${where}：代號重複或難度不對`);
      continue;
    }
    keys.add(g.key);
    const figures = (g.figures ?? []).flatMap((/** @type {Json} */ f) => figs.take(f, where, log) ?? []);
    const tables = (g.tables ?? []).flatMap((/** @type {Json} */ t) => outTable(t) ?? []);
    const numbers = new Set();
    for (const i of g.items ?? []) {
      try {
        check(!numbers.has(i.no), '題號重複');
        numbers.add(i.no);
        const it = { ...itemOf(i, g, subject, unit, skills), figures, tables };
        out.push(withSafeHints({ ...it, rev: itemRev(it) }, todo, review));
      } catch (err) {
        if (!(err instanceof UnitsDataError)) throw err;
        log.issues.push(`${where}#${i?.no}：${err.message}`);
      }
    }
  }
  return out;
}

// ───────────────────────── 英文：由本站題庫轉 ─────────────────────────

/** 一題的標籤，給 unit-map.json 的規則比對。 @param {string} section @param {Json} q @param {Json} e */
export function englishTags(section, q, e) {
  const t = q.tags ?? {};
  return {
    set: new Set([section, `mode:${q.mode}`, `tp:${t.test_point}`, `gp:${t.grammar_point}`, `it:${t.item_type}`, `fn:${t.answer_function}`, `pos:${t.answer_pos ?? e.blank_pos}`, `clue:${e.clue_type ?? t.clue}`, `sense:${e.sense}`, `tf:${e.transform}`]),
    key: String(t.key_phrase ?? ''),
  };
}
/** 'cloze & gp:tense & !tf:none'；key: 比對關鍵片語的文字；* 一律成立。 @param {string} rule @param {ReturnType<typeof englishTags>} tags */
export function matchesRule(rule, tags) {
  return rule.split(' & ').every((part) => {
    const not = part.startsWith('!');
    const p = not ? part.slice(1) : part;
    const hit = p === '*' || (p.startsWith('key:') ? tags.key.includes(p.slice(4)) : tags.set.has(p));
    return hit !== not;
  });
}
/** 多篇選文的小標：標題自己已經寫了「Text A: …」就不再加一次。 @param {Json} p */
export function partTitle(p) {
  const name = `Text ${p.label}`;
  const title = text(p.title);
  return title === '' ? name : new RegExp(`^${name}\\b`, 'i').test(title) ? title : `${name}: ${title}`;
}
/** @param {Json} g */
function englishPassage(g) {
  const parts = (g.passage_parts ?? []).map((/** @type {Json} */ p) => `<b>${partTitle(p)}</b>\n${p.text}`);
  return [g.passage, ...parts].filter(Boolean).join('\n\n') || null;
}

/** 英文題裡的 $ 都是金額，不是公式：寫成 \\$，兩個金額中間的文字才不會被排成數學式。 @param {string} s */
const plainDollar = (s) => s.replace(/(?<!\\)\$/g, '\\$');
/** 只改要顯示的文字；answer 是批改用的，不動。 @param {TutorItem} it @returns {TutorItem} */
function escapeDollars(it) {
  const list = (/** @type {readonly string[]} */ v) => v.map(plainDollar);
  return {
    ...it, passage: it.passage && plainDollar(it.passage), stem: plainDollar(it.stem), options: it.options.map((o) => ({ ...o, text: plainDollar(o.text) })),
    hints: list(it.hints), steps: list(it.steps), option_notes: Object.fromEntries(Object.entries(it.option_notes).map(([k, v]) => [k, plainDollar(v)])),
  };
}

/**
 * 本站題組的一題 → TutorItem；收不了的回 null（要看圖的、要人工批改的簡答）。
 * @param {Json} file @param {Json} q @param {string} unit @param {string} skill @returns {TutorItem | null}
 */
export function englishItem(file, q, unit, skill) {
  const g = file.group;
  const e = file.annotations?.explanations?.items?.[String(q.label ?? q.no)] ?? {};
  if ((g.figures ?? []).length > 0) return null;
  const mode = q.mode === 'single_choice' || q.mode === 'bank_choice' ? 'single' : q.mode === 'multi_select' ? 'multi' : q.mode === 'fill_in_blank' ? 'short' : null;
  if (mode === null) return null;
  const options = Object.entries(q.options ?? (q.mode === 'bank_choice' ? g.options_bank : null) ?? {}).map(([key, t]) => ({ key, text: String(t) }));
  const answer = mode === 'short' ? (q.accepted_answers ?? [q.answer]) : q.answer;
  if (mode !== 'short' && (options.length < 2 || ![answer].flat().every((/** @type {string} */ a) => options.some((o) => o.key === a)))) return null;
  const passage = englishPassage(g);
  const blank = `第 (${q.label ?? q.no}) 格`;
  const stem = text(q.stem)
    ? mode === 'short' ? `${q.stem}\n這一題只填${blank}。` : String(q.stem)
    : file.section_type === 'structure' ? `${blank}要放哪一句？` : `${blank}要填哪一個？`;
  const why = text(e.explanation_zh);
  /** @type {Record<string, any>} */
  const mistakes = {};
  for (const [k, code] of Object.entries(e.option_codes ?? {})) {
    const kind = rules.mistakeOfTrap(/** @type {string} */ (code));
    if (kind) mistakes[k] = kind;
  }
  const right = [answer].flat();
  const base = escapeDollars({
    ref: `bank:${file.uid}@${file.version}#${q.no}`, rev: '', unit: { subject: /** @type {TutorSubject} */ ('en'), unit }, mode: /** @type {TutorItem['mode']} */ (mode),
    section: file.section_type, tier: file.tier, skills: [skill], group: passage ? `${file.uid}@${file.version}` : null, passage, stem, figures: [], tables: [], options, answer,
    hints: e.hints ?? [], steps: [why, text(e.strategy_zh)].filter(Boolean),
    option_notes: { ...(e.option_notes_zh ?? {}), ...(mode === 'single' && why ? { [right[0]]: why } : {}) },
    mistake: null, ...(Object.keys(mistakes).length > 0 ? { option_mistakes: mistakes } : {}),
  });
  return { ...base, rev: itemRev(base) };
}

/** @param {string} unit @param {Json} rule @param {readonly Json[]} practice @param {HintTodo[]} todo @param {HintReview} review @returns {TutorItem[]} */
export function englishBank(unit, rule, practice, todo, review) {
  /** @type {TutorItem[]} */
  const out = [];
  for (const tier of UNIT_TIERS) {
    // 固定種子：同一批題庫永遠挑到同一批題，題庫加題時只有少數會換。
    const files = practice.filter((f) => f.tier === tier && f.uid.startsWith('ai.')).sort((a, b) => sha(`${unit} ${a.uid}`).localeCompare(sha(`${unit} ${b.uid}`)));
    /** @type {TutorItem[][]} */
    const byFile = [];
    for (const f of files) {
      /** @type {TutorItem[]} */
      const list = [];
      for (const q of f.group.questions) {
        const tags = englishTags(f.section_type, q, f.annotations?.explanations?.items?.[String(q.label ?? q.no)] ?? {});
        if (!rule.from.some((/** @type {string} */ r) => matchesRule(r, tags))) continue;
        const skill = rule.skills.find((/** @type {[string, string]} */ [r]) => matchesRule(r, tags))?.[1];
        const it = skill ? englishItem(f, q, unit, skill) : null;
        if (it) list.push(it);
      }
      if (list.length > 0) byFile.push(list);
    }
    let left = EN_PER_TIER;
    for (const list of byFile) {
      const take = list.slice(0, Math.min(EN_PER_GROUP, left));
      out.push(...take);
      left -= take.length;
      if (left === 0) break;
    }
  }
  return out.map((it) => withSafeHints(it, todo, review));
}

// ───────────────────────── 名詞索引與「先要會」 ─────────────────────────

/** 名詞去掉公式與粗體記號，比對用。 @param {string} s */
const plain = (s) => s.replace(/\$[^$]*\$/g, '').replace(/\*\*/g, '').trim();

/** 一個單元的名詞：[單元名, 技能名, 必背的名詞]。 @param {string} name @param {Json} review @returns {[string, string[], string[]]} */
export function termsOf(name, review) {
  /** @type {string[]} */
  const words = review.essentials.map((/** @type {Json} */ e) => plain(e.term)).filter(Boolean);
  return [name, review.skills.map((/** @type {Json} */ s) => plain(s.name)), [...new Set(words)]];
}

/** 先備單元在哪幾科找：自己這一科；分科數學也找數學A。 @type {Partial<Record<TutorSubject, readonly TutorSubject[]>>} */
const PREREQUISITE_HOMES = { mj: ['mj', 'ma'], my: ['my', 'ma'], mb: ['mb', 'ma'] };
/**
 * 「先要會」的文字提到站上哪幾個單元（最多三個）：引號裡是單元名或它的一部分（「數列與級數」→ 數列級數與遞迴），或整個單元名直接寫在句子裡。
 * 只連同一科（分科數學加上數學A）；對不到就不連，文字照樣顯示。
 * @param {TutorSubject} subject @param {string} code @param {readonly string[]} lines
 * @param {ReadonlyMap<TutorSubject, ReadonlyArray<{ code: string, name: string }>>} own
 * @returns {string[]}
 */
export function prerequisiteUnits(subject, code, lines, own) {
  const units = (PREREQUISITE_HOMES[subject] ?? [subject]).flatMap((s) => (own.get(s) ?? []).map((u) => ({ key: `${s}/${u.code}`, name: u.name }))).filter((u) => u.key !== `${subject}/${code}`);
  const byLength = [...units].sort((a, b) => a.name.length - b.name.length);
  /** @type {Set<string>} */
  const out = new Set();
  for (const line of lines) {
    for (const [, quoted = ''] of line.matchAll(/「([^」]+)」/g)) {
      const parts = quoted.split(/[、與和及]/).filter(Boolean);
      const hit = units.find((u) => u.name === quoted) ?? (quoted.length >= 3 && parts.every((x) => x.length >= 2) ? byLength.find((u) => parts.every((x) => u.name.includes(x))) : undefined);
      if (hit) out.add(hit.key);
    }
    for (const u of units) if (u.name.length >= 4 && line.includes(u.name)) out.add(u.key);
  }
  return [...out].slice(0, 3);
}
