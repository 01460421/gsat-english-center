/**
 * 作答紀錄：存進 localStorage、重新開啟後續作、壞掉的紀錄不採用、鎖定規則（練習模式看過答案、交卷後）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AttemptStore,
  attemptProgress,
  attemptStorageKey,
  clearAttempt,
  createAttempt,
  loadAttempt,
  parseAttempt,
  saveAttempt,
} from './attempt';

const NOW = new Date('2026-10-08T01:00:00.000Z');

afterEach(() => {
  window.localStorage.clear();
});

describe('儲存與續作', () => {
  it('作答會立刻寫進 localStorage，重新建立 store 時接續原本的答案與用時', () => {
    const first = new AttemptStore(createAttempt('gsat-115', 'exam', 6000, NOW));
    first.setAnswer('1', 'B');
    first.setAnswer('49', ['A', 'D']);
    first.setAnswer('中譯英1', 'More and more teachers...');
    first.setElapsed(125.7);

    const saved = loadAttempt('gsat-115');
    expect(saved).not.toBeNull();
    const resumed = new AttemptStore(saved ?? createAttempt('gsat-115', 'exam', 6000));
    expect(resumed.getState()).toMatchObject({
      mode: 'exam',
      timeLimitSec: 6000,
      elapsedSec: 125,
      answers: { '1': 'B', '49': ['A', 'D'], 中譯英1: 'More and more teachers...' },
      submittedAt: null,
    });
  });

  it('每份考卷各自一個鍵，互不影響', () => {
    new AttemptStore(createAttempt('gsat-115', 'practice', null)).setAnswer('1', 'A');
    new AttemptStore(createAttempt('ast-110', 'practice', null)).setAnswer('1', 'C');
    expect(loadAttempt('gsat-115')?.answers['1']).toBe('A');
    expect(loadAttempt('ast-110')?.answers['1']).toBe('C');
  });

  it('可以換存放位置（模擬考用自己的鍵），不會寫到歷屆試題的紀錄', () => {
    const saved: unknown[] = [];
    const persistence = { save: (s: unknown) => (saved.push(s), true) };
    const store = AttemptStore.start('gsat-115', 'exam', 6000, persistence);
    store.setAnswer('1', 'B');
    expect(saved).toHaveLength(2);
    expect(saved.at(-1)).toMatchObject({ examId: 'gsat-115', answers: { '1': 'B' } });
    expect(loadAttempt('gsat-115')).toBeNull();
    const failing = new AttemptStore(createAttempt('gsat-115', 'exam', 6000), true, { save: () => false });
    failing.setAnswer('1', 'A');
    expect(failing.persisted).toBe(false);
  });

  it('清除後就沒有紀錄', () => {
    new AttemptStore(createAttempt('gsat-115', 'practice', null)).setAnswer('1', 'A');
    clearAttempt('gsat-115');
    expect(loadAttempt('gsat-115')).toBeNull();
    expect(window.localStorage.getItem(attemptStorageKey('gsat-115'))).toBeNull();
  });

  it('壞掉、舊版或別份考卷的紀錄不採用', () => {
    const key = attemptStorageKey('gsat-115');
    window.localStorage.setItem(key, '{not json');
    expect(loadAttempt('gsat-115')).toBeNull();
    window.localStorage.setItem(key, JSON.stringify({ ...createAttempt('gsat-115', 'exam', 60), v: 0 }));
    expect(loadAttempt('gsat-115')).toBeNull();
    window.localStorage.setItem(key, JSON.stringify(createAttempt('gsat-114', 'exam', 60)));
    expect(loadAttempt('gsat-115')).toBeNull();
    window.localStorage.setItem(key, JSON.stringify({ ...createAttempt('gsat-115', 'exam', 60), answers: { '1': 3 } }));
    expect(loadAttempt('gsat-115')).toBeNull();
    window.localStorage.setItem(key, JSON.stringify({ ...createAttempt('gsat-115', 'exam', 60), mode: 'cheat' }));
    expect(loadAttempt('gsat-115')).toBeNull();
  });

  it('parseAttempt 接受合法的紀錄（含已交卷的結果）', () => {
    const state = { ...createAttempt('gsat-115', 'exam', 60, NOW), submittedAt: NOW.toISOString(), submitReason: 'timeout', result: { earned: 52.5, autoMax: 72 } };
    expect(parseAttempt(JSON.parse(JSON.stringify(state)), 'gsat-115')).toEqual(state);
  });

  it('開始作答時立刻存檔：還沒作答就重新整理也能接回模式與時間限制', () => {
    AttemptStore.start('gsat-115', 'exam', 4800);
    expect(loadAttempt('gsat-115')).toMatchObject({ mode: 'exam', timeLimitSec: 4800, answers: {} });
  });

  it('localStorage 不能用（無痕模式）時照樣可以作答，只是標記為未儲存', () => {
    // 換掉整個 localStorage（happy-dom 的 Storage 是 Proxy，對原型的 spy 攔不到）；setup.ts 的 unstubAllGlobals 會還原。
    const quota = () => {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    };
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: quota, removeItem: () => undefined, clear: () => undefined });
    const store = AttemptStore.start('gsat-115', 'practice', null);
    expect(store.persisted).toBe(false);
    store.setAnswer('1', 'B');
    expect(store.getState().answers['1']).toBe('B');
    expect(store.persisted).toBe(false);
    expect(saveAttempt(store.getState())).toBe(false);
  });

  it('列表頁的進度摘要', () => {
    expect(attemptProgress('gsat-115')).toBeNull();
    const store = new AttemptStore(createAttempt('gsat-115', 'exam', 60));
    store.setAnswer('1', 'B');
    store.setAnswer('2', 'C');
    expect(attemptProgress('gsat-115')).toEqual({ status: 'in_progress', mode: 'exam', answered: 2 });
    store.submit('manual', { earned: 2, autoMax: 72 });
    expect(attemptProgress('gsat-115')).toEqual({ status: 'submitted', mode: 'exam', result: { earned: 2, autoMax: 72 } });
  });
});

describe('作答規則', () => {
  it('清空答案（空字串、空陣列）會從紀錄移除', () => {
    const store = new AttemptStore(createAttempt('gsat-115', 'practice', null));
    store.setAnswer('47', 'innovation');
    store.setAnswer('47', '');
    store.setAnswer('49', ['A']);
    store.setAnswer('49', []);
    store.setAnswer('21', 'E');
    store.setAnswer('21', null);
    expect(store.getState().answers).toEqual({});
  });

  it('練習模式：看過答案的題目鎖住，其他題照常作答', () => {
    const store = new AttemptStore(createAttempt('gsat-115', 'practice', null));
    store.setAnswer('1', 'A');
    store.reveal(['1']);
    store.setAnswer('1', 'B');
    store.setAnswer('2', 'C');
    expect(store.getState().answers).toEqual({ '1': 'A', '2': 'C' });
    expect(store.isLocked('1')).toBe(true);
    expect(store.isLocked('2')).toBe(false);
  });

  it('考試模式不能提前看答案', () => {
    const store = new AttemptStore(createAttempt('gsat-115', 'exam', 60));
    store.reveal(['1']);
    expect(store.getState().revealed).toEqual([]);
  });

  it('交卷後全部鎖住、用時不再變動，重複交卷不會覆蓋第一次的結果', () => {
    const store = new AttemptStore(createAttempt('gsat-115', 'exam', 60));
    store.setAnswer('1', 'A');
    store.setElapsed(30);
    store.submit('timeout', { earned: 0, autoMax: 1 });
    store.setAnswer('1', 'B');
    store.setElapsed(99);
    store.submit('manual', { earned: 1, autoMax: 1 });
    expect(store.getState()).toMatchObject({ answers: { '1': 'A' }, elapsedSec: 30, submitReason: 'timeout', result: { earned: 0, autoMax: 1 } });
  });

  it('練習模式不記時間限制', () => {
    expect(createAttempt('gsat-115', 'practice', 6000).timeLimitSec).toBeNull();
  });

  it('只有內容真的改變才通知訂閱者', () => {
    const store = new AttemptStore(createAttempt('gsat-115', 'practice', null));
    const listener = vi.fn();
    store.subscribe(listener);
    store.setAnswer('1', 'A');
    store.setAnswer('1', 'A');
    store.setAnswer('2', null);
    store.setElapsed(0);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('同一份開在兩個分頁', () => {
  const ID = 'gsat-115';
  /** 兩個分頁各自從同一筆紀錄建立 store；另一個分頁存檔時瀏覽器會發 storage 事件（同一個視窗裡不會自己發）。 */
  const tabs = (mode: 'practice' | 'exam' = 'exam') => {
    const one = AttemptStore.start(ID, mode, 6000);
    const saved = loadAttempt(ID);
    if (!saved) throw new Error('沒有存檔');
    return [one, new AttemptStore(saved)] as const;
  };
  const storageEvent = () => window.dispatchEvent(new StorageEvent('storage', { key: attemptStorageKey(ID) }));
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => void vi.useRealTimers());
  const later = () => vi.advanceTimersByTime(1000);

  it('各寫各的題目、各自計時，兩邊的答案都留著', () => {
    const [one, two] = tabs();
    later();
    one.setAnswer('1', 'A');
    later();
    one.setAnswer('2', 'B');
    later();
    two.setAnswer('3', 'C');
    two.setElapsed(5);
    one.setElapsed(4);
    expect(loadAttempt(ID)).toMatchObject({ answers: { '1': 'A', '2': 'B', '3': 'C' }, elapsedSec: 5 });
    later();
    one.setAnswer('1', null);
    two.setElapsed(9);
    expect(loadAttempt(ID)?.answers).toEqual({ '2': 'B', '3': 'C' });
  });

  it('另一個分頁存檔時畫面跟著更新；沒有人在看就不聽', () => {
    const [one, two] = tabs('practice');
    const listener = vi.fn();
    const stop = two.subscribe(listener);
    later();
    one.reveal(['1']);
    storageEvent();
    expect(two.isLocked('1')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    storageEvent();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    later();
    one.reveal(['2']);
    storageEvent();
    expect(two.getState().revealed).toEqual(['1']);
  });

  it('一邊交卷，另一邊不能再改；計分用兩邊合起來的作答', () => {
    const [one, two] = tabs();
    later();
    one.setAnswer('1', 'A');
    later();
    two.submit('timeout', (answers) => ({ earned: Object.keys(answers).length, autoMax: 9 }));
    later();
    one.setAnswer('2', 'B');
    one.setElapsed(50);
    one.submit('manual', { earned: 0, autoMax: 9 });
    expect(one.getState()).toMatchObject({ answers: { '1': 'A' }, submitReason: 'timeout', result: { earned: 1 } });
    expect(loadAttempt(ID)).toEqual(one.getState());
  });

  it('兩邊都停在開始畫面：後按開始的接著寫，不蓋掉已經寫的', () => {
    const [one] = tabs();
    later();
    one.setAnswer('1', 'A');
    later();
    expect(AttemptStore.start(ID, 'exam', 6000).getState().answers).toEqual({ '1': 'A' });
  });

  it('在別的分頁清除：計時不會把舊紀錄寫回去；那邊重新開始後，這邊換成新的一次', () => {
    const [one, two] = tabs();
    later();
    one.setAnswer('1', 'A');
    two.setElapsed(1);
    clearAttempt(ID);
    two.setElapsed(2);
    expect(loadAttempt(ID)).toBeNull();
    later();
    AttemptStore.start(ID, 'exam', 6000).setAnswer('9', 'D');
    two.setElapsed(3);
    expect(two.getState().answers).toEqual({ '9': 'D' });
  });

  it('舊的成績頁按清除：別的分頁已經重新開始，那一次的作答留著', () => {
    const [one, two] = tabs();
    later();
    one.submit('manual', { earned: 1, autoMax: 2 });
    two.sync();
    expect(clearAttempt(ID, one.getState().startedAt)).toBe(true);
    later();
    AttemptStore.start(ID, 'exam', 6000).setAnswer('3', 'C');
    expect(clearAttempt(ID, two.getState().startedAt)).toBe(false);
    expect(loadAttempt(ID)?.answers).toEqual({ '3': 'C' });
  });

  it('正在看成績時，另一個分頁重新開始不會把成績換掉', () => {
    const [one, two] = tabs();
    later();
    one.submit('manual', { earned: 1, autoMax: 2 });
    two.subscribe(() => undefined);
    storageEvent();
    clearAttempt(ID);
    later();
    AttemptStore.start(ID, 'exam', 6000);
    storageEvent();
    expect(two.getState().submittedAt).not.toBeNull();
  });
});

