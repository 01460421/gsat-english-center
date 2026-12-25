/**
 * 內容與產生器的檢查（docs/foundation-writing-guide.md「檢查」）。純函式：檔案由呼叫端讀好，KaTeX 由呼叫端傳進來。
 * 用在 foundation.data.test.ts（CI）與 tools/validate_foundation.mjs（寫作時）。每個函式回傳問題清單，空的就是通過。
 */
import { checkClaim, claimTex, evalExpr, type Claim } from './expr';
import { gradeFoundation, normalizeText, type FoundationAnswer } from './grade';
import { generate, generatorId, sameChoice, type GeneratorSpec } from './generator';
import { ITEM_LEVELS, isSkillId, parseSkillId, type ItemLevel, type SkillId } from './ids';
import { parseNumber, qEq, toQ } from './rational';
import { CONTENT_MIN, ITEM_USES, MISTAKE_KINDS, SKILL_SOURCES, isPublishable, isSigned, type ItemBody, type LessonFile, type SkillInfo, type SkillMapFile, type Source, type Step, type TableFile, type UnitLinksFile, type Verification } from './types';
import { allUnitRefs, isUnitRef } from './units';

/** 排得出來回 null，否則回錯誤訊息。 */
export type RenderMath = (tex: string) => string | null;

const isText = (v: unknown, min = 1): v is string => typeof v === 'string' && v.trim().length >= min;
const cjk = (s: string): number => (s.replace(/\$[^$]*\$/g, '').match(/[\u3400-\u9fff]/g) ?? []).length;
const DATE = /^20\d\d-\d\d-\d\d$/;

