/** 詳解的行內格式：粗體裡可以有公式；步驟的號碼照原文。 */
import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { MathMarkdown } from './components/MathMarkdown';
import { loadKatex } from './katex';
import { prepareMathDom } from './testSetup';

beforeAll(async () => {
  prepareMathDom();
  await loadKatex();
});

describe('MathMarkdown', () => {
  it('粗體裡有公式：整段是一個 <strong>，不留下星號', () => {
    const { container } = render(<MathMarkdown md="**由 $a>0$ 知** 圖形開口向上，`x` 任意。" />);
    const strong = container.querySelector('strong');
    expect(strong).toHaveTextContent(/^由/);
    expect(strong?.querySelector('.katex')).not.toBeNull();
    expect(container.textContent).not.toContain('**');
    expect(container.querySelector('code')).toHaveTextContent('x');
  });
  it('沒有收尾的 ** 原樣顯示；公式裡的 * 不是粗體', () => {
    const { container } = render(<MathMarkdown md="甲 **乙 $a^{**}$ 丙" />);
    expect(container.querySelector('strong')).toBeNull();
    expect(container.textContent).toContain('甲 **乙');
  });
  it('被公式隔開的步驟接著編號', () => {
    render(<MathMarkdown md={'1. 甲\n\n$$x$$\n\n2. 乙'} />);
    expect(screen.getAllByRole('list').map((l) => l.getAttribute('start'))).toEqual([null, '2']);
  });
});
