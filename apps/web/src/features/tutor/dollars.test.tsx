/** 英文題的金額：資料裡寫成 \\$，兩個價錢中間的字不能變成公式，畫面也不能留反斜線（docs/design/one-study.md §7.2 第 18 項）。 */
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnitText } from '../review/components';
import { InlineText, OptionText, Passage, Stem } from './components/TutorText';
import { makeItem } from './testFixtures';

const RAW = 'The coat cost \\$350 last year and \\$420 this year.';
const SEEN = 'The coat cost $350 last year and $420 this year.';
const item = makeItem(1, 'basic', { ref: 'bank:ai.rd.000001@1#1', passage: RAW, stem: RAW });

describe('兩個價錢', () => {
  it.each([
    ['選文', <Passage item={item} />],
    ['題目', <Stem item={item} />],
    ['選項', <OptionText item={item} text={RAW} />],
    ['提示與說明', <InlineText text={RAW} />],
    ['單元頁', <UnitText text={RAW} />],
  ])('%s', (_, node) => {
    const { container } = render(node);
    expect(container.textContent).toContain(SEEN);
    expect(container.querySelector('.katex, [data-tex]')).toBeNull();
  });
});
