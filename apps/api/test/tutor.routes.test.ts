/** 家教進度同步（docs/design/tutor.md §8）：讀寫隔離、合併、上限、刪除全部、到期、匯出、開關。 */
import { TUTOR_CLOCK_SKEW_MS, TUTOR_LIMITS, type TutorItemReview, type TutorLesson, type TutorPlan, type TutorRecord } from '@gsat/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildExport } from '../src/account/export';
import { buildHealth } from '../src/admin/health';
import { purgeTutor, runHousekeeping } from '../src/ai/housekeeping';
import type { SessionUser } from '../src/auth/session';
import { loadConfig } from '../src/config';
import { TUTOR_PURGE_BATCH } from '../src/tutor/repo';
import { acceptRecords, TUTOR_BODY_MAX } from '../src/tutor/routes';
import { call, makeEnv, seedUser, type TestEnv } from './helpers/ai';
import { createTestD1 } from './helpers/d1';

const DAY = 86_400_000;
const T = Date.now() - DAY;
const unit = (at: number, stage = 1, key = 'ma/exp_log'): TutorRecord => ({ kind: 'unit', key, at, data: { stage, due: '2027-01-02', seen: ['unit:ma.exp_log.b01#1'] } });
const review = (stage: number): TutorItemReview => ({ unit: { subject: 'ma', unit: 'exp_log' }, skill: 'log_rule', stage, due: null, seen: [], mistake: null });
const item = (n: number, at = T): TutorRecord => ({ kind: 'item', key: `unit:ma.exp_log.g${n}#1`, at, data: review(0) });
const lesson: TutorLesson = {
  mode: 'full',
  step: 'practice',
  level: 'middle',
  attempts: [{ ref: 'unit:ma.exp_log.b01#1', rev: '0a1b2c3d', step: 'check', answer: ['1', '3'], result: 'partial', tries: 1, hints: 0, guess: false, secs: 40, mistake: null }],
  current: 'unit:ma.exp_log.b02#1',
  forgot: [1],
  outcome: null,
};

function setup(sync = 'on', over: Partial<TestEnv> = {}) {
  const env = makeEnv({ TUTOR_SYNC: sync, ...over });
  // 沒有核准 AI 的學生也能用。
  return { env, user: seedUser(env.DB, { aiStatus: 'none' }) };
}
const URL = '/api/tutor/records';
const put = (env: TestEnv, user: SessionUser | null, records: unknown) => call(env, user, 'PUT', URL, { records });
async function all(env: TestEnv, user: SessionUser): Promise<TutorRecord[]> {
  const res = await call(env, user, 'GET', URL);
  expect(res.status).toBe(200);
  return (res.body as { records: TutorRecord[] }).records;
}
const rows = (env: TestEnv, where = '1') => env.DB.sqlite.prepare(`SELECT * FROM tutor_records WHERE ${where} ORDER BY id`).all() as Array<Record<string, any>>;

afterEach(() => void vi.useRealTimers());

