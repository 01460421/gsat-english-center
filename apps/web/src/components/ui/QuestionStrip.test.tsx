/** 題號列：整組只佔一站 Tab（目前一題），方向鍵、Home、End 在裡面移動；狀態寫在名稱裡。 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { QuestionStrip, type QuestionStripItem } from './QuestionStrip';

const ITEMS: QuestionStripItem[] = [1, 2, 3, 4].map((n) => ({ id: `q${n}`, number: n, state: n === 1 ? 'answered' : 'empty', flag: n === 4 }));
const tabbable = () => screen.getAllByRole('button').filter((b) => b.tabIndex === 0);

describe('QuestionStrip', () => {
  it('名稱帶狀態、標記與目前一題', () => {
    render(<QuestionStrip items={ITEMS} currentId="q1" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: '第 1 題，已答，目前這一題' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: '第 4 題，還沒答，已標記' })).toBeInTheDocument();
  });

  it('只有目前一題可以 Tab 進來；沒有目前一題時是第一題', () => {
    const { rerender } = render(<QuestionStrip items={ITEMS} currentId="q3" onSelect={() => {}} />);
    expect(tabbable().map((b) => b.textContent)).toEqual(['3']);
    rerender(<QuestionStrip items={ITEMS} currentId={null} onSelect={() => {}} />);
    expect(tabbable().map((b) => b.textContent)).toEqual(['1']);
  });

  it('方向鍵、Home、End 移動焦點（頭尾停住），Enter 跳題，Tab 直接離開', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <>
        <QuestionStrip items={ITEMS} currentId="q2" onSelect={onSelect} />
        <a href="#next">題目</a>
      </>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: /^第 2 題/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: /^第 3 題/ })).toHaveFocus();
    await user.keyboard('{End}{ArrowRight}');
    expect(screen.getByRole('button', { name: /^第 4 題/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('q4');
    await user.keyboard('{Home}{ArrowLeft}');
    expect(screen.getByRole('button', { name: /^第 1 題/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: '題目' })).toHaveFocus();
    // 離開後回到目前一題。
    expect(tabbable().map((b) => b.textContent)).toEqual(['2']);
  });
});
