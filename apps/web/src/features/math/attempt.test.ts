/** 數學作答紀錄：鍵和英文歷屆試題分開、列表進度、非選擇題自評的讀寫與清除。 */
import { describe, expect, it, vi } from 'vitest';
import { attemptStorageKey } from '../exams/attempt';
import { clearMathAttempt, loadMathAttempt, loadSelfScores, mathAttemptKey, mathProgress, saveSelfScore, saveSelfScores, startMathAttempt } from './attempt';

describe('數學作答紀錄', () => {
  it('存在自己的鍵，不和英文歷屆試題混用', () => {
    const store = startMathAttempt('gsat-matha-115', 'practice', null);
    store.setAnswer('13', ['9', '', '0']);
    expect(mathAttemptKey('gsat-matha-115')).not.toBe(attemptStorageKey('gsat-matha-115'));
    expect(window.localStorage.getItem(attemptStorageKey('gsat-matha-115'))).toBeNull();
    expect(loadMathAttempt('gsat-matha-115')?.answers['13']).toEqual(['9', '', '0']);
  });

  it('選填全部清空、多選全部取消時不算作答', () => {
    const store = startMathAttempt('gsat-matha-115', 'practice', null);
    store.setAnswer('13', ['', '', '']);
    store.setAnswer('7', []);
    expect(mathProgress('gsat-matha-115')).toEqual({ status: 'in_progress', mode: 'practice', answered: 0 });
  });

  it('交卷後列表顯示得分；清除時連自評一起清掉', () => {
    const store = startMathAttempt('gsat-mathb-112', 'exam', 6000);
    store.submit('manual', { earned: 42, autoMax: 85 });
    expect(mathProgress('gsat-mathb-112')).toEqual({ status: 'submitted', mode: 'exam', earned: 42, autoMax: 85 });
    saveSelfScores('gsat-mathb-112', { '19': 4 });
    expect(loadSelfScores('gsat-mathb-112')).toEqual({ '19': 4 });
    clearMathAttempt('gsat-mathb-112');
    expect(mathProgress('gsat-mathb-112')).toBeNull();
    expect(loadSelfScores('gsat-mathb-112')).toEqual({});
  });

  it('別的分頁已經重新開始：清除不刪新的作答與自評；別的分頁清掉的自評不會寫回來', () => {
    saveSelfScores('gsat-mathb-112', { '19': 1, '20': 1 });
    clearMathAttempt('gsat-mathb-112');
    expect(saveSelfScore('gsat-mathb-112', '19', 2, { '19': 1, '20': 1 })).toEqual({ '19': 2 });
    startMathAttempt('gsat-mathb-112', 'practice', null).setAnswer('1', '3');
    expect(clearMathAttempt('gsat-mathb-112', { ...loadMathAttempt('gsat-mathb-112')!, startedAt: '2020-01-01T00:00:00.000Z' })).toBe(false);
    expect(loadMathAttempt('gsat-mathb-112')?.answers).toEqual({ '1': '3' });
    expect(loadSelfScores('gsat-mathb-112')).toEqual({ '19': 2 });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('存不進去');
    });
    expect(saveSelfScore('gsat-mathb-112', '20', 1, { '19': 2 })).toEqual({ '19': 2, '20': 1 });
  });

  it('自評紀錄格式不對時丟掉不合格的值', () => {
    window.localStorage.setItem('gsat-math-self:v1:x', JSON.stringify({ '19': 3, '20': -1, '21': 'a', '22': 1.5 }));
    expect(loadSelfScores('x')).toEqual({ '19': 3 });
    window.localStorage.setItem('gsat-math-self:v1:y', 'not json');
    expect(loadSelfScores('y')).toEqual({});
  });
});