describe('讀寫', () => {
  it('存進去再讀出來是同樣的紀錄；只留認得的欄位，學生打的字不會進資料庫', async () => {
    const { env, user } = setup();
    const secret = '我叫王小明';
    const sent = [{ kind: 'lesson', key: 'ma/exp_log', at: T, data: { ...lesson, note: secret, attempts: [{ ...lesson.attempts[0]!, answer: secret, typed: secret }] } }, unit(T), { ...item(1), extra: secret }];
    const res = await put(env, user, sent);
    expect(res.status).toBe(200);
    const clean = { ...lesson, attempts: [{ ...lesson.attempts[0]!, answer: null }] };
    expect(res.body).toEqual({ records: expect.arrayContaining([{ kind: 'lesson', key: 'ma/exp_log', at: T, data: clean }, unit(T), item(1)]), next_cursor: null });
    expect(await all(env, user)).toHaveLength(3);
    expect(JSON.stringify(rows(env))).not.toContain(secret);
  });

  it('沒登入 401；別人的讀不到、寫不到、刪不到', async () => {
    const { env, user } = setup();
    const other = seedUser(env.DB, { aiStatus: 'none' });
    for (const m of ['GET', 'PUT', 'DELETE']) expect((await call(env, null, m, URL, m === 'PUT' ? { records: [unit(T)] } : undefined)).status, m).toBe(401);
    await put(env, user, [unit(T, 2)]);
    expect(await all(env, other)).toEqual([]);
    expect((await put(env, other, [unit(T + 1, 0)])).body).toEqual({ records: [unit(T + 1, 0)], next_cursor: null });
    expect(await all(env, user)).toEqual([unit(T, 2)]);
    await call(env, other, 'DELETE', URL);
    expect(await all(env, user)).toEqual([unit(T, 2)]);
    // 回應不帶任何使用者的識別。
    expect(JSON.stringify((await call(env, user, 'GET', URL)).body)).not.toContain('user');
  });

  it('不需要 AI 的設定、核准或金鑰；全站 AI 暫停也照常', async () => {
    const { env, user } = setup('on', { ANTHROPIC_API_KEY: undefined, AI_QUEUE: undefined } as unknown as Partial<TestEnv>);
    expect((await put(env, user, [unit(T)])).status).toBe(200);
  });

  it('一筆不對、空的、太多筆、太大：整包 400，一筆都不存', async () => {
    const { env, user } = setup();
    const many = Array.from({ length: TUTOR_LIMITS.syncBatch + 1 }, (_, n) => item(n));
    for (const bad of [[unit(T), { ...unit(T), key: 'xx/nope' }], [unit(T), { ...unit(T), data: { stage: 9 } }], [], many, 'x', [unit(T), null]]) expect((await put(env, user, bad)).status).toBe(400);
    expect((await call(env, user, 'PUT', URL, { records: [unit(T)], user_id: 1 })).status).toBe(400);
    expect((await call(env, user, 'PUT', URL, { records: [unit(T)], pad: 'x'.repeat(TUTOR_BODY_MAX) })).status).toBe(413);
    expect(rows(env)).toEqual([]);
  });

  it('格式允許的最大一份計畫與最長的一堂課都存得下', async () => {
    const { env, user } = setup();
    const long = { subject: 'ma' as const, unit: 'a'.repeat(40) };
    const plan: TutorPlan = {
      input: { minutes: 120, exam_date: '2027-01-22', rest_days: [], paper_day: 0, subjects: ['ma'], units: Array(30).fill(long), focus: ['ma'] },
      days: Array.from({ length: 28 }, () => ({ date: '2027-01-01', tasks: Array.from({ length: 8 }, (_, i) => ({ id: `2027-01-01.${i}`, kind: 'paper_review' as const, subject: 'ma' as const, unit: long, minutes: 240, done: false })) })),
      left_out: Array(200).fill(long),
    };
    const attempt = { ...lesson.attempts[0]!, ref: `unit:ma.${'a'.repeat(40)}.${'b'.repeat(12)}#99` as const, answer: Array(15).fill('1'), mistake: { kind: 'word_meaning' as const, by: 'student' as const } };
    const res = await put(env, user, [{ kind: 'plan', key: 'me', at: T, data: plan }, { kind: 'lesson', key: 'ma/exp_log', at: T, data: { ...lesson, attempts: Array(30).fill(attempt) } }]);
    expect(res.status).toBe(200);
    expect((await all(env, user)).find((r) => r.kind === 'plan')?.data).toEqual(plan);
  });

  it('一頁 200 筆，游標接著拿，不重複也不漏；游標不對是 400', async () => {
    const { env, user } = setup();
    for (let from = 0; from < 250; from += 50) await put(env, user, Array.from({ length: 50 }, (_, n) => item(from + n)));
    const first = (await call(env, user, 'GET', URL)).body as { records: TutorRecord[]; next_cursor: string };
    expect(first.records).toHaveLength(TUTOR_LIMITS.syncPage);
    const second = (await call(env, user, 'GET', `${URL}?cursor=${first.next_cursor}`)).body as { records: TutorRecord[]; next_cursor: null };
    expect(second.next_cursor).toBeNull();
    expect(new Set([...first.records, ...second.records].map((r) => r.key)).size).toBe(250);
    for (const bad of ['x', '-1', "1' OR 1=1", '1e3']) expect((await call(env, user, 'GET', `${URL}?cursor=${encodeURIComponent(bad)}`)).status, bad).toBe(400);
  });
});

