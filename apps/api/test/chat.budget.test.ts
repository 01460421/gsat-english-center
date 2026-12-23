/**
 * 學習聊天 0 點之後的保護（docs/design/chat.md §8）：全站預算的 60% 上限（邊界、同時送出、不影響其他任務、管理員也一樣）、
 * 內容退還和其他 AI 功能分開計算、0 點任務的結算與退還。
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetD8ForTests } from '../src/ai/d8';
import { AI_REFUNDS_PER_DAY, CHAT_ACTIVE_LIMIT, CHAT_BUDGET_PERCENT, CHAT_REFUNDS_PER_DAY, CHAT_USER_ALERT_PERCENT, reserveOp, siteLimitsFor, siteLimitsMicros, userLimits } from '../src/ai/guard';
import { reclaimStaleOps, STALE_RESERVE_SECONDS } from '../src/ai/housekeeping';
import { CHAT_PAID_ATTEMPTS, reserveMicros, taskConfig } from '../src/ai/tasks';
import { loadConfig } from '../src/config';
import { AI_TASKS, type AiTask } from '@gsat/shared';
import { call, seedUser } from './helpers/ai';
import { errorResponse, FakeAnthropic } from './helpers/anthropic';
import { chatBody, chatOutput, chatSetup, count, quiet, row, runMessage, seedAiOp, send, setSpent, type ChatSetup } from './helpers/chat';
import { fakeFingerprintFile } from './helpers/customEssay';
import { zhDecoyFingerprints } from './helpers/zh';

const fp = vi.hoisted(() => ({ file: {} as Record<string, unknown> }));
vi.mock('../src/generated/d8-fingerprints.json', () => ({ default: fp.file }));
const zh = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../src/assist/subjects/chinese/d8', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/assist/subjects/chinese/d8')>();
  return { ...actual, requireZhFingerprints: async () => zh.value, zhFingerprints: () => zh.value };
});

beforeEach(() => {
  for (const k of Object.keys(fp.file)) delete fp.file[k];
  Object.assign(fp.file, fakeFingerprintFile());
  resetD8ForTests();
  zh.value = zhDecoyFingerprints();
});

const configOf = (s: ChatSetup) => loadConfig(s.env);
const chatMicros = (s: ChatSetup) => reserveMicros(taskConfig('assist_chat', configOf(s)));

/** 直接預扣一個任務（和端點用同一組參數）。 */
function reserve(s: ChatSetup, task: AiTask, user = s.user) {
  const config = configOf(s);
  const tc = taskConfig(task, config);
  return reserveOp(s.env.DB, {
    opId: crypto.randomUUID(),
    userId: user.id,
    task,
    refId: crypto.randomUUID(),
    points: tc.points,
    usdMicros: reserveMicros(tc),
    family: tc.family,
    limits: userLimits(config, user),
    site: siteLimitsFor(config, task),
    nowMs: Date.now(),
  });
}

const DAY_FULL = { status: 503, body: { error: { code: 'site_budget', reason: 'chat_budget_day', message: '今天的聊天額度用完了，明天再來；查單字和找練習照常' } } };
const BUSY = { status: 429, body: { error: { code: 'busy', reason: 'chat_busy', message: '現在很多人在用聊天，請等一下再送出；查單字和找練習照常' } } };
/** 一次付費的截斷：輸入照估計全部寫快取、輸出用滿，也就是最貴的一次產生。 */
const truncated = (fake: FakeAnthropic) => fake.json(chatOutput(), { stopReason: 'max_tokens', inputTokens: 0, cacheWrite1h: 13_000, outputTokens: 4_000 });

