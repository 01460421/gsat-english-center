/**
 * 學習聊天的資料存取（docs/design/chat.md §0 第 4 點、§1）：一段對話＝assist_cases 一列（source、kind 都是 'chat'），一輪＝assist_turns
 * 一列（kind 'followup'、meta_json.task＝'chat'）。每一句都帶 user_id 與 source＝'chat'：不是自己的、或是學習助手的案例，一律當成不存在。
 * 科目寫在 ref_json.chat_subject；ref_json.subject 固定是 'chat'：不認得聊天的舊版 Worker 把沒有這個鍵的案例當成英文，
 * 退版時對話的標題會進學習報告（docs/design/chat.md §9）。
 * 輪數以完成的 turn 計，不動 assist_cases.followups（CHECK 上限是 8）。
 * meta_json（上限 4,096 字元）：送出時是 task＋about（題目代號與選項）＋weak（錯題次數）；結算時換成 task＋版本與計數＋about＋出過的題目代號，
 * weak 用完就丟。題目文字從來不存。
 * 家教對這位學生開放時（docs/design/tutor.md §9）另外記 prompt（提示版本），about 可能是單元題（unit:），多選另有 answer。
 */
import { CHAT_LIMITS, CHAT_SOURCE, CHAT_SUBJECTS, CHAT_TURN_TASK, isTeachRef, type ChatAbout, type ChatMessage, type ChatMode, type ChatReplyView, type ChatSubject, type ChatThreadDetail, type ChatThreadSummary, type ChatWeakSpot } from '@gsat/shared';
import { ApiError } from '../errors';
import { failureOf, loadTurns, type TurnRow } from '../assist/repo';
import { CHAT_TEMPLATE_VERSION, CHAT_TUTOR_TEMPLATE_VERSION, type ChatPromptVersion } from './prompt';
import { isUnitRef } from './teach/unit';
import { parseJson } from '../submissions/repo';

export interface ThreadRow {
  id: string;
  title: string;
  ref_json: string;
  updated_at: number;
  rounds: number;
}

const COLUMNS = `c.id, c.title, c.ref_json, c.updated_at,
  (SELECT COUNT(*) FROM assist_turns t WHERE t.case_id = c.id AND t.status = 'done') AS rounds`;