describe('合併', () => {
  it('較晚的贏、一樣晚以伺服器為準；重送與換順序結果相同；回應是合併後的樣子', async () => {
    const batches = [[unit(T, 1), item(1)], [unit(T + 5, 2)], [unit(T + 5, 3)], [unit(T + 2, 0), item(2)]];
    const run = async (order: number[]) => {
      const { env, user } = setup();
      for (const i of order) expect((await put(env, user, batches[i]!)).status).toBe(200);
      return (await all(env, user)).sort((a, b) => (a.key < b.key ? -1 : 1));
    };
    const want = await run([0, 1, 2, 3]);
    expect(want.find((r) => r.kind === 'unit')).toEqual(unit(T + 5, 2));
    expect(await run([0, 0, 1, 1, 2, 0, 3, 3])).toEqual(want);
    expect(await run([3, 1, 0, 2])).toEqual(want);
    const { env, user } = setup();
    await put(env, user, [unit(T + 9, 4)]);
    expect((await put(env, user, [unit(T, 1)])).body).toEqual({ records: [unit(T + 9, 4)], next_cursor: null });
    // 同一包裡重複的一筆只留較晚的。
    expect((await put(env, user, [unit(T + 11, 2), unit(T + 10, 1)])).body).toEqual({ records: [unit(T + 11, 2)], next_cursor: null });
  });

  it('重送沒有寫入（updated_at 不變），兩台裝置同時送也一樣', async () => {
    const { env, user } = setup();
    await put(env, user, [unit(T)]);
    env.DB.sqlite.exec('UPDATE tutor_records SET updated_at = 1');
    await put(env, user, [unit(T)]);
    expect(rows(env)[0]).toMatchObject({ updated_at: 1 });
    await Promise.all([put(env, user, [unit(T + 1, 0), item(1)]), put(env, user, [unit(T + 2, 3), item(2)])]);
    expect((await all(env, user)).find((r) => r.kind === 'unit')).toEqual(unit(T + 2, 3));
    expect(rows(env)).toHaveLength(3);
  });

  it('未來的時間：5 分鐘以內照收，超過改成現在，不會永遠贏', () => {
    const now = 1_800_000_000_000;
    const at = (t: number) => acceptRecords([unit(t)], now)[0]!.at;
    expect(at(now + TUTOR_CLOCK_SKEW_MS)).toBe(now + TUTOR_CLOCK_SKEW_MS);
    expect(at(now + TUTOR_CLOCK_SKEW_MS + 1)).toBe(now);
    expect(at(now - 5)).toBe(now - 5);
  });
});

