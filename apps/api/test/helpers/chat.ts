/** 學習聊天的測試小工具（docs/design/chat.md）：請求、模型輸出與 consumer 的呼叫。題目與回覆都是本站自己寫的句子。 */
import type { SessionUser } from '../../src/auth/session';
import type { ChatOutput } from '../../src/chat/schemas';
import type { Env } from '../../src/env';
import { createQueueHandler } from '../../src/ai/consumer';
import { taiwanDay, taiwanMonth } from '../../src/time';
import { batchOf, makeEnv, makeMessage, noopCtx, seedUser, type TestEnv } from './ai';
import type { FakeAnthropic } from './anthropic';
import { callAs, defaultSiteFiles, fakeSite, RD_REF, VO_REF, type FakeSite } from './assistSite';

export interface ChatSetup {
  env: TestEnv;
  user: SessionUser;
  /** 假的站內題目檔：端點與 consumer 共用（預設有候選索引，見 teachFiles）。 */
  site: FakeSite;
}

export const VO1 = `bank:${VO_REF}#1`;
export const VO2 = `bank:${VO_REF}#2`;
export const RD2 = `bank:${RD_REF}#2`;

/** 站內題目檔＋聊天的候選索引（詞彙 2 題、閱讀 1 題）。 */
export function teachFiles() {
  const entry = (r: string, s: string, k: string[], w: string[]) => ({ r, s, t: 'basic', k, w, p: null, y: null });
  const entries = [entry(VO1, 'vocabulary', ['tp:collocation'], ['tight']), entry(VO2, 'vocabulary', ['tp:collocation'], ['quiet']), entry(RD2, 'reading', ['it:detail'], [])];
  return { ...defaultSiteFiles(), 'teach/english.json': { version: 'test', count: entries.length, entries } };
}

export function chatSetup(overrides: Partial<Env> = {}, role: 'student' | 'admin' = 'student'): ChatSetup {
  const env = makeEnv({ AI_CHAT: 'on', ...overrides });
  // 點數上限放寬，讓輪數的測試不會先撞到其他上限。
  return { env, user: seedUser(env.DB, { role, aiPointsDay: 1000, aiPointsMonth: 10_000 }), site: fakeSite(teachFiles()) };
}

export const chatBody = (over: Record<string, unknown> = {}) => ({ text: '判別式等於 0 代表什麼？', mode: 'explain', subject: 'math', ...over });

export function chatOutput(over: Partial<ChatOutput> = {}): ChatOutput {
  return { reply_zh: '判別式等於 0，表示**兩根相等**。\n\n- 圖形和 x 軸相切', chips_zh: ['小於 0 又代表什麼？'], link_codes: ['assistant_new'], item_ref: '', off_topic: false, safety_flag: 'none', ...over };
}

export function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const { log, error, warn } = console;
  console.log = console.error = console.warn = () => {};
  return fn().finally(() => Object.assign(console, { log, error, warn }));
}

export const send = (s: ChatSetup, method: string, path: string, body?: unknown, user: SessionUser | null = s.user) => quiet(() => callAs(s.env, s.site, user, method, `/api/chat${path}`, body));

export function row(env: TestEnv, sql: string, ...args: unknown[]): Record<string, any> {
  return env.DB.sqlite.prepare(sql).get(...(args as never[])) as Record<string, any>;
}

export const count = (env: TestEnv, table: string): number => row(env, `SELECT COUNT(*) AS n FROM ${table}`).n as number;

/** 跑一則訊息（預設是佇列裡最後一則）。 */
export async function runMessage(s: ChatSetup, fake: FakeAnthropic, opts: { opId?: string; attempts?: number; queue?: string } = {}) {
  const msg = makeMessage(opts.opId ? { op_id: opts.opId } : s.env.AI_QUEUE.sent[s.env.AI_QUEUE.sent.length - 1]!, opts.attempts ?? 1);
  await quiet(() => createQueueHandler({ fetch: fake.fetch, siteData: s.site.siteData })(batchOf(opts.queue ?? 'ai-tasks', [msg]), s.env, noopCtx));
  return msg;
}

/** 直接放一筆今天的操作（用量、退還次數與預算的測試）。 */
export function seedAiOp(s: ChatSetup, o: { task?: string; status: 'reserved' | 'settled' | 'refunded'; reason?: string; points?: number; micros?: number; user?: SessionUser }): string {
  const id = crypto.randomUUID();
  const nowMs = Date.now();
  s.env.DB.sqlite
    .prepare(
      `INSERT INTO ai_ops (id, user_id, task, ref_id, status, points_reserved, points_charged, usd_reserved_micros, refund_reason, tw_day, tw_month, created_at, settled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      (o.user ?? s.user).id,
      o.task ?? 'assist_chat',
      crypto.randomUUID(),
      o.status,
      o.points ?? 0,
      o.status === 'reserved' ? null : o.status === 'settled' ? (o.points ?? 0) : 0,
      o.micros ?? 0,
      o.reason ?? null,
      taiwanDay(nowMs),
      taiwanMonth(nowMs),
      Math.floor(nowMs / 1000),
      o.status === 'reserved' ? null : Math.floor(nowMs / 1000),
    );
  return id;
}

/** 今天已經花掉的全站美元（微美元）。 */
export function setSpent(s: ChatSetup, micros: number, day = taiwanDay(Date.now())): void {
  s.env.DB.sqlite
    .prepare('INSERT INTO ai_budget_daily (tw_day, online_usd_micros, calls, paused, updated_at) VALUES (?, ?, 0, 0, 0) ON CONFLICT(tw_day) DO UPDATE SET online_usd_micros = excluded.online_usd_micros')
    .run(day, micros);
}