export async function requireThread(db: D1Database, userId: number, id: string, now: number): Promise<ThreadRow> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM assist_cases c WHERE c.id = ?1 AND c.user_id = ?2 AND c.source = '${CHAT_SOURCE}' AND c.expires_at > ?3`)
    .bind(id, userId, now)
    .first<ThreadRow>();
  if (!row) throw threadNotFound();
  return row;
}

export function threadNotFound(): ApiError {
  return new ApiError(404, 'not_found', '找不到這段對話');
}

/** 新到舊（更新時間＋id 的游標），多取一列判斷有沒有下一頁。 */
export async function listThreads(db: D1Database, userId: number, now: number, cursor: { at: number; id: string } | null): Promise<ThreadRow[]> {
  const res = await db
    .prepare(
      `SELECT ${COLUMNS} FROM assist_cases c
        WHERE c.user_id = ?1 AND c.source = '${CHAT_SOURCE}' AND c.expires_at > ?2
          AND (?3 IS NULL OR c.updated_at < ?3 OR (c.updated_at = ?3 AND c.id < ?4))
        ORDER BY c.updated_at DESC, c.id DESC LIMIT ?5`,
    )
    .bind(userId, now, cursor?.at ?? null, cursor?.id ?? null, CHAT_LIMITS.pageSize + 1)
    .all<ThreadRow>();
  return res.results;
}

export function chatRefJson(subject: ChatSubject): string {
  return JSON.stringify({ subject: CHAT_SOURCE, chat_subject: subject });
}

export function chatSubjectOf(refJson: unknown): ChatSubject {
  const v = typeof refJson === 'string' ? parseJson<{ chat_subject?: unknown }>(refJson)?.chat_subject : null;
  return (CHAT_SUBJECTS as readonly unknown[]).includes(v) ? (v as ChatSubject) : 'study';
}

/** assist_turns.mode 只收 hint／explain：引導存成 hint。 */
export const storedMode = (mode: ChatMode): 'hint' | 'explain' => (mode === 'guide' ? 'hint' : 'explain');
export const chatModeOf = (stored: unknown): ChatMode => (stored === 'hint' ? 'guide' : 'explain');

export function toThreadSummary(row: ThreadRow): ChatThreadSummary {
  return { id: row.id, title: row.title, subject: chatSubjectOf(row.ref_json), rounds: row.rounds, updated_at: row.updated_at };
}

/**
 * 這一題存成什麼樣子（題目代號、選項；多選另有排序過的 answer）。meta_json 與「問的是同一題」的比對（aboutKey）用同一支，
 * 順序也一樣，兩邊的字串才對得上。
 */
const storedAbout = (a: ChatAbout): ChatAbout => ({ ref: a.ref, choice: a.choice, ...(a.answer ? { answer: a.answer } : {}), ...(a.rev ? { rev: a.rev } : {}) });

/** 比對「問的是同一題」用的字串：和 json_extract(meta_json, '$.about') 取出來的一樣（沒附題目是 null）。 */
export const aboutKey = (about: ChatAbout | null): string | null => (about ? JSON.stringify(storedAbout(about)) : null);

/** 送出時的 meta_json。prompt 只在不是線上那一版提示時記：排隊中切換開關，仍照送出時那一版處理。 */
export function queuedMeta(about: ChatAbout | null, weak: readonly ChatWeakSpot[], prompt: ChatPromptVersion = CHAT_TEMPLATE_VERSION): string {
  return JSON.stringify({
    task: CHAT_TURN_TASK,
    ...(about ? { about: storedAbout(about) } : {}),
    ...(weak.length > 0 ? { weak } : {}),
    ...(prompt !== CHAT_TEMPLATE_VERSION ? { prompt } : {}),
  });
}

/** 這一輪要用哪一版提示（沒有記、或不認得的都是線上那一版）。 */
export function promptOf(metaJson: string | null): ChatPromptVersion {
  return parseJson<{ prompt?: unknown }>(metaJson)?.prompt === CHAT_TUTOR_TEMPLATE_VERSION ? CHAT_TUTOR_TEMPLATE_VERSION : CHAT_TEMPLATE_VERSION;
}

/** 這一輪問的是哪一題（沒有、或內容不對時是 null）。 */
export function aboutOf(metaJson: string | null): ChatAbout | null {
  const a = parseJson<{ about?: { ref?: unknown; choice?: unknown; answer?: unknown; rev?: unknown } }>(metaJson)?.about;
  if (typeof a?.ref !== 'string' || !(isTeachRef(a.ref) || isUnitRef(a.ref))) return null;
  const answer = Array.isArray(a.answer) ? a.answer.filter((x): x is string => typeof x === 'string') : [];
  return { ref: a.ref, choice: typeof a.choice === 'string' ? a.choice : null, ...(answer.length > 0 ? { answer } : {}), ...(typeof a.rev === 'string' ? { rev: a.rev } : {}) };
}

/** 這一輪附的錯題次數（送出時已經檢查過）。 */
export function weakOf(metaJson: string | null): ChatWeakSpot[] {
  const w = parseJson<{ weak?: unknown }>(metaJson)?.weak;
  return Array.isArray(w) ? (w as ChatWeakSpot[]) : [];
}

function toMessage(t: TurnRow): ChatMessage {
  const about = aboutOf(t.meta_json);
  return {
    id: t.id,
    seq: t.seq,
    text: t.input_text ?? '',
    mode: chatModeOf(t.mode),
    ...(about ? { about } : {}),
    status: t.status,
    reply: t.status === 'done' ? parseJson<ChatReplyView>(t.output_json) : null,
    failure: t.status === 'failed' ? failureOf(t.failure) : null,
    created_at: t.created_at,
  };
}

export async function toThreadDetail(db: D1Database, userId: number, row: ThreadRow): Promise<ChatThreadDetail> {
  const messages = (await loadTurns(db, userId, row.id)).map(toMessage);
  return {
    ...toThreadSummary(row),
    // 和 messages 同一次讀到的輪數（輪詢時剛好結算也不會前後不一）。
    rounds: messages.filter((m) => m.status === 'done').length,
    messages,
    pending: messages.find((m) => m.status === 'queued' || m.status === 'running')?.id ?? null,
  };
}
