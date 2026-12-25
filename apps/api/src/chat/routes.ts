/**
 * /api/chat/*：學習聊天（docs/design/chat.md §1）。只認 source＝'chat' 的案例；學習助手的端點反過來排除它們（assist/repo.ts 的 NOT_CHAT_SQL）。
 *
 * 讀取與刪除只要登入，不看開關（關閉之後仍然能看、能刪自己的對話）。送出的檢查順序同 assist/gate.ts 的 writeGate：登入 → AI_CHAT 對
 * 這位使用者開放（否則 503）→ AI 核准 → AI 已設定 → 英文與國文的 D8 指紋可用。之後的預扣、排入 Queue 與退還共用 assist/routes.ts 的 queueTurn。
 * 開新對話：案例與第一輪在同一個 batch；預扣失敗、寫不進去或排不進 Queue 時，不留下空的對話。每天開幾段沒有上限（docs/design/chat.md §8）。
 *
 * 附題目（about）：預扣之前先確認讀得到那一題（requireAbout），讀不到就拒絕，不會讓學生等到一則沒看到題目的回答。沒附題目時這裡完全
 * 不讀站內資料，所以站內資料壞掉不擋一般提問。候選題在 consumer 才挑（chat/consumer.ts）。
 * 單元題（unit:，docs/design/tutor.md §9）：AI_TUTOR 對這位使用者開放時才收，否則和不認得的代號一樣是 400。
 */
import {
  AI_ERROR_MESSAGES,
  CHAT_LIMITS,
  CHAT_SOURCE,
  type AssistTaskAccepted,
  type ChatAbout,
  type ChatAccepted,
  type ChatMode,
  type ChatSubject,
  type ChatThreadListResponse,
  type ChatWeakSpot,
} from '@gsat/shared';
import { Hono, type Context } from 'hono';
import { readJsonBody } from '../account/validate';
import { detectInjection } from '../ai/filter';
import { opsEvent, userRefFor } from '../ai/ledger';
import { taskConfig, taskModelsPriced } from '../ai/tasks';
import { sessionUser, writeGate } from '../assist/gate';
import { decodeCursor, encodeCursor, expiresFrom } from '../assist/repo';
import { queueTurn, textProblem } from '../assist/routes';
import { ASSIST_BODY_MAX } from '../assist/schemas';
import { requireZhFingerprints } from '../assist/subjects/chinese/d8';
import { checkZhText } from '../assist/subjects/chinese/question';
import { requireUser } from '../auth/session';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { chatAccess, tutorAccess } from '../features';
import { nowSeconds } from '../time';
import { CHAT_TEMPLATE_VERSION, CHAT_TUTOR_TEMPLATE_VERSION } from './prompt';
import { aboutKey, chatRefJson, listThreads, queuedMeta, requireThread, storedMode, threadNotFound, toThreadDetail, toThreadSummary } from './repo';
import { createThreadSchema, createThreadTutorSchema, sendMessageSchema, sendMessageTutorSchema } from './schemas';
import { readableAbout } from './teach';

export const chatRoutes = new Hono<AppEnv>();

chatRoutes.use('*', requireUser());

chatRoutes.get('/threads', async (c) => {
  const user = await sessionUser(c);
  const rows = await listThreads(c.env.DB, user.id, nowSeconds(), decodeCursor(c.req.query('cursor')));
  const page = rows.slice(0, CHAT_LIMITS.pageSize);
  const last = page[page.length - 1];
  const body: ChatThreadListResponse = { threads: page.map(toThreadSummary), next_cursor: rows.length > CHAT_LIMITS.pageSize && last ? encodeCursor(last) : null };
  return c.json(body);
});

chatRoutes.get('/threads/:id', async (c) => {
  const user = await sessionUser(c);
  const row = await requireThread(c.env.DB, user.id, c.req.param('id'), nowSeconds());
  return c.json(await toThreadDetail(c.env.DB, user.id, row));
});

