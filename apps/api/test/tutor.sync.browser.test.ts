/**
 * 瀏覽器的同步程式（apps/web/src/features/tutor/sync.ts）接真的 /api/tutor/records 與測試資料庫：兩邊各自的測試都用假的對方，
 * 抓不到時鐘不準、筆數到上限、一批太大、換人登入、刪除時還在上傳這些事。
 */
import { TUTOR_LIMITS, type TutorItemReview, type TutorRecord, type TutorUnitCheck } from '@gsat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '../src/auth/session';
import { call, makeEnv, seedUser, type TestEnv } from './helpers/ai';

const DAY = 86_400_000;
class MemoryStorage {
  map = new Map<string, string>();
  getItem = (k: string): string | null => this.map.get(k) ?? null;
  setItem = (k: string, v: string): void => void this.map.set(k, v);
  removeItem = (k: string): void => void this.map.delete(k);
  key = (i: number): string | null => [...this.map.keys()][i] ?? null;
  get length(): number {
    return this.map.size;
  }
}
/** 網站那邊的模組（這個套件的 tsconfig 沒有瀏覽器型別，所以在這裡寫出用到的部分）。 */
interface Store {
  allRecords(): TutorRecord[];
  mergeIn(r: readonly TutorRecord[]): void;
  writeRecord(kind: string, key: string, data: unknown): void;
  clearRecords(withReset: boolean): void;
}
interface Account {
  records: TutorRecord[];
  hasProgress: boolean;
}
interface Sync {
  startSync(user: string, a: Account, merge: boolean): Promise<void>;
  flush(user: string): Promise<void>;
  stopSync(): void;
  lookAtAccount(): Promise<Account>;
  batchesOf(r: readonly TutorRecord[]): TutorRecord[][];
}
const WEB = decodeURIComponent(new URL('../../web/src/features', import.meta.url).pathname);
const g = globalThis as unknown as { localStorage?: MemoryStorage; window?: unknown; fetch: unknown };

let env: TestEnv;
let who: SessionUser;
let puts: TutorRecord[][];
let statuses: number[];
/** 收到 PUT 的回應之後、交給瀏覽器之前要等什麼。 */
let hold: (() => Promise<void>) | null;
const realFetch = g.fetch;

/** 打開一個分頁：同一個 storage 就是同一台裝置，登入的是 who。登出走真的 leave.ts；只有「現在是誰」是假的（真的要 React 的 SessionProvider）。 */
async function open(storage: MemoryStorage): Promise<{ store: Store; sync: Sync; logout: () => Promise<void> }> {
  vi.resetModules();
  let now: { session: 'in' | 'out'; user: string | null } = { session: 'in', user: String(who.id) };
  const watching = new Set<() => void>();
  vi.doMock(`${WEB}/../lib/api.ts`, async (original) => ({ ...(await original<object>()), getSessionNow: () => now, subscribeSession: (f: () => void) => (watching.add(f), () => watching.delete(f)) }));
  g.localStorage = storage;
  g.window = { localStorage: storage, addEventListener: () => undefined, removeEventListener: () => undefined };
  const store = (await import(/* @vite-ignore */ `${WEB}/tutor/store.ts`)) as Store;
  const sync = (await import(/* @vite-ignore */ `${WEB}/tutor/sync.ts`)) as Sync;
  const { leave } = (await import(/* @vite-ignore */ `${WEB}/study/leave.ts`)) as { leave: (path: string, wipe: boolean) => Promise<void> };
  const logout = async (): Promise<void> => {
    await leave('/auth/logout', false);
    now = { session: 'out', user: null };
    for (const f of [...watching]) f();
  };
  return { store, sync, logout };
}
const EMPTY: Account = { records: [], hasProgress: false };
const unit = (stage: number): TutorUnitCheck => ({ stage, due: '2027-01-02', seen: [] });
const item = (stage: number, due: string | null = '2027-01-02'): TutorItemReview => ({ unit: { subject: 'ma', unit: 'exp_log' }, skill: 'laws', stage, due, seen: [], mistake: null });
const account = async (u: SessionUser = who): Promise<TutorRecord[]> => {
  const out: TutorRecord[] = [];
  let cursor: string | null = '0';
  while (cursor !== null) {
    const body = (await call(env, u, 'GET', `/api/tutor/records?cursor=${cursor}`)).body as { records: TutorRecord[]; next_cursor: string | null };
    out.push(...body.records);
    cursor = body.next_cursor;
  }
  return out;
};
const unitStage = (list: readonly TutorRecord[], key = 'ma/exp_log'): number | undefined => (list.find((r) => r.kind === 'unit' && r.key === key)?.data as TutorUnitCheck | undefined)?.stage;

