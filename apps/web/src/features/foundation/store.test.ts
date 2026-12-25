/** 基礎能力的存放：讀不懂的、不認得的都不可以弄丟（docs/design/one-study.md §2.5、§8）；清掉時要清乾淨。 */
import type { ProgressRow, SkillId } from '@gsat/shared/foundation';
import { emptyRow } from '@gsat/shared/foundation/engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasHalfDone } from '../study/leave';
import { eraseStudyKeys, KEPT_KEY } from '../study/owner';
import { keepText, readKept } from '../tutor/kept';
import { clearRecords } from '../tutor/store';
import { eraseFoundation } from './leave';
import { clearFoundation, exportProgress, foundationState, FOUNDATION_PREFIX, importProgress, resetFoundationStore, savePrefs, saveRows } from './store';
import { fullFor } from './testing';

const HIS = `${FOUNDATION_PREFIX}his`;
const id = (s: string) => `f.his.${s}` as SkillId;
const row = (s: string, at = Date.now()): ProgressRow => ({ ...emptyRow(id(s)), updated_at: at, core: { ...emptyRow(id(s)).core, phase: 'solid', solid_day: '2026-12-20', stage: 1, due: '2026-12-24', at } });
const box = (key = HIS) => JSON.parse(localStorage.getItem(key)!) as { data: Array<{ id: string; core: { phase: string } }> };
const store = (data: unknown) => {
  localStorage.setItem(HIS, JSON.stringify({ v: 1, owner: 'guest', data }));
  resetFoundationStore();
};
beforeEach(() => {
  localStorage.clear();
  resetFoundationStore();
});

describe('讀不懂、不認得的', () => {
  it('整份壞掉：原文先另外留著，才寫新的', () => {
    localStorage.setItem(HIS, '{"v":1,"owner":"guest","data":[{"id":"f.his.tw');
    resetFoundationStore();
    saveRows([row('timeline')]);
    expect(box().data.map((r) => r.id)).toEqual([id('timeline')]);
    expect(readKept()).toMatchObject([{ from: HIS, text: '{"v":1,"owner":"guest","data":[{"id":"f.his.tw' }]);
  });
  it('原文留不下來：不覆蓋，這次的留在記憶體', () => {
    localStorage.setItem(HIS, 'broken');
    resetFoundationStore();
    const back = fullFor(KEPT_KEY);
    saveRows([row('timeline')]);
    expect(localStorage.getItem(HIS)).toBe('broken');
    expect(foundationState().rows.has(id('timeline'))).toBe(true);
    back();
    // 空間有了：下一次寫別科時一起存好。
    savePrefs({ subjects: ['his'] });
    saveRows([{ ...row('x'), id: 'f.zh.locate' as SkillId }]);
    expect(box().data.map((r) => r.id)).toEqual([id('timeline')]);
    expect(readKept()).toHaveLength(1);
  });
  it('比較新的版本寫的列：不顯示，寫回去時原樣留著', () => {
    const newer = { ...row('tw-periods'), core: { ...row('tw-periods').core, phase: 'mastered' }, extra: 1 };
    store([row('timeline'), newer, { nonsense: true }]);
    expect([...foundationState().rows.keys()]).toEqual([id('timeline')]);
    saveRows([row('modern-asia')]);
    expect(box().data).toHaveLength(4);
    expect(box().data).toContainEqual(newer);
    expect(box().data).toContainEqual({ nonsense: true });
    // 退版後又練了同一個能力：兩列都在。
    saveRows([row('tw-periods')]);
    expect(box().data.filter((r) => r.id === id('tw-periods')).map((r) => r.core.phase).sort()).toEqual(['mastered', 'solid']);
  });
  it('選的科目壞掉也先留著', () => {
    localStorage.setItem(`${FOUNDATION_PREFIX}prefs`, '{"v":1,"owner":"guest","data":[1');
    resetFoundationStore();
    savePrefs({ subjects: ['math'] });
    expect(readKept()).toMatchObject([{ from: `${FOUNDATION_PREFIX}prefs` }]);
    expect(foundationState().prefs.subjects).toEqual(['math']);
  });
  it('沒存進去的，別的分頁寫了別的之後還在', () => {
    const back = fullFor(HIS);
    saveRows([row('timeline')]);
    window.dispatchEvent(new StorageEvent('storage', { key: `${FOUNDATION_PREFIX}zh`, newValue: '{}' }));
    expect(foundationState().rows.has(id('timeline'))).toBe(true);
    back();
  });
});

describe('清掉', () => {
  it('只清單元的：基礎能力和它讀不懂的那一份留著；一起清就都不留', () => {
    keepText(HIS, 'a');
    keepText('gsat-tutor:v1', 'b');
    saveRows([row('timeline')]);
    clearRecords(false);
    expect(readKept().map((k) => k.from)).toEqual([HIS]);
    keepText('gsat-tutor:v1', 'b');
    eraseStudyKeys(false);
    expect(readKept().map((k) => k.from)).toEqual([HIS]);
    expect(localStorage.getItem(HIS)).not.toBeNull();
    eraseStudyKeys(true);
    expect(localStorage.length).toBe(0);
    expect(foundationState().rows.size).toBe(0);
  });
  it('登出前的提醒：今天的複習做到一半的基礎能力也算', () => {
    const session = (done: unknown[]) => localStorage.setItem(`${FOUNDATION_PREFIX}session`, JSON.stringify({ v: 1, owner: 'guest', data: { done } }));
    session([]);
    expect(hasHalfDone()).toBe(false);
    session([{ id: id('timeline'), correct: true, hints: 0 }]);
    expect(hasHalfDone()).toBe(true);
  });
});

describe('匯出、匯入', () => {
  it('選過的科目和自己指定的能力一起帶過去；這台比較新的不蓋掉', () => {
    savePrefs({ subjects: ['math', 'his'], picked: [id('timeline')] });
    saveRows([row('timeline')]);
    const text = exportProgress();
    localStorage.clear();
    resetFoundationStore();
    expect(importProgress(text)).toEqual({ skills: 1, saved: true });
    expect(foundationState().prefs).toMatchObject({ subjects: ['math', 'his'], picked: [id('timeline')] });
    savePrefs({ subjects: ['en'] });
    importProgress(text);
    expect(foundationState().prefs.subjects).toEqual(['en']);
  });
  it('檔案不對是 null；存不進去照實說', () => {
    expect(importProgress('{}')).toBeNull();
    saveRows([row('timeline')]);
    const text = exportProgress();
    localStorage.clear();
    resetFoundationStore();
    const back = fullFor(HIS);
    expect(importProgress(text)).toEqual({ skills: 1, saved: false });
    back();
  });
});

it.each([['按清除', clearFoundation], ['登出', eraseFoundation]])('%s：瀏覽器刪到一半重排鍵的順序，也一個都不漏', (_, clear) => {
  const map = new Map([...['his', 'math', 'en', 'prefs', 'session'].map((s) => `${FOUNDATION_PREFIX}${s}`), 'gsat-other'].map((k) => [k, '{}']));
  const full = map.size;
  // 每刪掉一個，剩下的就往後轉一格；瀏覽器真的會重排。
  vi.stubGlobal('localStorage', {
    get length() {
      return map.size;
    },
    key: (i: number) => (i < map.size ? [...map.keys()][(i + full - map.size) % map.size]! : null),
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  });
  clear();
  expect([...map.keys()]).toEqual(['gsat-other']);
});