chatRoutes.delete('/threads/:id', async (c) => {
  const user = await sessionUser(c);
  const id = c.req.param('id');
  if (await deleteIdleThread(c.env.DB, user.id, id)) return c.body(null, 204);
  const exists = await c.env.DB.prepare(`SELECT 1 AS x FROM assist_cases WHERE id = ?1 AND user_id = ?2 AND source = '${CHAT_SOURCE}'`).bind(id, user.id).first<{ x: number }>();
  if (!exists) throw threadNotFound();
  throw new ApiError(409, 'conflict', '還在回覆中，完成後再刪');
});

/** 刪除沒有進行中一輪的對話（訊息隨外鍵刪除）。 */
async function deleteIdleThread(db: D1Database, userId: number, id: string): Promise<boolean> {
  const res = await db
    .prepare(
      `DELETE FROM assist_cases WHERE id = ?1 AND user_id = ?2 AND source = '${CHAT_SOURCE}'
          AND NOT EXISTS (SELECT 1 FROM assist_turns WHERE case_id = ?1 AND status IN ('queued', 'running'))`,
    )
    .bind(id, userId)
    .run();
  // D1 的 changes 連同隨外鍵刪除的訊息一起算，有訊息的對話會大於 1。
  return (res.meta.changes ?? 0) > 0;
}

// ───────────────────────── 送出 ─────────────────────────

function roundsError(): ApiError {
  return new ApiError(429, 'assist_limit', `這段對話已經有 ${CHAT_LIMITS.roundsPerThread} 輪，請開新對話`, { reason: 'rounds_per_thread' });
}

/** 附了題目就先確認讀得到（同 prepareTeach 的 about）；讀不到時不預扣、不建立任何東西。 */
async function requireAbout(c: Context<AppEnv>, about: ChatAbout | null): Promise<void> {
  if (!about) return;
  const state = await readableAbout(c.var.siteData, about);
  if (state === 'too_long') {
    throw new ApiError(409, 'assist_source_unavailable', '這一題太長，AI 沒辦法讀完整題，問題沒有送出。可以把看不懂的那一句貼上來直接問', { reason: 'about_too_long' });
  }
  if (state === 'gone') {
    throw new ApiError(409, 'assist_source_unavailable', '現在讀不到這一題，問題沒有送出。請稍後再試，或不附題目直接問', { reason: 'about_unavailable' });
  }
}

interface SendBody {
  text: string;
  mode: ChatMode;
  subject?: unknown;
  about?: ChatAbout | undefined;
  weak?: ChatWeakSpot[] | undefined;
}

/** 送出的共同檢查：開關與指紋、任務設定、文字（正規化、遮個資、長度、字元與標籤）、注入樣式。 */
async function prepare(c: Context<AppEnv>, body: (tutor: boolean) => Promise<SendBody>) {
  const { user, config } = await writeGate(c, chatAccess);
  const db = c.env.DB;
  if (!(await requireZhFingerprints(db))) throw new ApiError(503, 'not_configured', AI_ERROR_MESSAGES.not_configured);
  const tutor = tutorAccess(config, user.role).enabled;
  const { text: raw, mode, subject, about = null, weak = [] } = await body(tutor);
  // 國文那一支不做 NFKC：x²、①、全形標點照學生打的保留。
  const text = checkZhText(raw, CHAT_LIMITS.messageMaxChars);
  if (!text.ok) throw textProblem(text.problems[0]!, 'text');
  const tc = taskConfig('assist_chat', config);
  if (!taskModelsPriced(tc)) {
    await opsEvent(db, 'ai_model_not_priced', 'error', { task: tc.task, models: tc.calls.map((x) => x.model) });
    throw new ApiError(503, 'not_configured', AI_ERROR_MESSAGES.not_configured);
  }
  return { user, config, db, tc, mode, subject, about, meta: queuedMeta(about, weak, tutor ? CHAT_TUTOR_TEMPLATE_VERSION : CHAT_TEMPLATE_VERSION), text: text.value, injection: detectInjection(text.value), ref: await userRefFor(config.auth.ledgerSalt, user.id) };
}

/** 注入樣式的安全事件（只在這一輪寫進去時寫；只有代碼）。 */
function injectionStatements(db: D1Database, injection: readonly string[], ref: string | null, turnId: string, opId: string): D1PreparedStatement[] {
  if (injection.length === 0) return [];
  return [
    db
      .prepare(`INSERT INTO ai_safety_events (op_id, kind, category, user_ref) SELECT ?1, 'injection_flag', ?2, ?3 WHERE EXISTS (SELECT 1 FROM assist_turns WHERE id = ?4 AND op_id = ?1)`)
      .bind(opId, injection.join(',').slice(0, 200), ref, turnId),
  ];
}

