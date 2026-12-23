/** 學習聊天的測試小工具（docs/design/chat.md）：請求、模型輸出與 consumer 的呼叫。題目與回覆都是本站自己寫的句子。 */
import type { SessionUser } from '../../src/auth/session';
import type { ChatOutput } from '../../src/chat/schemas';
import type { Env } from '../../src/env';
import { createQueueHandler } from '../../src/ai/consumer';
import { batchOf, call, makeEnv, makeMessage, noopCtx, seedUser, type TestEnv } from './ai';
import type { FakeAnthropic } from './anthropic';

export interface ChatSetup {
  env: TestEnv;
  user: SessionUser;
}

export function chatSetup(overrides: Partial<Env> = {}, role: 'student' | 'admin' = 'student'): ChatSetup {
  const env = makeEnv({ AI_CHAT: 'on', ...overrides });
  // 點數上限放寬，讓輪數與段數的測試不會先撞到每日點數。
  return { env, user: seedUser(env.DB, { role, aiPointsDay: 1000, aiPointsMonth: 10_000 }) };
}

export const chatBody = (over: Record<string, unknown> = {}) => ({ text: '判別式等於 0 代表什麼？', mode: 'explain', subject: 'math', ...over });

export function chatOutput(over: Partial<ChatOutput> = {}): ChatOutput {
  return { reply_zh: '判別式等於 0，表示**兩根相等**。\n\n- 圖形和 x 軸相切', chips_zh: ['小於 0 又代表什麼？'], link_codes: ['assistant_new'], off_topic: false, safety_flag: 'none', ...over };
}

export function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const { log, error, warn } = console;
  console.log = console.error = console.warn = () => {};
  return fn().finally(() => Object.assign(console, { log, error, warn }));
}

export const send = (s: ChatSetup, method: string, path: string, body?: unknown, user: SessionUser | null = s.user) => quiet(() => call(s.env, user, method, `/api/chat${path}`, body));

export function row(env: TestEnv, sql: string, ...args: unknown[]): Record<string, any> {
  return env.DB.sqlite.prepare(sql).get(...(args as never[])) as Record<string, any>;
}

export const count = (env: TestEnv, table: string): number => row(env, `SELECT COUNT(*) AS n FROM ${table}`).n as number;

/** 跑一則訊息（預設是佇列裡最後一則）。 */
export async function runMessage(s: ChatSetup, fake: FakeAnthropic, opts: { opId?: string; attempts?: number; queue?: string } = {}) {
  const msg = makeMessage(opts.opId ? { op_id: opts.opId } : s.env.AI_QUEUE.sent[s.env.AI_QUEUE.sent.length - 1]!, opts.attempts ?? 1);
  await quiet(() => createQueueHandler({ fetch: fake.fetch })(batchOf(opts.queue ?? 'ai-tasks', [msg]), s.env, noopCtx));
  return msg;
}
