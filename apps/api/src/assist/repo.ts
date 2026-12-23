/**
 * 學習助手案例與 turn 的資料存取、回應組裝（docs/design/learning-assistant.md §4.1、§4.2、§4.6）。
 *
 * 防 IDOR：每一句都帶 `AND user_id = ?`；查得到但不是本人的一律和不存在一樣回 404。SQL 一律是完整的靜態字串。
 * 回應裡的解析與追問直接讀 turn 的 output_json（已經過濾後的顯示內容）；cache_hit 由 turn 帶，不存在共用快取的內容裡。
 * 不回內部欄位：cache_key、dedupe_key、meta_json、租約、op 的預扣細節。
 *
 * 科目（docs/design/assistant-subjects.md §7.1、§7.3）：不加遷移，科目寫在 ref_json.subject，沒有這個鍵就是英文；SQL 一律用
 * CASE_SUBJECT_SQL 這個式子。列表不帶科目時回全部科目；錯因次數（errorCounts）與歷史一行只算同一科，不帶科目時只算英文
 * （國文和英文同名的 careless、time、knowledge_gap 不會進英文的弱點與加強卷）。
 * 國寫範文（國寫範文設計 §1、§9.1）：turn 在資料庫是 followup（assist_turns 的 CHECK 只允許 ocr／analyze／followup），
 * meta_json.task＝'zh_exemplar'；畫面形狀的 kind 是 'zh_exemplar'（toTurnView、toDetail 的 pending 都用 turnKindOf）。
 * 學習聊天（docs/design/chat.md §1）：對話也放在這兩張表（source＝'chat'），學習助手的每一條讀寫都排除（NOT_CHAT_SQL）；
 * 對話只從 src/chat/ 讀寫。
 */
import {
  AI_REFUND_REASONS,
  ASSIST_DETECTED_SUBJECTS,
  ASSIST_DOUBT_KINDS,
  assistSubjectFromRef,
  CHAT_SOURCE,
  isSubjectErrorCode,
  type AiRefundReason,
  type AssistDetectedSubject,
  type AssistAnalysisView,
  type AssistCaseDetail,
  type AssistCaseKind,
  type AssistCaseStatus,
  type AssistCaseSummary,
  type AssistDoubtKind,
  type AssistFollowupMode,
  type AssistFollowupView,
  type AssistHistoryLine,
  type AssistQuestionView,
  type AssistRating,
  type AssistSection,
  type AssistSource,
  type AssistSubject,
  type AssistTurnKind,
  type AssistTurnView,
  type AssistUnderstood,
  type AssistVerdict,
  type AssistVocabView,
  type AssistWritingView,
  type OptionLetter,
  type ZhAnalysisView,
  type ZhExemplarView,
  type ZhFollowupView,
  type ZhSection,
} from '@gsat/shared';
import { ApiError } from '../errors';
import { parseJson } from '../submissions/repo';
import { ASSIST_RETENTION_SECONDS } from './refund';

export interface CaseRow {
  id: string;
  user_id: number;
  source: AssistSource;
  kind: AssistCaseKind;
  ref_json: string;
  trust: 'site' | 'student';
  /** 英文的大題；國文的題型（解析結算時寫回模型判斷的主要題型）。 */
  section: AssistSection | ZhSection | null;
  title: string;
  item_count: number;
  wrong_count: number;
  question_json: string | null;
  doubt_kinds_json: string;
  torn_with: string | null;
  doubt_text: string | null;
  hint_first: number;
  status: AssistCaseStatus;
  verdict: AssistVerdict | null;
  skills_json: string;
  errors_json: string;
  understood: AssistUnderstood | null;
  rating: AssistRating | null;
  note_text: string | null;
  cache_key: string | null;
  analyses: number;
  followups: number;
  d8_hidden: number;
  injection_flag: number;
  safety_flag: string | null;
  created_at: number;
  updated_at: number;
  expires_at: number;
}

export interface TurnRow {
  id: string;
  case_id: string;
  user_id: number;
  seq: number;
  /** 資料庫的種類（ocr／analyze／followup；國寫範文也是 followup，見 turnKindOf）。 */
  kind: Exclude<AssistTurnKind, 'zh_exemplar'>;
  status: 'queued' | 'running' | 'done' | 'failed';
  op_id: string | null;
  input_text: string | null;
  label: string | null;
  mode: AssistFollowupMode | null;
  output_json: string | null;
  failure: string | null;
  cache_hit: number;
  prompt_version: string | null;
  served_model: string | null;
  meta_json: string;
  lease_until: number | null;
  tries: number;
  created_at: number;
}