const accepted = (a: AssistTaskAccepted): ChatAccepted => ({ thread_id: a.case_id, message_id: a.turn_id, op_id: a.op_id!, points: a.points });

function threadTitle(text: string): string {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  return chars.length > CHAT_LIMITS.titleMaxChars ? `${chars.slice(0, CHAT_LIMITS.titleMaxChars - 1).join('')}…` : chars.join('');
}

/** 同一則提問（文字、方式、科目、題目都一樣）剛開的對話還在處理中（連按兩次、網路重送）：回那一段，不再送一次。 */
async function inflightThread(db: D1Database, userId: number, subject: ChatSubject, mode: ChatMode, text: string, about: ChatAbout | null): Promise<Omit<ChatAccepted, 'points'> | null> {
  return db
    .prepare(
      `SELECT c.id AS thread_id, t.id AS message_id, t.op_id AS op_id FROM assist_turns t JOIN assist_cases c ON c.id = t.case_id
         JOIN ai_ops o ON o.id = t.op_id AND o.status = 'reserved'
        WHERE t.user_id = ?1 AND t.status IN ('queued', 'running') AND t.seq = 1 AND t.input_text = ?2 AND t.mode = ?3
          AND c.source = '${CHAT_SOURCE}' AND json_extract(c.ref_json, '$.chat_subject') = ?4
          AND json_extract(t.meta_json, '$.about') IS ?5 LIMIT 1`,
    )
    .bind(userId, text, storedMode(mode), subject, aboutKey(about))
    .first<Omit<ChatAccepted, 'points'>>();
}

chatRoutes.post('/threads', async (c) => {
  const p = await prepare(c, (tutor): Promise<SendBody> => readJsonBody(c, tutor ? createThreadTutorSchema : createThreadSchema, ASSIST_BODY_MAX.small));
  const { user, config, db, tc, mode, about, meta, text, injection, ref } = p;
  const subject = p.subject as ChatSubject;
  const existing = await inflightThread(db, user.id, subject, mode, text, about);
  if (existing) return c.json({ ...existing, points: tc.points } satisfies ChatAccepted, 202);

  const now = nowSeconds();
  await requireAbout(c, about);

  const threadId = crypto.randomUUID();
  const turnId = crypto.randomUUID();
  let result: AssistTaskAccepted;
  try {
    result = await queueTurn(c, {
      user,
      config,
      row: { id: threadId },
      tc,
      kind: 'followup',
      turnId,
      statements: (opId) => [
        db
          .prepare(
            `INSERT INTO assist_cases (id, user_id, source, kind, ref_json, trust, title, status, injection_flag, created_at, updated_at, expires_at)
             SELECT ?1, ?2, '${CHAT_SOURCE}', '${CHAT_SOURCE}', ?3, 'student', ?4, 'ready', ?5, ?6, ?6, ?7
              WHERE NOT EXISTS (SELECT 1 FROM assist_turns t JOIN assist_cases c ON c.id = t.case_id
                                 JOIN ai_ops o ON o.id = t.op_id AND o.status = 'reserved'
                                 WHERE t.user_id = ?2 AND c.source = '${CHAT_SOURCE}' AND t.seq = 1 AND t.status IN ('queued', 'running')
                                   AND t.input_text = ?8 AND t.mode = ?9 AND c.ref_json = ?3
                                   AND json_extract(t.meta_json, '$.about') IS ?10)`,
          )
          .bind(threadId, user.id, chatRefJson(subject), threadTitle(text), injection.length > 0 ? 1 : 0, now, expiresFrom(now), text, storedMode(mode), aboutKey(about)),
        db
          .prepare(
            `INSERT INTO assist_turns (id, case_id, user_id, seq, kind, status, op_id, input_text, mode, meta_json, created_at, updated_at)
             SELECT ?1, ?2, ?3, 1, 'followup', 'queued', ?4, ?5, ?6, ?7, ?8, ?8
              WHERE EXISTS (SELECT 1 FROM assist_cases WHERE id = ?2 AND user_id = ?3)`,
          )
          .bind(turnId, threadId, user.id, opId, text, storedMode(mode), meta, now),
        ...injectionStatements(db, injection, ref, turnId, opId),
      ],
      inserted: (r) => r[0]?.meta.changes === 1 && r[1]?.meta.changes === 1,
      conflict: async () => new ApiError(409, 'conflict', '沒有送出，請再試一次'),
    });
  } catch (err) {
    // queueTurn 已經退還：連同剛建立的對話一起拿掉（退還也失敗時這一輪還在進行中，刪不掉，留給 housekeeping 回收）。
    await deleteIdleThread(db, user.id, threadId).catch((e) => console.error('清掉沒有送出的對話失敗', threadId, e));
    throw err;
  }
  return c.json(accepted(result), 202);
});

