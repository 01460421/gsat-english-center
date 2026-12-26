/** 逐句閱讀：翻譯預設不出現、換一句就收起、鍵盤操作、標註的狀態。 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Reader, type ReadLine } from './Reader';

const line = (n: number, para = 1): ReadLine => ({ id: `s0${n}`, para, text: `原文${n}。`, translation: `翻譯${n}。`, notes: n === 2 ? [] : [{ term: `詞${n}`, reading: null, note: `解釋${n}` }], subject: null, pattern: null });
const LINES = [line(1), line(2), line(3, 2)];
const sentence = (n: number) => screen.getByRole('button', { name: `原文${n}。` });

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
});

describe('逐句閱讀', () => {
  it('點一句看註解；翻譯要再按一次；換一句就收起來', async () => {
    const user = userEvent.setup();
    render(<Reader lines={LINES} spots={(id) => (id === 's01' ? [{ label: '虛詞「之」', text: '的' }] : [])} />);
    expect(screen.queryByText(/翻譯1/)).toBeNull();
    await user.click(sentence(1));
    expect(screen.getByText('解釋1')).toBeInTheDocument();
    expect(screen.getByText('虛詞「之」：')).toBeInTheDocument();
    expect(sentence(1)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByText(/翻譯1/)).toBeNull();
    await user.click(screen.getByRole('button', { name: '看翻譯' }));
    expect(screen.getByText('翻譯1。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '下一句' }));
    expect(screen.getByText('這一句沒有需要另外解釋的字詞。')).toBeInTheDocument();
    expect(screen.queryByText(/翻譯[12]/)).toBeNull();
    await user.click(screen.getByRole('button', { name: /收起\s*註解/ }));
    expect(sentence(2)).toHaveAttribute('aria-expanded', 'false');
    expect(sentence(2)).toHaveFocus();
  });

  it('鍵盤：只有一句在 Tab 順序裡，方向鍵換句，Enter 打開，Esc 收起', async () => {
    const user = userEvent.setup();
    render(<Reader lines={LINES} spots={() => []} />);
    await user.tab();
    await user.tab();
    expect(sentence(1)).toHaveFocus();
    expect(sentence(2)).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{ArrowRight}');
    expect(sentence(2)).toHaveFocus();
    expect(sentence(2)).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{End}{Enter}');
    expect(screen.getByText('解釋3')).toBeInTheDocument();
    await user.keyboard('{Home}');
    expect(screen.getByText('解釋1')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('解釋1')).toBeNull();
  });

  it('焦點在註解裡時按 Esc 也會收起，焦點回到那一句', async () => {
    const user = userEvent.setup();
    render(<Reader lines={LINES} spots={() => []} />);
    await user.click(sentence(1));
    screen.getByRole('button', { name: '看翻譯' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('解釋1')).toBeNull();
    expect(sentence(1)).toHaveFocus();
  });

  it('全文翻譯按了才整段出現', async () => {
    const user = userEvent.setup();
    render(<Reader lines={LINES} spots={() => []} />);
    await user.click(screen.getByRole('button', { name: '顯示全文翻譯' }));
    expect(screen.getByText('翻譯1。翻譯2。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '收起全文翻譯' }));
    expect(screen.queryByText(/翻譯1/)).toBeNull();
  });
});