const CASE_COLUMNS = `id, user_id, source, kind, ref_json, trust, section, title, item_count, wrong_count, question_json, doubt_kinds_json,
  torn_with, doubt_text, hint_first, status, verdict, skills_json, errors_json, understood, rating, note_text, cache_key, analyses, followups,
  d8_hidden, injection_flag, safety_flag, created_at, updated_at, expires_at`;

/** 排除學習聊天的對話（SQL 條件；接在沒有表別名的 assist_cases 查詢後面）。 */
export const NOT_CHAT_SQL = `source <> '${CHAT_SOURCE}'`;

const SELECT_CASE = `SELECT ${CASE_COLUMNS} FROM assist_cases WHERE id = ?1 AND user_id = ?2 AND expires_at > ?3 AND ${NOT_CHAT_SQL}`;

/** 案例的科目（SQL 式子）：ref_json.subject，沒有就是英文。列表篩選、同科計數、報告彙整、匯出都用它。 */
export const CASE_SUBJECT_SQL = `COALESCE(json_extract(ref_json, '$.subject'), 'english')`;
/** 同上，給有表別名 c 的查詢用。 */
const C_SUBJECT_SQL = `COALESCE(json_extract(c.ref_json, '$.subject'), 'english')`;

/** 列表（新到舊，更新時間＋id 的游標；section、subject 可為 NULL＝不篩選）。 */
const LIST_CASES = `SELECT ${CASE_COLUMNS} FROM assist_cases
  WHERE user_id = ?1 AND expires_at > ?2 AND ${NOT_CHAT_SQL} AND (?3 IS NULL OR section = ?3)
    AND (?4 IS NULL OR updated_at < ?4 OR (updated_at = ?4 AND id < ?5))
    AND (?7 IS NULL OR ${CASE_SUBJECT_SQL} = ?7)
  ORDER BY updated_at DESC, id DESC
  LIMIT ?6`;

const TURN_COLUMNS = `id, case_id, user_id, seq, kind, status, op_id, input_text, label, mode, output_json, failure, cache_hit, prompt_version,
  served_model, meta_json, lease_until, tries, created_at`;

/** 列表一頁的筆數。 */
export const CASE_PAGE_SIZE = 20;

/** 取自己的案例（過期的當成不存在）；不存在或不是自己的回 null。 */
export async function findCase(db: D1Database, userId: number, id: string, now: number): Promise<CaseRow | null> {
  return db.prepare(SELECT_CASE).bind(id, userId, now).first<CaseRow>();
}

/** 同上，找不到直接丟 404。 */
export async function requireCase(db: D1Database, userId: number, id: string, now: number): Promise<CaseRow> {
  const row = await findCase(db, userId, id, now);
  if (!row) throw new ApiError(404, 'not_found', '找不到這一題');
  return row;
}

const turnsStatement = (db: D1Database, userId: number, caseId: string) =>
  db.prepare(`SELECT ${TURN_COLUMNS} FROM assist_turns WHERE case_id = ?1 AND user_id = ?2 ORDER BY seq`).bind(caseId, userId);

export async function loadTurns(db: D1Database, userId: number, caseId: string): Promise<TurnRow[]> {
  return (await turnsStatement(db, userId, caseId).all<TurnRow>()).results;
}

/**
 * 案例與全部輪次同一次讀（batch 是一個交易）。輪詢用：分兩次讀時，中間剛好結算會回「這一輪完成、案例還是舊的」，
 * 前端看到完成就停止輪詢，追問次數、錯因與狀態會停在舊的內容。
 */
export async function requireCaseWithTurns(db: D1Database, userId: number, id: string, now: number): Promise<{ row: CaseRow; turns: TurnRow[] }> {
  const [cases, turns] = await db.batch([db.prepare(SELECT_CASE).bind(id, userId, now), turnsStatement(db, userId, id)]);
  const row = cases?.results[0] as CaseRow | undefined;
  if (!row) throw new ApiError(404, 'not_found', '找不到這一題');
  return { row, turns: (turns?.results ?? []) as TurnRow[] };
}