chatRoutes.post('/threads/:id/messages', async (c) => {
  const p = await prepare(c, (tutor): Promise<SendBody> => readJsonBody(c, tutor ? sendMessageTutorSchema : sendMessageSchema, ASSIST_BODY_MAX.small));
  const { user, config, db, tc, mode, about, meta, text, injection, ref } = p;
  const now = nowSeconds();
  const thread = await requireThread(db, user.id, c.req.param('id'), now);
  // 進行中與輪數先查一次（不預扣）；同時送出的競爭由下面的條件式 INSERT 擋。
  const state = () =>
    db
      .prepare(`SELECT COALESCE(SUM(status IN ('queued', 'running')), 0) AS inflight, COALESCE(SUM(status = 'done'), 0) AS done FROM assist_turns WHERE case_id = ?1 AND user_id = ?2`)
      .bind(thread.id, user.id)
      .first<{ inflight: number; done: number }>();
  const blocked = async (): Promise<ApiError | null> => {
    const s = await state();
    if ((s?.inflight ?? 0) > 0) return new ApiError(409, 'conflict', '上一則還在回覆中，請稍候');
    if ((s?.done ?? 0) >= CHAT_LIMITS.roundsPerThread) return roundsError();
    return null;
  };
  const early = await blocked();
  if (early) throw early;
  await requireAbout(c, about);
  const turnId = crypto.randomUUID();
  const result = await queueTurn(c, {
    user,
    config,
    row: thread,
    tc,
    kind: 'followup',
    turnId,
    statements: (opId) => [
      db
        .prepare(
          `INSERT INTO assist_turns (id, case_id, user_id, seq, kind, status, op_id, input_text, mode, meta_json, created_at, updated_at)
           SELECT ?1, ?2, ?3, (SELECT COALESCE(MAX(seq), 0) + 1 FROM assist_turns WHERE case_id = ?2), 'followup', 'queued', ?4, ?5, ?6, ?7, ?8, ?8
            WHERE NOT EXISTS (SELECT 1 FROM assist_turns WHERE case_id = ?2 AND status IN ('queued', 'running'))
              AND (SELECT COUNT(*) FROM assist_turns WHERE case_id = ?2 AND status = 'done') < ?9
              AND EXISTS (SELECT 1 FROM assist_cases WHERE id = ?2 AND user_id = ?3 AND source = '${CHAT_SOURCE}')`,
        )
        .bind(turnId, thread.id, user.id, opId, text, storedMode(mode), meta, now, CHAT_LIMITS.roundsPerThread),
      db
        .prepare(
          `UPDATE assist_cases SET injection_flag = CASE WHEN ?1 = 1 THEN 1 ELSE injection_flag END, updated_at = ?2, expires_at = ?3
            WHERE id = ?4 AND user_id = ?5 AND EXISTS (SELECT 1 FROM assist_turns WHERE id = ?6 AND op_id = ?7)`,
        )
        .bind(injection.length > 0 ? 1 : 0, now, expiresFrom(now), thread.id, user.id, turnId, opId),
      ...injectionStatements(db, injection, ref, turnId, opId),
    ],
    conflict: async () => (await blocked()) ?? new ApiError(409, 'conflict', '這段對話剛剛改變了，請重新整理'),
  });
  return c.json(accepted(result), 202);
});
