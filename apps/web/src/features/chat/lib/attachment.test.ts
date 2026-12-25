import { describe, expect, it } from 'vitest';
import { parseAbout, subjectOfAbout } from './attachment';

describe('帶進聊天的題目', () => {
  it('單元題：選項可以是數字，多選用 answer；選填不帶作答', () => {
    const ref = 'unit:ma.exp_log.b1#1';
    expect(parseAbout({ ref, choice: '2' })).toEqual({ ref, choice: '2' });
    expect(parseAbout({ ref, choice: null, answer: ['1', '3', '3', 'x<y'] })).toEqual({ ref, choice: null, answer: ['1', '3'] });
    expect(parseAbout({ ref, choice: null })).toEqual({ ref, choice: null });
    expect(parseAbout({ ref: 'unit:xx.exp_log.b1#1', choice: '2' })).toBeNull();
    expect(subjectOfAbout({ ref })).toBe('math');
    expect(subjectOfAbout({ ref: 'unit:zw.essay.b1#1' })).toBe('chinese');
  });
  it('原本的英文題不變：只收字母，不收 answer', () => {
    const ref = 'exam:gsat-115#1';
    expect(parseAbout({ ref, choice: 'A', answer: ['A'] })).toEqual({ ref, choice: 'A' });
    expect(parseAbout({ ref, choice: '2' })).toEqual({ ref, choice: null });
    expect(parseAbout({ ref: 'nope', choice: 'A' })).toBeNull();
    expect(subjectOfAbout({ ref })).toBe('english');
  });
});