describe('聊天最多用到全站預算的 60%', () => {
  it('上限的算法：每天 12、每月 240 美元；只有聊天比較低；小數與 0 都不出錯', () => {
    const config = configOf(chatSetup());
    expect(CHAT_BUDGET_PERCENT).toBe(60);
    expect(siteLimitsFor(config, 'assist_chat')).toEqual({ day: 12_000_000, month: 240_000_000 });
    for (const task of AI_TASKS) if (task !== 'assist_chat') expect(siteLimitsFor(config, task), task).toEqual(siteLimitsMicros(config));
    expect(siteLimitsFor(configOf(chatSetup({ AI_BUDGET_SITE_USD_DAY: '0.000001' })), 'assist_chat').day).toBe(0);
  });

  it('今日邊界：剛好用到上限可以，多 1 微美元就擋；不預扣、不留下對話；作文批改照常', async () => {
    const s = chatSetup();
    setSpent(s, 12_000_000 - chatMicros(s) + 1);
    expect(await send(s, 'POST', '/threads', chatBody())).toMatchObject(DAY_FULL);
    expect([count(s.env, 'ai_ops'), count(s.env, 'assist_cases'), s.env.AI_QUEUE.sent.length]).toEqual([0, 0, 0]);
    expect((await quiet(() => call(s.env, s.user, 'GET', '/api/ai/quota'))).body).toMatchObject({ chat: { budget_available: false }, site: { budget_available: true } });
    expect(await reserve(s, 'essay_grade')).toEqual({ ok: true });

    const t = chatSetup();
    setSpent(t, 12_000_000 - chatMicros(t));
    expect((await quiet(() => call(t.env, t.user, 'GET', '/api/ai/quota'))).body.chat).toEqual({ budget_available: true });
    expect((await send(t, 'POST', '/threads', chatBody())).status).toBe(202);
  });

  it('本月邊界：說「下個月」；今日與本月都滿時也說下個月', async () => {
    const s = chatSetup({ AI_BUDGET_SITE_USD_MONTH: '20' });
    setSpent(s, 12_000_000 - chatMicros(s) + 1);
    expect(await send(s, 'POST', '/threads', chatBody())).toMatchObject({ status: 503, body: { error: { code: 'site_budget', reason: 'chat_budget_month', message: '這個月的聊天額度用完了，下個月再來；查單字和找練習照常' } } });
  });

  it('接著問也擋；已經送出的那一則照常完成並結算', async () => {
    const s = chatSetup();
    const { thread_id: id } = (await send(s, 'POST', '/threads', chatBody())).body;
    setSpent(s, 19_000_000);
    const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(chatOutput()));
    await runMessage(s, fake);
    expect((await send(s, 'GET', `/threads/${id}`)).body.messages[0].status).toBe('done');
    expect(await send(s, 'POST', `/threads/${id}/messages`, chatBody())).toMatchObject(DAY_FULL);
  });

  it('很多人同時送：預扣加起來不超過 60%；之後其他任務可以用到 100%', async () => {
    const s = chatSetup();
    const cost = chatMicros(s);
    // 只剩 3 則的額度，10 位學生同時送。
    setSpent(s, 12_000_000 - cost * 3 - 5);
    const users = Array.from({ length: 10 }, () => seedUser(s.env.DB));
    const res = await Promise.all(users.map((u, i) => send(s, 'POST', '/threads', chatBody({ text: `第 ${i} 個問題` }), u)));
    expect(res.filter((r) => r.status === 202)).toHaveLength(3);
    // 已結算的還放得下：只是被進行中的預扣擠到，說稍等，不說今天用完。
    for (const r of res.filter((x) => x.status !== 202)) expect(r).toMatchObject(BUSY);
    expect((await quiet(() => call(s.env, seedUser(s.env.DB), 'GET', '/api/ai/quota'))).body.chat).toEqual({ budget_available: true });
    expect(row(s.env, "SELECT SUM(usd_reserved_micros) AS n FROM ai_ops WHERE status = 'reserved'").n).toBe(cost * 3);

    let essays = 0;
    let last: unknown;
    for (;;) {
      last = await reserve(s, 'essay_grade', seedUser(s.env.DB));
      if (!(last as { ok: boolean }).ok) break;
      essays += 1;
    }
    expect(last).toEqual({ ok: false, code: 'site_budget' });
    const essay = reserveMicros(taskConfig('essay_grade', configOf(s)));
    expect(essays).toBe(Math.floor((20_000_000 - 12_000_000 + 5) / essay));
    expect(essays).toBeGreaterThan(5);
  });

  it('管理員與 unlimited 等級同樣受 60% 限制', async () => {
    for (const over of [{ role: 'admin' as const }, { aiTier: 'unlimited' as const }]) {
      const s = chatSetup();
      s.user = seedUser(s.env.DB, over);
      setSpent(s, 12_000_000);
      expect(await send(s, 'POST', '/threads', chatBody()), JSON.stringify(over)).toMatchObject(DAY_FULL);
      expect(await reserve(s, 'translation_grade')).toEqual({ ok: true });
    }
  });

  it('全站暫停與同時任務數仍然優先，代碼不變', async () => {
    const s = chatSetup();
    seedAiOp(s, { status: 'reserved' });
    seedAiOp(s, { status: 'reserved', task: 'essay_grade' });
    expect(await send(s, 'POST', '/threads', chatBody())).toMatchObject({ status: 429, body: { error: { code: 'busy' } } });
    setSpent(s, 12_000_000);
    s.env.DB.sqlite.exec('UPDATE ai_budget_daily SET paused = 1');
    expect(await send(s, 'POST', '/threads', chatBody())).toMatchObject({ status: 503, body: { error: { code: 'ai_paused' } } });
  });
});