describe('同一份開在兩個分頁：交卷只記一次、沒改到的題目不重繪、用時算在哪一次', () => {
  const ID = 'gsat-115';
  const open = () => new AttemptStore(loadAttempt(ID) ?? createAttempt(ID, 'exam', 6000));
  /** 瀏覽器只把 storage 事件送給別的分頁；測試自己送。 */
  const fromOtherTab = () => window.dispatchEvent(new StorageEvent('storage', { key: attemptStorageKey(ID) }));

  it('兩邊各寫各的題目，都留著；計時不會把舊的一份整筆寫回去', () => {
    AttemptStore.start(ID, 'exam', 6000);
    const [a, b] = [open(), open()];
    a.setAnswer('1', 'A');
    a.setAnswer('2', 'B');
    b.setAnswer('5', 'C');
    b.setElapsed(3);
    a.setElapsed(2);
    a.setAnswer('1', null);
    expect(loadAttempt(ID)).toMatchObject({ answers: { '2': 'B', '5': 'C' }, elapsedSec: 3 });
    expect(a.getState().answers).toEqual({ '2': 'B', '5': 'C' });
  });

  it('一邊交卷後，另一邊的計時、作答、再交卷都不會改掉', () => {
    AttemptStore.start(ID, 'exam', 6000);
    const [a, b] = [open(), open()];
    a.setAnswer('1', 'A');
    a.submit('manual', { earned: 2, autoMax: 72 });
    b.setElapsed(9);
    b.setAnswer('1', 'D');
    b.submit('timeout', { earned: 0, autoMax: 72 });
    expect(loadAttempt(ID)).toMatchObject({ answers: { '1': 'A' }, submitReason: 'manual', result: { earned: 2, autoMax: 72 } });
    expect(b.getState().submittedAt).not.toBeNull();
    expect([a.submittedHere, b.submittedHere]).toEqual([true, false]);
  });

  it('別的分頁寫入時畫面跟著更新，沒改到的答案沿用原本的物件；沒人訂閱就不聽', () => {
    AttemptStore.start(ID, 'exam', 6000).setAnswer('49', ['A', 'D']);
    const [a, b] = [open(), open()];
    const seen = vi.fn();
    const stop = a.subscribe(seen);
    const before = a.getState().answers['49'];
    b.setAnswer('1', 'C');
    fromOtherTab();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(a.getState().answers).toEqual({ '49': ['A', 'D'], '1': 'C' });
    expect(a.getState().answers['49']).toBe(before);
    fromOtherTab();
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
    b.setAnswer('2', 'C');
    fromOtherTab();
    expect(a.getState().answers['2']).toBeUndefined();
  });

  it('清除之後計時不會把清掉的作答寫回去；另一邊重新開始後，舊的用時不算進新的一次', () => {
    const start = (at: string) => saveAttempt(createAttempt(ID, 'exam', 6000, new Date(at)));
    start('2026-10-08T01:00:00.000Z');
    const old = open();
    old.setAnswer('1', 'A');
    const attempt = old.getState().startedAt;
    clearAttempt(ID);
    old.setElapsed(50, attempt);
    expect(loadAttempt(ID)).toBeNull();
    expect(old.getState()).toMatchObject({ answers: { '1': 'A' }, elapsedSec: 50 });
    start('2026-10-08T02:00:00.000Z');
    old.setElapsed(51, attempt);
    expect(loadAttempt(ID)).toMatchObject({ answers: {}, elapsedSec: 0 });
    expect(old.getState().answers).toEqual({});
  });

  it('停在開始畫面時別的分頁已經寫了：按開始是接續，不蓋掉', () => {
    AttemptStore.start(ID, 'practice', null).setAnswer('1', 'A');
    expect(AttemptStore.start(ID, 'exam', 6000).getState()).toMatchObject({ mode: 'practice', answers: { '1': 'A' } });
  });

  it('別的卷子存檔時不理；依主題挑歷屆題重做時，另一個分頁剛寫的其他題目留著', () => {
    AttemptStore.start(ID, 'practice', null).setAnswer('1', 'A');
    const [a, b] = [open(), open()];
    a.subscribe(() => undefined);
    b.setAnswer('2', 'B');
    b.reveal(['1', '2']);
    window.dispatchEvent(new StorageEvent('storage', { key: attemptStorageKey('gsat-114') }));
    expect(a.getState().revealed).toEqual([]);
    a.reset(['1']);
    expect(loadAttempt(ID)).toMatchObject({ answers: { '2': 'B' }, revealed: ['2'] });
    expect(a.isLocked('1')).toBe(false);
  });
});

describe('onGraded：歷屆題記到單元用', () => {
  it('看答案只給新看的、交卷給 null，各叫一次；別的分頁同步過來的不叫；考試模式不能看答案', () => {
    const calls: unknown[] = [];
    const store = AttemptStore.start('gsat-112', 'practice', null);
    const other = new AttemptStore(loadAttempt('gsat-112')!);
    other.onGraded = () => calls.push('別的分頁');
    store.onGraded = (seen) => calls.push(seen);
    store.reveal(['1', '2']);
    store.reveal(['2', '3']);
    store.reveal(['3']);
    store.submit('manual', { earned: 0, autoMax: 1 });
    store.submit('manual', { earned: 0, autoMax: 1 });
    other.sync();
    expect(calls).toEqual([['1', '2'], ['3'], null]);

    const exam = AttemptStore.start('gsat-111', 'exam', 6000);
    exam.onGraded = (seen) => calls.push(seen);
    exam.reveal(['1']);
    expect(calls).toHaveLength(3);
  });
});