beforeEach(() => {
  env = makeEnv({ TUTOR_SYNC: 'on' });
  who = seedUser(env.DB, { aiStatus: 'none' });
  puts = [];
  statuses = [];
  hold = null;
  g.fetch = async (url: unknown, init: { method?: string; body?: string } = {}) => {
    if (String(url).endsWith('/auth/logout')) return new Response(null, { status: 204 });
    const path = String(url).slice(String(url).indexOf('/api/'));
    const body = init.body ? (JSON.parse(init.body) as { records: TutorRecord[] }) : undefined;
    const r = await call(env, who, init.method ?? 'GET', path, body);
    if (init.method === 'PUT') {
      puts.push(body!.records);
      statuses.push(r.status);
      if (hold) await hold();
    }
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock(`${WEB}/../lib/api.ts`);
  g.fetch = realFetch;
  delete g.localStorage;
  delete g.window;
});

describe('瀏覽器的同步程式 × 真的路由', () => {
  it('時鐘快一天的裝置：同一筆只送一次，也不會蓋掉別台後來的進度', async () => {
    const id = String(who.id);
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    const [fast, other] = [new MemoryStorage(), new MemoryStorage()];
    vi.setSystemTime(now + DAY);
    const a = await open(fast);
    a.store.writeRecord('unit', 'ma/exp_log', unit(1));
    vi.setSystemTime(now);
    await a.sync.startSync(id, EMPTY, true);
    await a.sync.flush(id);
    await a.sync.flush(id);
    expect(puts).toHaveLength(1);
    expect(a.store.allRecords()[0]!.at).toBeLessThanOrEqual(now);

    vi.setSystemTime(now + 3_600_000);
    const b = await open(other);
    await b.sync.startSync(id, await b.sync.lookAtAccount(), true);
    b.store.writeRecord('unit', 'ma/exp_log', unit(3));
    await b.sync.flush(id);

    vi.setSystemTime(now + 7_200_000);
    const again = await open(fast);
    await again.sync.flush(id);
    expect(unitStage(await account())).toBe(3);
    expect(unitStage(again.store.allRecords())).toBe(3);
  });

  it('送出之後又改過：不會被改回舊的時間，新的那次照樣送', async () => {
    const id = String(who.id);
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    const p = await open(new MemoryStorage());
    vi.setSystemTime(now + DAY);
    p.store.writeRecord('unit', 'ma/exp_log', unit(1));
    hold = async () => {
      hold = null;
      p.store.writeRecord('unit', 'ma/exp_log', unit(2));
    };
    vi.setSystemTime(now);
    await p.sync.startSync(id, EMPTY, true);
    expect(unitStage(p.store.allRecords())).toBe(2);
    vi.setSystemTime(now + 1000);
    await p.sync.flush(id);
    expect(unitStage(await account())).toBe(2);
  });

  it('帳號的題目到上限：這台丟掉的舊題帳號也刪，新的題目、單元與計畫照樣存進去', async () => {
    const id = String(who.id);
    const old = Date.now() - DAY;
    for (let k = 0; k < TUTOR_LIMITS.records.item / 100; k += 1) {
      await call(env, who, 'PUT', '/api/tutor/records', { records: Array.from({ length: 100 }, (_, i) => ({ kind: 'item', key: `unit:ma.trig.g${k * 100 + i}#1`, at: old + i, data: item(4, null) })) });
    }
    const p = await open(new MemoryStorage());
    p.store.mergeIn([
      ...Array.from({ length: 150 }, (_, i) => ({ kind: 'item', key: `unit:ma.exp_log.g${i}#1`, at: old + 1000 + i, data: item(0) }) as TutorRecord),
      { kind: 'unit', key: 'ma/exp_log', at: old + 5000, data: unit(1) },
    ]);
    await p.sync.startSync(id, await p.sync.lookAtAccount(), true);
    const saved = await account();
    expect(unitStage(saved)).toBe(1);
    const live = saved.filter((r) => r.kind === 'item' && r.data !== null);
    expect(live).toHaveLength(TUTOR_LIMITS.records.item);
    expect(live.filter((r) => r.key.includes('.exp_log.'))).toHaveLength(150);
  });

  it('伺服器說筆數到上限（429）：後面幾批照送，不會一直卡在同一批', async () => {
    const id = String(who.id);
    const p = await open(new MemoryStorage());
    const old = Date.now() - DAY;
    p.store.mergeIn([...Array.from({ length: 100 }, (_, i) => ({ kind: 'item', key: `unit:ma.exp_log.g${i}#1`, at: old + i, data: item(0) }) as TutorRecord), { kind: 'unit', key: 'ma/exp_log', at: old + 5000, data: unit(1) }]);
    // 帳號在別台裝置同時被塞滿：這台開始同步時看到的還是空的。
    for (let k = 0; k < TUTOR_LIMITS.records.item / 100; k += 1) await call(env, who, 'PUT', '/api/tutor/records', { records: Array.from({ length: 100 }, (_, i) => ({ kind: 'item', key: `unit:ma.trig.g${k * 100 + i}#1`, at: old + i, data: item(1) })) });
    await p.sync.startSync(id, EMPTY, true);
    expect(statuses).toEqual([429, 200]);
    expect(unitStage(await account())).toBe(1);
    await p.sync.flush(id);
    expect(statuses).toHaveLength(2);
  });

  it('100 堂很長的課：依大小分批，每一批伺服器都收', async () => {
    const id = String(who.id);
    const p = await open(new MemoryStorage());
    const attempt = (i: number) => ({ ref: `unit:ma.exp_log.b${10 + i}#1`, rev: '0a1b2c3d', step: 'practice', answer: '1', result: 'correct', tries: 1, hints: 0, guess: false, secs: 140, mistake: null });
    p.store.mergeIn(Array.from({ length: 100 }, (_, i) => ({ kind: 'lesson', key: `ma/exp_log${i}`, at: Date.now() - 1000 + i, data: { mode: 'hard', step: 'done', level: null, attempts: Array.from({ length: 30 }, (_, k) => attempt(k)), current: null, forgot: [], outcome: 'today' } }) as unknown as TutorRecord));
    await p.sync.startSync(id, EMPTY, true);
    expect(statuses.length).toBeGreaterThan(1);
    expect(new Set(statuses)).toEqual(new Set([200]));
    expect(await account()).toHaveLength(100);
  });

  it('伺服器嫌太大（413）：切一半再送', async () => {
    const id = String(who.id);
    const p = await open(new MemoryStorage());
    p.store.mergeIn(Array.from({ length: 8 }, (_, i) => ({ kind: 'item', key: `unit:ma.exp_log.g${i}#1`, at: Date.now() - 1000 + i, data: item(0) }) as TutorRecord));
    const next = g.fetch as (u: unknown, i?: { method?: string; body?: string }) => Promise<Response>;
    const sizes: number[] = [];
    g.fetch = async (u: unknown, init: { method?: string; body?: string } = {}) => {
      if (init.method === 'PUT') {
        const n = (JSON.parse(init.body!) as { records: unknown[] }).records.length;
        sizes.push(n);
        if (n > 2) return new Response(JSON.stringify({ error: { code: 'payload_too_large', message: '太大' } }), { status: 413, headers: { 'content-type': 'application/json' } });
      }
      return next(u, init);
    };
    await p.sync.startSync(id, EMPTY, true);
    expect(sizes).toEqual([8, 4, 2, 2, 4, 2, 2]);
    expect(await account()).toHaveLength(8);
  });

  it('公用電腦：登出後這台的進度清掉；下一位學的東西不會進到上一位的帳號', async () => {
    const [first, second] = [who, seedUser(env.DB, { aiStatus: 'none' })];
    const pc = new MemoryStorage();
    let p = await open(pc);
    p.store.writeRecord('unit', 'ma/exp_log', unit(1));
    await p.sync.startSync(String(first.id), EMPTY, true);
    await p.logout();
    expect([...pc.map.keys()]).toEqual([]);
    expect(p.store.allRecords()).toEqual([]);

    who = second;
    p = await open(pc);
    expect(p.store.allRecords()).toEqual([]);
    p.store.writeRecord('unit', 'ma/trig', unit(2));
    await p.sync.flush(String(second.id));

    who = first;
    p = await open(pc);
    await p.sync.flush(String(first.id));
    expect((await account(first)).map((r) => r.key)).toEqual(['ma/exp_log']);
    expect(await account(second)).toEqual([]);
  });

  it('沒有開同步時登出：進度留在這台但鎖住，下一位看不到，本人再登入就看得到', async () => {
    const [first, second] = [who, seedUser(env.DB, { aiStatus: 'none' })];
    const pc = new MemoryStorage();
    const p = await open(pc);
    p.store.writeRecord('unit', 'ma/exp_log', unit(1));
    await p.logout();
    expect(pc.getItem('gsat-tutor:v1')).toContain('ma/exp_log');
    expect(p.store.allRecords()).toEqual([]);
    who = second;
    expect((await open(pc)).store.allRecords()).toEqual([]);
    who = first;
    expect(unitStage((await open(pc)).store.allRecords())).toBe(1);
  });

  /** 150 題要分兩批；第一批送出去之後伺服器不回應，直到 release。 */
  async function halfway(pc = new MemoryStorage()) {
    const p = await open(pc);
    p.store.mergeIn(Array.from({ length: 150 }, (_, i) => ({ kind: 'item', key: `unit:ma.exp_log.g${i}#1`, at: Date.now() - 1000 + i, data: item(0) }) as TutorRecord));
    let release!: () => void;
    hold = () => new Promise<void>((r) => (release = r));
    const run = p.sync.startSync(String(who.id), EMPTY, true);
    await vi.waitFor(() => expect(statuses).toHaveLength(1));
    return { ...p, run, release: () => ((hold = null), release()) };
  }
  it('上傳到一半時登出，伺服器來得及回應：全部存進帳號才清掉這台的，不會又出現', async () => {
    const pc = new MemoryStorage();
    const p = await halfway(pc);
    const out = p.logout();
    p.release();
    await Promise.all([p.run, out]);
    expect(await account()).toHaveLength(150);
    expect([...pc.map.keys()]).toEqual([]);
    expect(p.store.allRecords()).toEqual([]);
  });
  it('上傳到一半時登出，伺服器沒有回應：等 4 秒就登出，紀錄留在這台並鎖住，之後也不再送', async () => {
    const pc = new MemoryStorage();
    const p = await halfway(pc);
    await p.logout();
    expect(p.store.allRecords()).toEqual([]);
    p.release();
    await p.run.catch(() => undefined);
    expect(statuses).toHaveLength(1);
    expect(p.store.allRecords()).toEqual([]);
    hold = null;
    expect((await open(pc)).store.allRecords()).toHaveLength(150);
  }, 15_000);

  it('上傳到一半時刪除這台的進度：回來的資料不會讓進度又出現，剩下的也不再送', async () => {
    const p = await halfway();
    p.sync.stopSync();
    p.store.clearRecords(false);
    p.release();
    await p.run;
    expect(p.store.allRecords()).toEqual([]);
    expect(statuses).toHaveLength(1);
  });
});