describe('進行中的聊天', () => {
  const students = (s: ChatSetup, n: number) => Promise.all(Array.from({ length: n }, (_, i) => send(s, 'POST', '/threads', chatBody({ text: `第 ${i} 個問題` }), seedUser(s.env.DB))));

  it('每一則都用掉重試：當天的花費剛好不超過 60%', async () => {
    const s = chatSetup();
    const cost = chatMicros(s);
    setSpent(s, 12_000_000 - cost * 6);
    const accepted = (await students(s, 12)).filter((r) => r.status === 202);
    expect(accepted).toHaveLength(6);
    const fake: FakeAnthropic = new FakeAnthropic(() => truncated(fake));
    for (const r of accepted) await runMessage(s, fake, { opId: r.body.op_id });
    expect(fake.requests).toHaveLength(6 * CHAT_PAID_ATTEMPTS);
    expect(row(s.env, 'SELECT online_usd_micros AS n FROM ai_budget_daily').n).toBe(12_000_000);
    expect(await send(s, 'POST', '/threads', chatBody())).toMatchObject(DAY_FULL);
  });

  it(`全站同時最多 ${CHAT_ACTIVE_LIMIT} 則：再送說稍等，批改照常；做完一則就能再送`, async () => {
    const s = chatSetup();
    const res = await students(s, CHAT_ACTIVE_LIMIT + 3);
    expect(res.filter((r) => r.status === 202)).toHaveLength(CHAT_ACTIVE_LIMIT);
    for (const r of res.filter((x) => x.status !== 202)) expect(r).toMatchObject(BUSY);
    expect(await reserve(s, 'essay_grade')).toEqual({ ok: true });
    const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(chatOutput()));
    await runMessage(s, fake, { opId: s.env.AI_QUEUE.sent[0]!.op_id });
    expect((await send(s, 'POST', '/threads', chatBody({ text: '換我' }), seedUser(s.env.DB))).status).toBe(202);
  });

  it('同時處理數的上限配得上佇列：全部卡到逾時，排在後面的批改也在被收回之前輪到', () => {
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    const concurrency = Number(/^max_concurrency = (\d+)/m.exec(toml)?.[1]);
    const tc = taskConfig('assist_chat', configOf(chatSetup()));
    const worstSeconds = (Math.ceil(CHAT_ACTIVE_LIMIT / concurrency) * tc.timeoutMs * (tc.maxRetries + 1)) / 1000;
    expect(worstSeconds).toBeLessThan(STALE_RESERVE_SECONDS);
  });

  it('付費的截斷和 API 錯誤交錯：跨投遞最多付費兩次，花費不超過預扣', async () => {
    const s = chatSetup();
    const { op_id } = (await send(s, 'POST', '/threads', chatBody())).body;
    // 每次投遞：第一次呼叫付費截斷，重試遇到 529（SDK 自己再試兩次）。
    let paid = 0;
    let afterPaid = false;
    const fake: FakeAnthropic = new FakeAnthropic(() => {
      if (afterPaid) return errorResponse(529, 'overloaded_error', 'overloaded');
      afterPaid = true;
      paid += 1;
      return truncated(fake);
    });
    for (let attempts = 1; attempts <= 4; attempts += 1) {
      afterPaid = false;
      await runMessage(s, fake, { opId: op_id, attempts });
    }
    expect(paid).toBe(CHAT_PAID_ATTEMPTS);
    const op = row(s.env, 'SELECT status, refund_reason, usd_actual_micros, usd_reserved_micros FROM ai_ops');
    expect(op).toMatchObject({ status: 'refunded', refund_reason: 'max_tokens' });
    expect(op.usd_actual_micros).toBeLessThanOrEqual(op.usd_reserved_micros);
  });

  it('付費兩次之後又被重送（處理途中中斷）：不再呼叫，直接退還', async () => {
    const s = chatSetup();
    const { op_id } = (await send(s, 'POST', '/threads', chatBody())).body;
    for (const stop of ['end_turn', 'max_tokens']) {
      s.env.DB.sqlite.prepare("INSERT INTO ai_calls (op_id, channel, workspace, task, model, prompt_version, pricing_version, stop_reason, cost_micros, tw_day) VALUES (?, 'online', 'online', 'assist_chat', 'm', 'p', 'v', ?, 5, '2026-01-01')").run(op_id, stop);
    }
    const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(chatOutput()));
    await runMessage(s, fake);
    expect(fake.requests).toHaveLength(0);
    expect(row(s.env, 'SELECT status, refund_reason FROM ai_ops')).toEqual({ status: 'refunded', refund_reason: 'max_tokens' });
  });

  it(`一位使用者今天用到聊天額度的 ${CHAT_USER_ALERT_PERCENT}%：通知管理員一次，不擋`, async () => {
    const s = chatSetup();
    const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(chatOutput(), { inputTokens: 1_000, outputTokens: 500 }));
    const events = () => s.env.DB.sqlite.prepare("SELECT detail_json FROM ops_events WHERE kind = 'chat_user_heavy'").all() as { detail_json: string }[];
    const ask = async (text: string) => {
      const res = await send(s, 'POST', '/threads', chatBody({ text }));
      expect(res.status).toBe(202);
      await runMessage(s, fake);
    };
    await ask('第一題');
    expect(events()).toHaveLength(0);
    const id = seedAiOp(s, { status: 'settled' });
    s.env.DB.sqlite.prepare('UPDATE ai_ops SET usd_actual_micros = ? WHERE id = ?').run((12_000_000 * CHAT_USER_ALERT_PERCENT) / 100, id);
    await ask('第二題');
    await ask('第三題');
    expect(events()).toHaveLength(1);
    expect(Object.keys(JSON.parse(events()[0]!.detail_json)).sort()).toEqual(['percent', 'usd_micros', 'user_ref']);
  });
});