describe('上限', () => {
  it('超過的不收、其他的照存，回 429 assist_limit；刪掉一筆就能再加；總列數（含記號）不超過兩倍', async () => {
    const { env, user } = setup();
    const cap = TUTOR_LIMITS.records.item;
    for (let from = 0; from < cap - 2; from += 83) await put(env, user, Array.from({ length: Math.min(83, cap - 2 - from) }, (_, n) => item(from + n)));
    const over = await put(env, user, [item(1001, T), item(1002, T + 3), item(1003, T + 2), unit(T)]);
    expect(over.status).toBe(429);
    expect(over.body).toMatchObject({ error: { code: 'assist_limit' } });
    const live = () => rows(env, `kind = 'item' AND data_json IS NOT NULL`).map((r) => r.key as string);
    // 最近的先收；單元那一筆不受影響。
    expect(live()).toHaveLength(cap);
    expect(live()).not.toContain(item(1001).key);
    expect(rows(env, `kind = 'unit'`)).toHaveLength(1);
    // 已經有的照樣可以更新；同一包「移除一筆、加一筆」一次成功。
    expect((await put(env, user, [item(0, T + 9)])).status).toBe(200);
    expect((await put(env, user, [item(1001, T + 9), { ...item(0, T + 10), data: null }])).status).toBe(200);
    expect(live()).toHaveLength(cap);
    // 反覆新增再刪除：記號有自己的上限。
    env.DB.sqlite.exec(`INSERT INTO tutor_records (user_id, kind, key, at_ms, data_json, expires_at)
      WITH n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${cap - 1}) SELECT ${user.id}, 'item', 'unit:ma.exp_log.t' || i || '#1', ${T}, NULL, 4000000000 FROM n`);
    expect(rows(env, `kind = 'item'`)).toHaveLength(cap * 2);
    expect((await put(env, user, [{ ...item(2001), data: null }])).status).toBe(200);
    expect((await put(env, user, [{ ...item(1, T + 20), data: null }, item(2002)])).status).toBe(429);
    expect(rows(env, `kind = 'item'`)).toHaveLength(cap * 2);
  });

  it('一包就超過上限：只收到上限為止', async () => {
    const { env, user } = setup();
    const units = (n: number, from: number) => Array.from({ length: n }, (_, i) => unit(T, 1, `ma/u${from + i}`));
    for (const from of [0, 100]) expect((await put(env, user, units(from === 100 ? 90 : 100, from))).status).toBe(200);
    expect((await put(env, user, units(30, 500))).status).toBe(429);
    expect(rows(env)).toHaveLength(TUTOR_LIMITS.records.unit);
  });
});

describe('刪除全部', () => {
  it('留一筆 reset；別的裝置把舊的傳回來不收，回應告訴它有 reset；之後新的照收', async () => {
    const { env, user } = setup();
    // 時鐘快 3 分鐘的裝置存過一筆。
    const ahead = Date.now() + 3 * 60_000;
    await put(env, user, [unit(T), item(1, ahead)]);
    const res = await call(env, user, 'DELETE', URL);
    expect(res.status).toBe(200);
    const left = await all(env, user);
    expect(left).toEqual([{ kind: 'reset', key: 'me', at: ahead, data: {} }]);
    expect(res.body).toEqual({ records: left, next_cursor: null });
    expect((await put(env, user, [unit(T), item(1, ahead)])).body).toEqual({ records: left, next_cursor: null });
    expect((await put(env, user, [unit(ahead + 1, 3)])).body).toMatchObject({ records: expect.arrayContaining([unit(ahead + 1, 3)]) });
  });

  it('上傳 reset 等於刪除全部；帶 null 的 reset 也不會把界線拿掉；較舊的 reset 不影響新的紀錄', async () => {
    const { env, user } = setup();
    await put(env, user, [unit(T, 1), item(1, T + 50)]);
    await put(env, user, [{ kind: 'reset', key: 'me', at: T + 10, data: {} }, item(2, T + 5), item(3, T + 20)]);
    expect((await all(env, user)).map((r) => r.key).sort()).toEqual(['me', item(1).key, item(3).key].sort());
    await put(env, user, [{ kind: 'reset', key: 'me', at: T + 11, data: null }, { kind: 'reset', key: 'me', at: T + 1, data: {} }]);
    expect((await put(env, user, [item(9, T + 11)])).body).toEqual({ records: [{ kind: 'reset', key: 'me', at: T + 11, data: {} }], next_cursor: null });
  });
});

