/** 國文專區的紀錄跟著這台的學習紀錄（study/owner.ts）：別人的不顯示、不寫入；登出、清掉時一起。 */
import { beforeEach, expect, it, vi } from 'vitest';

const LIB = 'gsat-zh-library:v1';
const OWNER = 'gsat-tutor-owner:v1';
let session: { session: string; user: string | null };
let told: (() => void)[];
vi.mock('../../lib/api', async (load) => ({
  ...(await load<object>()),
  getSessionNow: () => session,
  subscribeSession: (f: () => void) => (told.push(f), () => undefined),
}));
const load = async () => {
  vi.resetModules();
  return { store: await import('./store'), owner: await import('../study/owner') };
};
const signIn = (next: typeof session) => {
  session = next;
  for (const f of told) f();
};
const onDisk = () => JSON.parse(localStorage.getItem(LIB) ?? 'null') as { miss: string[] } | null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  session = { session: 'out', user: null };
  told = [];
});

it('登入的人第一次寫入，這台就是他的', async () => {
  session = { session: 'in', user: 'u-a' };
  const { store } = await load();
  expect(store.forgetLibraryMiss('lib:core-x.q01#1')).toBe(true);
  expect(localStorage.getItem(OWNER)).toBe('u-a');
});

it('別人的紀錄：看不到、寫不進去，這次做的只在記憶體；本人登入就看得到原來的', async () => {
  localStorage.setItem(OWNER, 'u-a');
  localStorage.setItem(LIB, JSON.stringify({ miss: ['lib:core-x.q01#1'] }));
  const { store } = await load();
  expect(store.libraryState().miss).toEqual([]);
  expect(store.recordLibraryResults([{ ref: 'lib:core-y.q01#1', result: 'wrong' } as never])).toBe(false);
  expect(store.libraryState().miss).toEqual(['lib:core-y.q01#1']);
  expect(onDisk()?.miss).toEqual(['lib:core-x.q01#1']);
  signIn({ session: 'in', user: 'u-a' });
  expect(store.libraryState().miss).toEqual(['lib:core-x.q01#1']);
  signIn({ session: 'out', user: null });
  expect(store.libraryState().miss).toEqual([]);
});

it('清掉這台的學習紀錄：國文專區一起清；只清已經存到帳號的那些時，國文專區留著並記得是誰的', async () => {
  localStorage.setItem(OWNER, 'u-a');
  localStorage.setItem('gsat-tutor:v1', '[]');
  localStorage.setItem(LIB, JSON.stringify({ miss: ['lib:core-x.q01#1'] }));
  const { store, owner } = await load();
  owner.eraseStudyKeys(false);
  expect(localStorage.getItem('gsat-tutor:v1')).toBeNull();
  expect(onDisk()?.miss).toEqual(['lib:core-x.q01#1']);
  expect(localStorage.getItem(OWNER)).toBe('u-a');
  expect(owner.hasStudyData()).toBe(true);
  owner.eraseStudyKeys(true);
  expect(onDisk()).toBeNull();
  expect(localStorage.getItem(OWNER)).toBeNull();
  expect(store.libraryState().miss).toEqual([]);
});