describe('內容退還：聊天和其他功能分開算', () => {
  const refunds = (s: ChatSetup, n: number, task: string, reason = 'refusal') => {
    for (let i = 0; i < n; i += 1) seedAiOp(s, { task, status: 'refunded', reason });
  };

  it(`聊天退還到每天 ${CHAT_REFUNDS_PER_DAY} 次才擋，有自己的 reason；作文批改照常`, async () => {
    const s = chatSetup();
    refunds(s, CHAT_REFUNDS_PER_DAY - 1, 'assist_chat');
    refunds(s, 20, 'assist_chat', 'api_error'); // 系統原因不算
    expect((await send(s, 'POST', '/threads', chatBody())).status).toBe(202);
    s.env.DB.sqlite.exec("UPDATE ai_ops SET status = 'settled', points_charged = 0 WHERE status = 'reserved'");
    refunds(s, 1, 'assist_chat');
    const blocked = await send(s, 'POST', '/threads', chatBody({ text: '另一題' }));
    expect(blocked).toMatchObject({ status: 429, body: { error: { code: 'rate_limited', reason: 'chat_refunds' } } });
    expect(blocked.body.error.message).toContain('查單字和找練習照常');
    expect(await reserve(s, 'essay_grade')).toEqual({ ok: true });
    expect(row(s.env, "SELECT json_extract(detail_json, '$.task') AS task, json_extract(detail_json, '$.limit') AS n FROM ops_events WHERE kind = 'ai_refund_limit'")).toEqual({ task: 'assist_chat', n: CHAT_REFUNDS_PER_DAY });
  });

  it('其他功能的退還到了上限：聊天照常；兩邊各寫一筆事件', async () => {
    const s = chatSetup();
    refunds(s, AI_REFUNDS_PER_DAY, 'essay_grade');
    expect(await reserve(s, 'essay_grade')).toEqual({ ok: false, code: 'refund_limit' });
    expect((await send(s, 'POST', '/threads', chatBody())).status).toBe(202);
  });

  it('管理員沒有退還上限', async () => {
    const s = chatSetup({}, 'admin');
    refunds(s, 50, 'assist_chat');
    expect((await send(s, 'POST', '/threads', chatBody())).status).toBe(202);
  });
});

describe('0 點的操作', () => {
  it('回收卡住的預扣：退還 0 點，全站預算空出來，可以再送', async () => {
    const s = chatSetup();
    await send(s, 'POST', '/threads', chatBody());
    s.env.DB.sqlite.exec('UPDATE ai_ops SET created_at = created_at - 90000');
    await quiet(() => reclaimStaleOps(s.env.DB, Date.now()));
    expect(row(s.env, 'SELECT status, points_reserved, points_charged FROM ai_ops')).toEqual({ status: 'refunded', points_reserved: 0, points_charged: 0 });
    expect((await send(s, 'POST', '/threads', chatBody())).status).toBe(202);
  });
});