describe('到期', () => {
  it('從最後一次動作算起：過期的讀不到、匯不出來，別的裝置重傳也不會回來', async () => {
    const { env, user } = setup();
    expect((await put(env, user, [unit(Date.now() - 399 * DAY), { kind: 'lesson', key: 'ma/exp_log', at: Date.now() - 181 * DAY, data: lesson }, { ...item(1, Date.now() - 31 * DAY), data: null }])).status).toBe(200);
    expect(rows(env).map((r) => r.kind)).toEqual(['unit']);
    env.DB.sqlite.exec('UPDATE tutor_records SET expires_at = unixepoch() - 1');
    expect(await all(env, user)).toEqual([]);
    expect(await buildExport(env.DB, user.id)).not.toHaveProperty('tutor');
    // 還沒被清掉的過期列不擋同一筆的新紀錄。
    expect((await put(env, user, [unit(T, 2)])).body).toEqual({ records: [unit(T, 2)], next_cursor: null });
  });

  it('housekeeping 每次最多刪 200 列，沒過期的留著；健康頁列出還沒刪的列數', async () => {
    const { env, user } = setup();
    await put(env, user, [unit(T)]);
    env.DB.sqlite.exec(`INSERT INTO tutor_records (user_id, kind, key, at_ms, data_json, expires_at)
      WITH n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 230) SELECT ${user.id}, 'item', 'k' || i, 1, NULL, 1000 FROM n`);
    const expired = async () => (await buildHealth(env, loadConfig(env))).tutor_expired_rows;
    expect(await expired()).toBe(230);
    await runHousekeeping(env.DB, Date.now());
    expect(await expired()).toBe(230 - TUTOR_PURGE_BATCH);
    await runHousekeeping(env.DB, Date.now());
    expect(await expired()).toBe(0);
    expect(await all(env, user)).toEqual([unit(T)]);
  });

  it('清理失敗一天寫一筆維運事件，不影響其他清理；健康頁照常', async () => {
    const env = makeEnv({}, createTestD1());
    env.DB.sqlite.exec('DROP TABLE tutor_records');
    const { error } = console;
    console.error = () => {};
    try {
      expect(await purgeTutor(env.DB, Date.now())).toBe(0);
      await runHousekeeping(env.DB, Date.now());
    } finally {
      console.error = error;
    }
    expect(env.DB.sqlite.prepare(`SELECT severity, detail_json FROM ops_events WHERE kind = 'tutor_purge_failed'`).all()).toHaveLength(1);
    expect(await buildHealth(env, loadConfig(env))).not.toHaveProperty('tutor_expired_rows');
  });
});

describe('匯出、刪帳號、開關', () => {
  it('匯出多一個 tutor，只有自己的；沒有進度時沒有這個欄位', async () => {
    const { env, user } = setup();
    const other = seedUser(env.DB);
    await put(env, user, [unit(T, 2)]);
    expect((await buildExport(env.DB, user.id)).tutor).toEqual({ records: [unit(T, 2)] });
    expect(await buildExport(env.DB, other.id)).not.toHaveProperty('tutor');
  });

  it('off：不收新的（503），讀與刪除照常；admin 只有管理員能存', async () => {
    const { env, user } = setup();
    await put(env, user, [unit(T)]);
    for (const mode of ['off', 'admin', 'typo']) {
      const e = { ...env, TUTOR_SYNC: mode } as TestEnv;
      expect((await put(e, user, [unit(T + 1)])).status, mode).toBe(503);
      expect(await all(e, user)).toEqual([unit(T)]);
    }
    const admin = seedUser(env.DB, { role: 'admin' });
    expect((await put({ ...env, TUTOR_SYNC: 'admin' } as TestEnv, admin, [unit(T)])).status).toBe(200);
    expect((await call({ ...env, TUTOR_SYNC: 'off' } as TestEnv, user, 'DELETE', URL)).status).toBe(200);
    expect((await all(env, user)).map((r) => r.kind)).toEqual(['reset']);
  });

  it('還沒同意新版條款：不能讀寫，但可以刪除', async () => {
    const { env, user } = setup();
    await put(env, user, [unit(T)]);
    const pending = { ...user, consentsCurrent: false };
    expect((await call(env, pending, 'GET', URL)).status).toBe(403);
    expect((await put(env, pending, [unit(T + 1)])).status).toBe(403);
    expect((await call(env, pending, 'DELETE', URL)).status).toBe(200);
  });
});