/** JSON 陣列欄位（技能、錯因、疑問種類）：壞掉或不是字串陣列時回空陣列。 */
export function codeList(json: string | null): string[] {
  const v = parseJson<unknown>(json);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** 合併代碼（保留先後、去重），JSON 不超過 1,024 字元（assist_cases 的 CHECK）。 */
export function mergeCodes(existing: readonly string[], added: readonly string[], maxChars = 1_024): string {
  const out: string[] = [];
  for (const c of [...existing, ...added]) {
    if (out.includes(c)) continue;
    if (JSON.stringify([...out, c]).length > maxChars) break;
    out.push(c);
  }
  return JSON.stringify(out);
}

/** 案例的科目（ref_json.subject；沒有或不認得就是英文）。 */
export function caseSubject(row: Pick<CaseRow, 'ref_json'>): AssistSubject {
  return assistSubjectFromRef(row.ref_json);
}

export function toSummary(row: CaseRow): AssistCaseSummary {
  return {
    id: row.id,
    source: row.source,
    kind: row.kind,
    subject: caseSubject(row),
    title: row.title,
    section: row.section,
    status: row.status,
    verdict: row.verdict,
    item_count: row.item_count,
    wrong_count: row.wrong_count,
    understood: row.understood,
    error_codes: codeList(row.errors_json),
    skill_codes: codeList(row.skills_json),
    followups: row.followups,
    created_at: row.created_at,
    updated_at: row.updated_at,
    expires_at: row.expires_at,
  };
}

export function failureOf(value: string | null): AiRefundReason | null {
  if (value === null) return null;
  return (AI_REFUND_REASONS as readonly string[]).includes(value) ? (value as AiRefundReason) : 'internal';
}

/**
 * 解析或轉錄判定科目不符而退還時，記在 turn 的 meta_json 的科目（docs/design/assistant-subjects.md §2.5；畫面依它請學生換科目）。
 * 只認封閉清單的值。
 */
function detectedSubjectOf(metaJson: string): AssistDetectedSubject | null {
  const v = parseJson<{ detected_subject?: unknown }>(metaJson)?.detected_subject;
  return typeof v === 'string' && (ASSIST_DETECTED_SUBJECTS as readonly string[]).includes(v) ? (v as AssistDetectedSubject) : null;
}

/** turn 的 meta_json 是不是國寫範文（task＝'zh_exemplar'）。 */
export function isZhExemplarMeta(metaJson: string | null): boolean {
  return parseJson<{ task?: unknown }>(metaJson)?.task === 'zh_exemplar';
}

/** 畫面形狀的種類：國寫範文的 followup turn 是 'zh_exemplar'，其他照資料庫。 */
export function turnKindOf(row: Pick<TurnRow, 'kind' | 'meta_json'>): AssistTurnKind {
  return row.kind === 'followup' && isZhExemplarMeta(row.meta_json) ? 'zh_exemplar' : row.kind;
}

/** 一個 turn 的畫面形狀（解析的 cache_hit 由 turn 帶；追問帶學生的問題、題號與模式；國寫範文帶 exemplar）。 */
export function toTurnView(row: TurnRow): AssistTurnView {
  const kind = turnKindOf(row);
  const view: AssistTurnView = { id: row.id, seq: row.seq, kind, status: row.status, created_at: row.created_at };
  if (row.status === 'failed') {
    view.failure = failureOf(row.failure);
    const detected = detectedSubjectOf(row.meta_json);
    if (detected) view.detected_subject = detected;
  }
  if (kind === 'zh_exemplar') {
    const exemplar = parseJson<ZhExemplarView>(row.output_json);
    if (exemplar && row.status === 'done') view.exemplar = exemplar;
  } else if (row.kind === 'analyze') {
    view.cache_hit = row.cache_hit === 1;
    const analysis = parseJson<AssistAnalysisView | AssistWritingView | AssistVocabView | ZhAnalysisView>(row.output_json);
    if (analysis && row.status === 'done') view.analysis = { ...analysis, cache_hit: row.cache_hit === 1 };
  } else if (row.kind === 'followup') {
    if (row.input_text !== null) view.question = row.input_text;
    view.label = row.label;
    if (row.mode) view.mode = row.mode;
    const reply = parseJson<AssistFollowupView | ZhFollowupView>(row.output_json);
    if (reply && row.status === 'done') view.reply = reply;
  } else if (row.kind === 'ocr') {
    const ocr = parseJson<AssistTurnView['ocr']>(row.output_json);
    if (ocr) view.ocr = ocr;
  }
  return view;
}

/**
 * 錯因歷史一行（§2.1）：這個案例的第一個錯因，這位學生有幾個（未過期的）案例也標了它，附最近的其他 3 題。
 * 只有 2 題以上才顯示（第 1 題沒有「歷史」）。只數同一科的案例（docs/design/assistant-subjects.md §7.3）。
 */
export async function historyLine(db: D1Database, row: CaseRow, now: number): Promise<AssistHistoryLine | null> {
  const subject = caseSubject(row);
  const code = codeList(row.errors_json).find((c) => isSubjectErrorCode(subject, c));
  if (!code) return null;
  const res = await db
    .prepare(
      `SELECT c.id FROM assist_cases c, json_each(c.errors_json) j
        WHERE c.user_id = ?1 AND c.expires_at > ?2 AND c.${NOT_CHAT_SQL} AND j.value = ?3 AND ${C_SUBJECT_SQL} = ?4
        ORDER BY c.updated_at DESC, c.id DESC LIMIT 200`,
    )
    .bind(row.user_id, now, code, subject)
    .all<{ id: string }>();
  const ids = res.results.map((r) => r.id);
  if (ids.length < 2) return null;
  return { code, count: ids.length, case_ids: ids.filter((id) => id !== row.id).slice(0, 3) };
}

/**
 * 這位學生各錯因的案例數（列表與確認頁的歷史一行用）。只算同一科、這一科的代碼；**沒有指定科目時只算英文**
 * （列表不帶 subject 時回全部科目的案例，但錯因次數仍是英文的：加強卷與英文的弱點計算不吃國文案例，§7.3）。
 */
export async function errorCounts(db: D1Database, userId: number, now: number, subject: AssistSubject = 'english'): Promise<Record<string, number>> {
  const res = await db
    .prepare(
      `SELECT j.value AS code, COUNT(DISTINCT c.id) AS n FROM assist_cases c, json_each(c.errors_json) j
        WHERE c.user_id = ?1 AND c.expires_at > ?2 AND c.${NOT_CHAT_SQL} AND ${C_SUBJECT_SQL} = ?3 GROUP BY j.value ORDER BY n DESC, j.value`,
    )
    .bind(userId, now, subject)
    .all<{ code: unknown; n: number }>();
  const out: Record<string, number> = {};
  for (const r of res.results) if (isSubjectErrorCode(subject, r.code)) out[r.code as string] = r.n;
  return out;
}

/** 列表的游標：「更新時間.id」。 */
export function encodeCursor(row: Pick<CaseRow, 'updated_at' | 'id'>): string {
  return `${row.updated_at}.${row.id}`;
}

export function decodeCursor(raw: string | undefined): { at: number; id: string } | null {
  if (!raw) return null;
  const m = /^(\d{1,12})\.([0-9a-f-]{36})$/i.exec(raw);
  if (!m) throw new ApiError(400, 'bad_request', '游標格式不對');
  return { at: Number(m[1]), id: m[2]! };
}

export async function listCases(
  db: D1Database,
  userId: number,
  now: number,
  opts: { section: string | null; cursor: { at: number; id: string } | null; subject?: AssistSubject | null },
): Promise<CaseRow[]> {
  const res = await db
    .prepare(LIST_CASES)
    .bind(userId, now, opts.section, opts.cursor?.at ?? null, opts.cursor?.id ?? null, CASE_PAGE_SIZE + 1, opts.subject ?? null)
    .all<CaseRow>();
  return res.results;
}

/** 詳情（前端輪詢這支）：題目、全部 turn、進行中的任務、錯因歷史、旗標。 */
export async function toDetail(db: D1Database, row: CaseRow, now: number, extra: { masked?: boolean; existing?: boolean; turns?: TurnRow[] } = {}): Promise<AssistCaseDetail> {
  const [turns, history] = await Promise.all([extra.turns ?? loadTurns(db, row.user_id, row.id), historyLine(db, row, now)]);
  const inflight = turns.find((t) => t.status === 'queued' || t.status === 'running');
  const doubtKinds = codeList(row.doubt_kinds_json).filter((d): d is AssistDoubtKind => (ASSIST_DOUBT_KINDS as readonly string[]).includes(d));
  return {
    ...toSummary(row),
    trust: row.trust,
    question: parseJson<AssistQuestionView>(row.question_json),
    doubt_kinds: doubtKinds,
    torn_with: (row.torn_with as OptionLetter | null) ?? null,
    doubt: row.doubt_text,
    hint_first: row.hint_first === 1,
    note: row.note_text,
    rating: row.rating,
    turns: turns.map(toTurnView),
    pending: inflight ? { turn_id: inflight.id, kind: turnKindOf(inflight), op_id: inflight.op_id, status: inflight.status as 'queued' | 'running' } : null,
    history_line: history,
    flags: { d8_hidden: row.d8_hidden === 1, injection: row.injection_flag === 1, safety: row.safety_flag },
    ...(extra.masked ? { masked: true } : {}),
    ...(extra.existing ? { existing: true } : {}),
  };
}

/** 新的到期時間：最後一次更新後 180 天。 */
export function expiresFrom(now: number): number {
  return now + ASSIST_RETENTION_SECONDS;
}

/** 台灣今天 00:00 的 Unix 秒（每天建立案例數的起點）。 */
export function taiwanDayStart(nowMs: number): number {
  const tw = new Date(nowMs + 8 * 3600_000);
  return Math.floor(Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate()) / 1000) - 8 * 3600;
}
