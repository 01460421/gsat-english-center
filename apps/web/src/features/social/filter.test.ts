import { socialItems } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { filterSections, itemLevel, parseFilter } from './filter';
import { MINI_SOCIAL } from './testFixtures';

const labels = (subject: string | null, level: string | null) => {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (level) params.set('level', level);
  return socialItems({ sections: filterSections(MINI_SOCIAL.sections, parseFilter(params)) }).map((i) => i.label);
};

describe('分科與難度篩選', () => {
  it('難度的界線用四捨五入後的答對率；沒有統計就沒有難度', () => {
    const at = (P: number) => itemLevel({ stats: { P, D: 0 } });
    expect([at(0.39), at(0.4), at(0.69), at(0.7)]).toEqual(['hard', 'medium', 'medium', 'easy']);
    // 0.57 * 100 之類的浮點誤差不會讓題目掉到別的難度。
    expect(at(0.7 - 1e-12)).toBe('easy');
    expect(itemLevel({ stats: null })).toBeNull();
  });

  it('依分科、難度、兩者一起篩；空的題組拿掉', () => {
    expect(labels(null, null)).toEqual(['1', '2', '3', '4', '5']);
    expect(labels('geography', null)).toEqual(['2', '4']);
    expect(labels('history', null)).toEqual(['1', '5']);
    expect(labels(null, 'easy')).toEqual(['1', '4']);
    expect(labels('geography', 'hard')).toEqual(['2']);
    expect(labels('civics', 'hard')).toEqual([]);
  });

  it('網址參數不認得時當成沒有篩選', () => {
    expect(labels('chemistry', 'impossible')).toHaveLength(5);
  });
});