/** 不能出現在給學生看的文字裡：官方機構名、責備或貼標籤的說法。 */
const BANNED = /大考中心|大學入學考試中心|CEEC|程度不足|程度太差|落後|退步|太可惜|國小程度|很簡單|顯而易見|非常重要/i;
/** 程式拼錯字會留下的樣子。 */
const BROKEN = /undefined|NaN|Infinity|\[object|\bnull\b|\d\.\d{7,}/;
/** 算式不乾淨：1x、0x、+-、--、+ -。前面是數字或字母的 1（11x、a_1x）不算。 */
const UGLY_TEX = /(?<![\d.{_^])[01](?:x|y|a|b|n)\b|\+\s*-|-\s*-|\+\s*\+/;

export function mdFormulas(s: string): string[] {
  return [...s.matchAll(/(?<!\\)\$((?:\\\$|[^$])+?)(?<!\\)\$/g)].map((m) => m[1]!);
}
export function checkMd(s: string, at: string, math: RenderMath | null): string[] {
  const out: string[] = [];
  if ((s.match(/(?<!\\)\$/g) ?? []).length % 2) return [`${at}：$ 不成對`];
  const plain = s.replace(/(?<!\\)\$(?:\\\$|[^$])+?(?<!\\)\$/g, '');
  if (/<\/?[a-z][^>]*>/i.test(plain)) out.push(`${at}：不可有 HTML`);
  if ((plain.match(/\*\*/g) ?? []).length % 2) out.push(`${at}：** 不成對`);
  if (BANNED.test(s)) out.push(`${at}：不可以寫「${BANNED.exec(s)![0]}」`);
  if (BROKEN.test(s)) out.push(`${at}：文字有殘缺 ${BROKEN.exec(s)![0]}`);
  for (const f of mdFormulas(s)) out.push(...checkTex(f, at, math));
  return out;
}
function checkTex(tex: string, at: string, math: RenderMath | null): string[] {
  const out: string[] = [];
  if (/[\u3400-\u9fff]/.test(tex.replace(/\\text\{[^}]*\}/g, ''))) out.push(`${at}：公式裡的中文要放進 \\text{}`);
  if (UGLY_TEX.test(tex)) out.push(`${at}：算式不乾淨 ${tex}`);
  const bad = math?.(tex);
  if (bad) out.push(`${at}：公式排不出來 ${tex}（${bad.slice(0, 80)}）`);
  return out;
}
function checkClaimAt(c: Claim, at: string, math: RenderMath | null): string[] {
  const bad = checkClaim(c);
  if (bad) return [`${at}：${bad}`];
  return checkTex(claimTex(c), at, math);
}
export function checkSteps(steps: readonly Step[], at: string, math: RenderMath | null): string[] {
  return steps.flatMap((s, i) => {
    const here = `${at}[${i + 1}]`;
    return [
      ...(isText(s.do, 2) ? checkMd(s.do, here, math) : [`${here}：沒寫做什麼`]),
      ...(s.why === undefined ? [] : checkMd(s.why, `${here}.why`, math)),
      ...(s.show ? checkClaimAt(s.show, `${here}.show`, math) : []),
      ...(s.skill !== undefined && !isSkillId(s.skill) ? [`${here}：skill 不對`] : []),
    ];
  });
}

/** 最後一步有沒有說出答案。 */
function lastStepHasAnswer(item: ItemBody): boolean {
  const last = item.steps.at(-1);
  if (!last) return false;
  const words = normalizeText(`${last.do} ${last.why ?? ''} ${last.show ? claimTex(last.show) : ''}`);
  const has = (s: string): boolean => words.includes(normalizeText(s)) || words.includes(normalizeText(s.replace(/\$/g, '')));
  if (item.kind === 'number') {
    if (last.show) {
      const at = Object.fromEntries(Object.entries(last.show.at ?? {}).map(([k, v]) => [k, toQ(v)]));
      const want = toQ(item.answer);
      for (const side of [last.show.r, last.show.l]) {
        const v = evalExpr(side, at);
        if (typeof v !== 'number' ? qEq(v, want) : Math.abs(v - Number(want.n) / Number(want.d)) < 1e-9) return true;
      }
    }
    return has(item.answer);
  }
  if (item.kind === 'text') return item.accepted.some(has);
  if (item.kind === 'order') return item.entries.every((e) => has(e.text)) || item.steps.map((s) => s.do).join(' ').length >= 10;
  const right = item.options.filter((o) => (Array.isArray(item.answer) ? item.answer.includes(o.key) : o.key === item.answer));
  return right.every((o) => has(o.text)) || (last.why !== undefined && right.every((o) => normalizeText(last.why!).includes(normalizeText(o.text))));
}
/** 提示有沒有直接說出答案。題幹本來就有的字不算。 */
function hintLeaks(item: ItemBody, hint: string): boolean {
  const h = normalizeText(hint);
  if (/答案是|選\s*\(?[a-e]\)?(?![a-z])/i.test(h)) return true;
  if (item.kind === 'number') return mdFormulas(hint).some((f) => new RegExp(`=\\s*${item.answer.replace(/[/-]/g, '\\$&')}(?![\\d./a-z])`).test(f));
  const stem = normalizeText(item.stem);
  const secrets = item.kind === 'text' ? item.accepted : item.kind === 'single' ? item.options.filter((o) => o.key === item.answer).map((o) => o.text) : [];
  return secrets.some((s) => {
    const t = normalizeText(s);
    return t.length >= 2 && !stem.includes(t) && (/^[a-z' ]+$/.test(t) ? new RegExp(`(?<![a-z])${t}(?![a-z])`).test(h) : h.includes(t));
  });
}

/** 一題本身對不對：固定題與程式出的題用同一套。 */
export function checkItem(item: ItemBody, at: string, math: RenderMath | null): string[] {
  const out: string[] = [];
  const err = (m: string): void => void out.push(`${at}：${m}`);
  if (!(ITEM_LEVELS as readonly number[]).includes(item.level)) err('level 不對');
  if (!/^[a-z][a-z0-9-]{1,23}$/.test(item.family)) err('family 格式不對');
  if (!isText(item.stem, 4)) err('沒有題幹');
  out.push(...checkMd(item.stem, `${at} 題幹`, math));
  if (item.hints.length !== CONTENT_MIN.hints || item.hints.some((h) => !isText(h, 4)) || new Set(item.hints).size !== item.hints.length) err('提示要剛好 3 層、每層不同');
  item.hints.forEach((h, i) => {
    out.push(...checkMd(h, `${at} 提示${i + 1}`, math));
    if (hintLeaks(item, h)) err(`提示 ${i + 1} 說出了答案`);
  });
  if (item.steps.length < 1) err('沒有步驟');
  out.push(...checkSteps(item.steps, `${at} 步驟`, math));
  if (!(item.seconds >= 10 && item.seconds <= CONTENT_MIN.secondsMax)) err('seconds 不合理');
  if (item.figure && (!isText(item.figure.src) || !isText(item.figure.alt, 8))) err('圖缺檔名或說明');

  if (item.kind === 'single' || item.kind === 'multi') {
    const keys = item.options.map((o) => o.key);
    if (item.options.length < CONTENT_MIN.options || item.options.length > 5) err(`選項要 4–5 個，現在 ${item.options.length}`);
    if (keys.join('') !== 'ABCDE'.slice(0, keys.length)) err('選項代號要從 A 連續');
    item.options.forEach((o, i) => {
      out.push(...checkMd(o.text, `${at} (${o.key})`, math), ...checkMd(o.note, `${at} (${o.key}) 說明`, math));
      if (!isText(o.text)) err(`(${o.key}) 是空的`);
      if (!isText(o.note, 4)) err(`(${o.key}) 沒有說明`);
      for (const p of item.options.slice(0, i)) if (sameChoice(p.text, o.text)) err(`選項 (${p.key})、(${o.key}) 相同`);
      const right = item.kind === 'single' ? o.key === item.answer : item.answer.includes(o.key);
      if (right !== (o.mistake === null)) err(`(${o.key}) 的 mistake 和答案不一致（對的是 null，錯的要寫類別）`);
      if (o.mistake !== null && !MISTAKE_KINDS.includes(o.mistake)) err(`(${o.key}) mistake 不在清單`);
    });
    const answer = item.kind === 'single' ? [item.answer] : item.answer;
    if (answer.length === 0 || new Set(answer).size !== answer.length || answer.some((a) => !keys.includes(a))) err('答案不在選項裡');
  }
  if (item.kind === 'number' || item.kind === 'text') {
    const seen = new Set<string>();
    for (const t of item.traps) {
      const k = item.kind === 'number' ? t.value : normalizeText(t.value, item.case_sensitive);
      if (seen.has(k)) err(`錯法重複：${t.value}`);
      seen.add(k);
      if (!MISTAKE_KINDS.includes(t.mistake) || !isText(t.note, 4)) err(`錯法 ${t.value} 缺類別或說明`);
      out.push(...checkMd(t.note, `${at} 錯法`, math));
      if (item.kind === 'number' && !parseNumber(t.value)) err(`錯法 ${t.value} 不是數字`);
      else if (gradeFoundation(item, item.kind === 'number' ? { kind: 'number', value: t.value, ...(item.unit && { unit: item.unit.answer }) } : { kind: 'text', text: t.value }).ok) err(`錯法 ${t.value} 會被當成答對`);
    }
  }
  if (item.kind === 'number') {
    const v = parseNumber(item.answer);
    if (!v) err(`答案不是數字：${item.answer}`);
    else {
      const big = (x: bigint): bigint => (x < 0n ? -x : x);
      if (v.value.d > 1_000n && !/^-?\d+\.\d+$/.test(item.answer)) err(`答案不乾淨：${item.answer}`);
      if (big(v.value.n) >= 10n ** 25n) err(`答案太大：${item.answer}`);
      if (item.answer.includes('/') && !v.reduced) err(`答案沒約分：${item.answer}`);
    }
    if (item.digits !== undefined && !/四捨五入/.test(item.stem)) err('有 digits 時題幹要寫四捨五入到哪一位');
    if (item.unit && (!item.unit.choices.includes(item.unit.answer) || new Set(item.unit.choices).size < 2)) err('單位選單要含正確單位，而且至少 2 個');
  }
  if (item.kind === 'text') {
    if (item.accepted.length === 0 || item.accepted.some((a) => !isText(a) || a.length > 60)) err('accepted 是空的或太長');
    if (new Set(item.accepted.map((a) => normalizeText(a, item.case_sensitive))).size !== item.accepted.length) err('accepted 有重複');
  }
  if (item.kind === 'order') {
    const keys = item.entries.map((e) => e.key);
    if (keys.length < 3 || keys.length > 6 || new Set(keys).size !== keys.length) err('排序要 3–6 項、代號不重複');
    if (new Set(item.entries.map((e) => normalizeText(e.text))).size !== keys.length) err('排序的項目重複');
    if ([...item.answer].sort().join() !== [...keys].sort().join()) err('排序答案和項目對不起來');
    if (item.answer.join() === keys.join()) err('一開始就排好了');
    item.entries.forEach((e) => out.push(...checkMd(e.text, `${at} ${e.key}`, math)));
  }
  if (out.length === 0) {
    if (!gradeFoundation(item, officialAnswer(item)).ok) err('自己的答案批改不過');
    if (!lastStepHasAnswer(item)) err('最後一步沒有寫出答案');
  }
  return out;
}
export function officialAnswer(item: ItemBody): FoundationAnswer {
  switch (item.kind) {
    case 'single':
      return { kind: 'single', key: item.answer };
    case 'multi':
      return { kind: 'multi', keys: item.answer };
    case 'number':
      return { kind: 'number', value: item.answer, ...(item.unit && { unit: item.unit.answer }) };
    case 'text':
      return { kind: 'text', text: item.accepted[0]! };
    case 'order':
      return { kind: 'order', keys: item.answer };
  }
}

// ───────────────────────── 產生器 ─────────────────────────

/** 題目「不同」的定義：題幹、數值與答案不全相同；只換選項順序不算。 */
export function itemSignature(item: ItemBody): string {
  const parts = item.kind === 'single' || item.kind === 'multi' ? item.options.map((o) => `${o.mistake === null ? '+' : ''}${o.text}`).sort() : item.kind === 'number' ? [item.answer] : item.kind === 'text' ? item.accepted : item.answer.map((k) => item.entries.find((e) => e.key === k)!.text);
  return normalizeText([item.stem, ...parts].join('|'));
}
/** 輸出的指紋（FNV-1a）。改了輸出卻沒加版本時，gen/lock.json 的比對會失敗。 */
export function fingerprint(spec: GeneratorSpec, table?: TableFile): string {
  let h = 0x811c9dc5;
  for (const level of ITEM_LEVELS) {
    for (let k = 0; k < 20; k++) {
      for (const ch of JSON.stringify(generate(spec, level, seedAt(k), table).item)) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}
export const seedAt = (k: number): number => Math.imul(k + 1, 0x9e3779b1) >>> 0;

export interface GeneratorReport {
  id: string;
  errors: string[];
  /** 每一級有幾題不同。 */
  signatures: Record<ItemLevel, Set<string>>;
}
/**
 * 一個家族每一級跑 seeds 個種子：
 *   同一代號兩次結果相同、可以存成 JSON；checkItem 全過；
 *   judge 說正解對，而且其他選項與每個錯法都不對（剛好一個正解）；
 *   單選正解的位置沒有偏。
 */
export function checkGenerator(spec: GeneratorSpec, opts: { seeds: number; math: RenderMath | null; mathSeeds?: number; table?: TableFile }): GeneratorReport {
  const id = generatorId(spec);
  const errors: string[] = [];
  const signatures = { 1: new Set<string>(), 2: new Set<string>(), 3: new Set<string>() };
  for (const level of ITEM_LEVELS) {
    const places: Record<string, number> = {};
    let singles = 0;
    for (let k = 0; k < opts.seeds && errors.length < 20; k++) {
      const seed = seedAt(k);
      try {
        const { item, params } = generate(spec, level, seed, opts.table);
        const at = item.ref;
        const err = (m: string): void => void errors.push(`${at}：${m}`);
        const json = JSON.stringify(item);
        if (json !== JSON.stringify(generate(spec, level, seed, opts.table).item)) err('同一個代號出了兩種題目');
        if (JSON.stringify(JSON.parse(json)) !== json) err('題目不能原樣存成 JSON');
        errors.push(...checkItem(item, at, k < (opts.mathSeeds ?? opts.seeds) ? opts.math : null));
        if (spec.source === 'calc' && !item.steps.some((s) => s.show)) err('算題的步驟至少要有一個可以驗算的 show');
        const judge = (c: string): boolean => spec.judge(params, c, level);
        if (item.kind === 'single') {
          singles++;
          places[item.answer] = (places[item.answer] ?? 0) + 1;
          const right = item.options.filter((o) => judge(o.text)).map((o) => o.key);
          if (right.join() !== item.answer) err(`judge 認為正解是 ${right.join('、') || '（沒有）'}，題目寫 ${String(item.answer)}`);
        } else if (item.kind === 'number' || item.kind === 'text') {
          const good = item.kind === 'number' ? [item.answer] : item.accepted;
          for (const g of good) if (!judge(g)) err(`judge 不同意答案 ${g}`);
          for (const t of item.traps) if (judge(t.value)) err(`錯法 ${t.value} 其實是對的`);
        } else if (item.kind === 'order') {
          const text = (keys: readonly string[]): string => keys.map((x) => item.entries.find((e) => e.key === x)!.text).join('|');
          if (!judge(text(item.answer))) err('judge 不同意排序答案');
          // 任兩個相鄰的項目對調都不能也算對：不然順序就不是唯一的。
          for (let i = 0; i + 1 < item.answer.length; i++) {
            const alt = item.answer.slice();
            [alt[i], alt[i + 1]] = [alt[i + 1]!, alt[i]!];
            if (judge(text(alt))) err(`第 ${i + 1}、${i + 2} 項對調也對，順序不唯一`);
          }
        }
        signatures[level].add(itemSignature(item));
      } catch (e) {
        errors.push(`${id}:${level}:${seed.toString(16)}：${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (singles >= 100) for (const key of 'ABCD') if ((places[key] ?? 0) < singles * 0.12) errors.push(`${id} 第 ${level} 級：正解很少在 (${key})`);
  }
  return { id, errors, signatures };
}
/** 一個能力所有家族合起來夠不夠多。seeds 太少（CI）時傳 full=false，只要求「幾乎不重複」。 */
export function checkVariety(source: 'calc' | 'table', reports: readonly GeneratorReport[], seeds: number): string[] {
  const out: string[] = [];
  if (reports.length < CONTENT_MIN.families[source]) out.push(`題型家族至少 ${CONTENT_MIN.families[source]} 個，現在 ${reports.length}`);
  let total = 0;
  for (const level of ITEM_LEVELS) {
    const n = new Set(reports.flatMap((r) => [...r.signatures[level]].map((s) => `${r.id}|${s}`))).size;
    total += n;
    const want = Math.min(CONTENT_MIN.distinctPerLevel[source], Math.floor(seeds * reports.length * 0.6));
    if (n < want) out.push(`第 ${level} 級只有 ${n} 題不同，至少 ${want}`);
  }
  if (source === 'table' && total < CONTENT_MIN.distinctTableTotal) out.push(`三級合計只有 ${total} 題不同，至少 ${CONTENT_MIN.distinctTableTotal}`);
  return out;
}

// ───────────────────────── 內容檔 ─────────────────────────

function checkSources(sources: readonly Source[], at: string): string[] {
  return sources.flatMap((s, i) => (isText(s.title, 2) && DATE.test(s.checked_at) && (s.url === undefined || /^https:\/\//.test(s.url)) ? [] : [`${at} 出處 ${i + 1} 缺名稱、查證日期或網址不是 https`]));
}
function checkVerification(v: Verification, at: string): string[] {
  const out: string[] = [];
  if (!isText(v.author, 2)) out.push(`${at}：沒有作者`);
  if (v.solver !== null && (v.solver === v.author || v.solved_at === null || !DATE.test(v.solved_at))) out.push(`${at}：重做的人要和作者不同，並寫日期`);
  return out;
}
export function checkTable(t: TableFile, at: string): string[] {
  const out: string[] = [];
  if (t.schema !== 'gsat-foundation-table/v1' || !/^[a-z][a-z0-9-]{1,40}$/.test(t.id) || !(t.rev >= 1)) out.push(`${at}：schema、id 或 rev 不對`);
  const ids = new Set(t.rows.map((r) => r.id));
  if (ids.size !== t.rows.length) out.push(`${at}：列的 id 重複`);
  for (const r of t.rows) {
    if (!r.src?.length || r.src.some((i) => !t.sources[i])) out.push(`${at} ${r.id}：沒有出處`);
    for (const a of r.avoid ?? []) if (!ids.has(a) || !t.rows.find((x) => x.id === a)?.avoid?.includes(r.id)) out.push(`${at} ${r.id}：avoid ${a} 不存在或沒有互相標`);
  }
  return [...out, ...checkSources(t.sources, at), ...checkVerification(t.verification, at)];
}

export interface LessonContext {
  skill: SkillInfo;
  /** 這個能力登記的產生器家族。 */
  families: readonly string[];
  math: RenderMath | null;
  /** figures/ 裡有沒有這個檔。 */
  hasFigure: (src: string) => boolean;
}
export function checkLesson(l: LessonFile, ctx: LessonContext): string[] {
  const at = l.id;
  const out: string[] = [];
  const err = (m: string): void => void out.push(`${at}：${m}`);
  const md = (s: string, where: string): void => void out.push(...checkMd(s, `${at} ${where}`, ctx.math));
  if (l.schema !== 'gsat-foundation-lesson/v1' || l.id !== ctx.skill.id || !(l.version >= 1)) err('schema、id 或 version 不對');
  if (!isText(l.goal, 6) || l.goal.length > CONTENT_MIN.goalChars) err(`goal 要 6–${CONTENT_MIN.goalChars} 字`);
  for (const [k, v] of [['used_in', l.used_in], ['recall', l.recall]] as const) if (!isText(v, 8)) err(`${k} 太短`);
  for (const [k, v] of [['goal', l.goal], ['used_in', l.used_in], ['recall', l.recall]] as const) md(v ?? '', k);

  const [bMin, bMax] = CONTENT_MIN.blocks;
  if (l.blocks.length < bMin || l.blocks.length > bMax) err(`短課要 ${bMin}–${bMax} 段，現在 ${l.blocks.length}`);
  if (l.blocks.filter((b) => b.t === 'think').length !== 1) err('短課要剛好一題「想一下」');
  if (!l.blocks.some((b) => b.t === 'claim' || b.t === 'table' || b.t === 'figure')) err('短課至少要一個算式、表或圖');
  let chars = 0;
  l.blocks.forEach((b, i) => {
    const w = `短課${i + 1}`;
    const texts = b.t === 'text' ? [b.md] : b.t === 'think' ? [b.q, b.a] : b.t === 'claim' ? [b.md ?? ''] : b.t === 'figure' ? [b.caption ?? ''] : [b.caption, ...b.head, ...b.rows.flat()];
    for (const s of texts) {
      md(s, w);
      chars += cjk(s);
    }
    if (b.t === 'claim') out.push(...checkClaimAt(b.claim, `${at} ${w}`, ctx.math));
    if (b.t === 'table' && b.rows.some((r) => r.length !== b.head.length)) err(`${w} 表格欄數不一`);
    if (b.t === 'figure' && (!ctx.hasFigure(b.figure.src) || !isText(b.figure.alt, 8))) err(`${w} 找不到圖或缺說明`);
  });
  const [cMin, cMax] = CONTENT_MIN.lessonChars;
  if (chars < cMin || chars > cMax) err(`短課要 ${cMin}–${cMax} 字，現在 ${chars}`);

  for (const [k, v] of [['problem', l.example.problem], ['answer', l.example.answer], ['check', l.example.check]] as const) isText(v, 1) ? md(v, `例題 ${k}`) : err(`例題缺 ${k}`);
  if (l.example.steps.length < 2) err('例題至少 2 步');
  if (l.example.steps.some((s) => !isText(s.why, 4))) err('例題每一步都要寫為什麼可以');
  out.push(...checkSteps(l.example.steps, `${at} 例題`, ctx.math));
  if (l.faded.given.length < 1) err('補一步要先給至少一步');
  out.push(...checkSteps(l.faded.given, `${at} 補一步`, ctx.math), ...checkItem(l.faded.item, `${at} 補一步`, ctx.math));

  if (l.mistakes.length < CONTENT_MIN.mistakes) err(`常見錯誤至少 ${CONTENT_MIN.mistakes} 個`);
  l.mistakes.forEach((m, i) => {
    for (const k of ['wrong', 'where', 'right'] as const) isText(m[k], 4) ? md(m[k], `常見錯誤${i + 1}`) : err(`常見錯誤 ${i + 1} 缺 ${k}`);
    if (!MISTAKE_KINDS.includes(m.mistake)) err(`常見錯誤 ${i + 1} 類別不對`);
  });
  for (const [k, p] of Object.entries(l.passages ?? {})) {
    if (!isText(p.md, 40) || !isText(p.credit, 4)) err(`選文 ${k} 太短或沒寫出處`);
    md(p.md, `選文 ${k}`);
  }

  for (const [k, f] of [['例題', l.example.figure], ['補一步', l.faded.item.figure], ...l.mistakes.map((m, i) => [`常見錯誤${i + 1}`, m.figure] as const)] as const) if (f && (!ctx.hasFigure(f.src) || !isText(f.alt, 8))) err(`${k} 找不到圖或缺說明`);

  const need = CONTENT_MIN.fixed[ctx.skill.source];
  const stems = new Set<string>();
  const places: Record<string, number> = {};
  let singles = 0;
  l.items.forEach((it, i) => {
    const w = `${at}#${it.no}`;
    if (it.no !== i + 1) err(`題號要從 1 連續，第 ${i + 1} 題寫 ${it.no}`);
    if (!ITEM_USES.includes(it.use)) err(`#${it.no} use 不對`);
    if (it.passage !== undefined && !l.passages?.[it.passage]) err(`#${it.no} 找不到選文 ${it.passage}`);
    if (it.figure && !ctx.hasFigure(it.figure.src)) err(`#${it.no} 找不到圖 ${it.figure.src}`);
    out.push(...checkItem(it, w, ctx.math));
    const sig = `${it.passage ?? ''}|${itemSignature(it)}`;
    if (stems.has(sig)) err(`#${it.no} 和前面的題目重複`);
    stems.add(sig);
    if (it.kind === 'single') {
      singles++;
      places[it.answer] = (places[it.answer] ?? 0) + 1;
    }
  });
  for (const level of ITEM_LEVELS) {
    const mine = l.items.filter((i) => i.level === level && i.use !== 'check');
    if (mine.length < need.perLevel[level - 1]!) err(`第 ${level} 級固定題至少 ${need.perLevel[level - 1]} 題，現在 ${mine.length}`);
    if (level > 1 && mine.filter((i) => i.use === 'review').length < need.review) err(`第 ${level} 級至少留 ${need.review} 題給複習`);
  }
  if (l.items.filter((i) => i.use === 'check').length < need.check) err(`檢查題至少 ${need.check} 題`);
  if (new Set(l.items.map((i) => i.family)).size < 2) err('固定題至少兩個題型家族');
  if (singles >= 8 && Math.max(...Object.values(places)) > singles * 0.4) err(`單選正解太集中 ${JSON.stringify(places)}`);

  if ([...l.families].sort().join() !== [...ctx.families].sort().join()) err(`families 要和登記的產生器一致：${ctx.families.join('、') || '（無）'}`);
  if (ctx.skill.source !== 'fixed' && ctx.families.length === 0) err('還沒有產生器');
  return [...out, ...checkSources(l.sources, at), ...checkVerification(l.verification, at)];
}
/** 現在的內容算出來的指紋（要讀圖檔，所以由讀檔的那一邊給）。 */
export interface ContentSha {
  lessonSha: (l: LessonFile) => string;
  tableSha: (t: TableFile) => string;
}
/** 還不能發布的理由；格式全對也可能還不能發布。 */
export function publishBlockers(l: LessonFile, tables: readonly TableFile[], sha: ContentSha): string[] {
  const out: string[] = [];
  if (!isPublishable(l.verification, sha.lessonSha(l))) out.push(`${l.id}：${l.verification.solver === null ? '還沒有另一個人不看答案重做' : isSigned(l.verification) ? '重做之後題目改過，要再重做' : `待確認：${l.verification.open.join('；')}`}`);
  for (const t of tables) if (!isPublishable(t.verification, sha.tableSha(t))) out.push(`${l.id}：資料表 ${t.id} ${isSigned(t.verification) ? '複核之後改過，要再複核' : '還沒複核'}`);
  return out;
}

// ───────────────────────── 能力表 ─────────────────────────

export function skillsOf(files: readonly SkillMapFile[]): Map<SkillId, SkillInfo> {
  return new Map(files.flatMap((f) => f.groups.flatMap((g) => g.skills.map((s) => [s.id, s] as const))));
}
/** 會擋「今天能不能排」與可以往前推定的先備：只有同學科。 */
export function blockingNeeds(s: SkillInfo): SkillId[] {
  const mine = parseSkillId(s.id)?.subject;
  return s.needs.filter((n) => parseSkillId(n)?.subject === mine);
}
export function ancestors(id: SkillId, all: ReadonlyMap<SkillId, SkillInfo>, steps = Infinity, next: (s: SkillInfo) => SkillId[] = blockingNeeds): Set<SkillId> {
  const out = new Set<SkillId>();
  let front = [id];
  for (let k = 0; k < steps && front.length > 0; k++) {
    front = front.flatMap((x) => (all.has(x) ? next(all.get(x)!) : [])).filter((x) => !out.has(x));
    for (const x of front) out.add(x);
  }
  return out;
}

export function checkSkillMap(files: readonly SkillMapFile[], links: UnitLinksFile): string[] {
  const out: string[] = [];
  const all = skillsOf(files);
  const count = files.reduce((n, f) => n + f.groups.reduce((m, g) => m + g.skills.length, 0), 0);
  if (all.size !== count) out.push('能力代號重複');
  for (const f of files) {
    if (f.schema !== 'gsat-foundation-map/v1') out.push(`${f.subject}：schema 不對`);
    const names = new Set<string>();
    for (const s of f.groups.flatMap((g) => g.skills)) {
      if (!isSkillId(s.id) || parseSkillId(s.id)!.subject !== f.subject) out.push(`${s.id}：代號格式或學科不對`);
      if (!isText(s.name, 2) || names.has(s.name)) out.push(`${s.id}：沒有名稱或同科重複`);
      names.add(s.name);
      if (![1, 2, 3].includes(s.stage) || !SKILL_SOURCES.includes(s.source)) out.push(`${s.id}：stage 或 source 不對`);
      for (const n of [...s.needs, ...s.after]) if (!all.has(n) || n === s.id) out.push(`${s.id}：先備 ${n} 不存在`);
      for (const n of s.needs) if ((all.get(n)?.stage ?? 0) > s.stage) out.push(`${s.id}：先備 ${n} 的階段比自己高`);
      if (s.needs.some((n) => s.after.includes(n))) out.push(`${s.id}：同一個能力不能又是 needs 又是 after`);
      for (const n of s.needs) if (s.needs.some((m) => m !== n && ancestors(m, all, Infinity, (x) => x.needs).has(n))) out.push(`${s.id}：${n} 已經是間接先備，不用再寫`);
    }
    if (f.routes.length === 0) out.push(`${f.subject}：沒有檢查路線`);
    if (f.routes.filter((r) => !r.optional).length > 3) out.push(`${f.subject}：第一次檢查最多 3 條路線`);
    for (const r of f.routes) {
      if (r.stations.length < 2 || r.stations.length > 3) out.push(`${f.subject} ${r.name}：路線要 2–3 站`);
      for (const s of r.stations) if (!all.has(s) || !['common', f.subject].includes(parseSkillId(s)!.subject)) out.push(`${f.subject} ${r.name}：${s} 不存在或不是這一科`);
      if (r.kind === 'ladder') r.stations.slice(1).forEach((s, i) => ancestors(s, all).has(r.stations[i]!) || out.push(`${f.subject} ${r.name}：${r.stations[i]} 不是 ${s} 的先備`));
      if (r.warmup !== undefined && (r.optional || parseSkillId(r.warmup)?.subject !== f.subject || !all.has(r.warmup) || f.routes.filter((x) => x.warmup).length > 1)) out.push(`${f.subject} ${r.name}：warmup 要是這一科的能力，一科最多一個，寫在必做的路線`);
      if (r.next_units.length === 0 || r.next_units.some((u) => !isUnitRef(u))) out.push(`${f.subject} ${r.name}：next_units 不對`);
    }
  }
  // needs 與 after 合起來也不可以繞圈，不然排不出順序。
  const both = (s: SkillInfo): SkillId[] => [...s.needs, ...s.after];
  for (const id of all.keys()) if (ancestors(id, all, Infinity, both).has(id)) out.push(`${id}：先後關係繞成一圈`);

  if (links.schema !== 'gsat-foundation-unit-links/v1') out.push('unit-links：schema 不對');
  for (const u of allUnitRefs()) {
    const list = links.links[u];
    if (!list?.length || list.length > 4 || new Set(list).size !== list.length) out.push(`${u}：要有 1–4 個不重複的能力`);
    for (const s of list ?? []) if (!all.has(s)) out.push(`${u}：${s} 不存在`);
  }
  for (const u of Object.keys(links.links)) if (!isUnitRef(u)) out.push(`unit-links：沒有單元 ${u}`);
  // 每個能力都要能一路接到某個單元，不然學了不知道用在哪裡。
  const useful = new Set(Object.values(links.links).flat());
  for (const s of [...useful]) for (const a of ancestors(s, all, Infinity, both)) useful.add(a);
  for (const id of all.keys()) if (!useful.has(id)) out.push(`${id}：沒有任何單元用到`);
  return out;
}

// ───────────────────────── 整個學科 ─────────────────────────

export interface SubjectInput extends ContentSha {
  subject: string;
  map: SkillMapFile;
  lessons: ReadonlyArray<{ file: string; lesson: LessonFile }>;
  tables: Readonly<Record<string, TableFile>>;
  hasFigure: (src: string) => boolean;
}
export type GeneratorLock = Readonly<Record<string, { version: number; table_rev: number | null; hash: string }>>;
export interface SubjectReport {
  /** 一定要修。 */
  errors: string[];
  /** 格式都對，但還不能給學生看。 */
  blockers: string[];
  /** 還沒寫的能力。 */
  missing: SkillId[];
  generators: number;
}
/** 內容裡任何一處寫的 skill 都要在能力表裡：寫錯的不會報錯，只會讓「先補哪一個」悄悄失效。 */
export function unknownSkills(value: unknown, known: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v !== 'object' || v === null) return;
    for (const [k, x] of Object.entries(v)) k === 'skill' && typeof x === 'string' ? known.has(x) || out.add(x) : walk(x);
  };
  walk(value);
  return [...out];
}
/** 一個學科的資料表、產生器、短課一起檢查。known 是全部學科的能力代號。only 是能力代號，只查那一個。 */
export function checkSubject(s: SubjectInput, specs: readonly GeneratorSpec[], opts: { math: RenderMath | null; seeds: number; mathSeeds?: number; lock: GeneratorLock; known: ReadonlySet<string>; only?: string }): SubjectReport {
  const errors: string[] = [];
  const blockers: string[] = [];
  const missing: SkillId[] = [];
  let generators = 0;
  for (const [name, t] of Object.entries(s.tables)) {
    if (t.id !== name) errors.push(`${s.subject}/tables/${name}.json：id 要和檔名相同`);
    errors.push(...checkTable(t, `${s.subject}/tables/${name}`));
  }
  const skills = skillsOf([s.map]);
  for (const g of specs) if (!skills.has(g.skill)) errors.push(`${generatorId(g)}：能力表沒有 ${g.skill}`);
  const files = new Map(s.lessons.map((l) => [l.lesson.id, l]));
  for (const [id, l] of files) if (!skills.has(id) || l.file !== `${parseSkillId(id)?.slug}.json`) errors.push(`${s.subject}/lessons/${l.file}：id 和檔名或能力表對不起來`);
  for (const skill of skills.values()) {
    if (opts.only !== undefined && skill.id !== opts.only) continue;
    const mine = specs.filter((g) => g.skill === skill.id);
    const lesson = files.get(skill.id)?.lesson;
    if (!lesson && mine.length === 0) {
      missing.push(skill.id);
      continue;
    }
    const used: TableFile[] = [];
    const reports = mine.map((g) => {
      generators++;
      const id = generatorId(g);
      if (g.source !== skill.source) errors.push(`${id}：能力表寫 ${skill.source}，產生器寫 ${g.source}`);
      const table = g.table === undefined ? undefined : s.tables[g.table];
      if (g.table !== undefined && !table) {
        errors.push(`${id}：找不到資料表 ${g.table}`);
        return null;
      }
      if (table) used.push(table);
      const r = checkGenerator(g, { seeds: opts.seeds, math: opts.math, ...(opts.mathSeeds !== undefined && { mathSeeds: opts.mathSeeds }), ...(table && { table }) });
      errors.push(...r.errors);
      if (r.errors.length === 0) {
        const lock = opts.lock[id];
        if (!lock || lock.version !== g.version || lock.table_rev !== (table?.rev ?? null)) errors.push(`${id}：gen/lock.json 沒有這個版本，跑 --lock`);
        else if (lock.hash !== fingerprint(g, table)) errors.push(`${id}：輸出變了但版本沒加（程式改 version、資料表改 rev，再跑 --lock）`);
      }
      return r;
    });
    const ok = reports.filter((r) => r !== null);
    if (skill.source !== 'fixed' && ok.length > 0) errors.push(...checkVariety(skill.source, ok, opts.seeds).map((m) => `${skill.id}：${m}`));
    if (!lesson) errors.push(`${skill.id}：有產生器，還沒有短課`);
    else {
      errors.push(...unknownSkills(lesson, opts.known).map((id) => `${skill.id}：能力表沒有 ${id}`));
      errors.push(...checkLesson(lesson, { skill, families: mine.map((g) => g.family), math: opts.math, hasFigure: s.hasFigure }));
      blockers.push(...publishBlockers(lesson, [...new Set(used)], s));
    }
  }
  return { errors, blockers, missing, generators };
}
