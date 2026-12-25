/** 改版新增的共用元件（docs/design/highlighter-redesign.md §6）：Mark、ProgressBar、AiNote、OptionRow、QuestionStrip、Sheet、ExamTabs、Section、Rows、PageHeader。 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { getPage } from '../../modules';
import { PageHeader } from '../ModulePage';
import { AiNote } from './AiNote';
import { Row, Rows, Section } from './Card';
import { ExamTabs } from './ExamTabs';
import { Mark } from './Mark';
import { OptionList, OptionRow } from './OptionRow';
import { ProgressBar } from './ProgressBar';
import { QuestionStrip } from './QuestionStrip';
import { Sheet } from './Sheet';

describe('Mark 與 ProgressBar', () => {
  it('Mark 是 <mark>；run 給會換行的英文', () => {
    render(
      <>
        <Mark>32 個字</Mark>
        <Mark run>a long phrase</Mark>
      </>,
    );
    expect(screen.getByText('32 個字').tagName).toBe('MARK');
    expect(screen.getByText('32 個字')).toHaveClass('mark');
    expect(screen.getByText('a long phrase')).toHaveClass('mark-run');
  });

  it('給 label 才是 progressbar；數值不超出範圍；沒給 label 對讀屏隱藏', () => {
    const { container, rerender } = render(<ProgressBar value={18} max={62} label="115 學測的進度" />);
    const bar = screen.getByRole('progressbar', { name: '115 學測的進度' });
    expect(bar).toHaveAttribute('aria-valuenow', '18');
    expect(bar).toHaveAttribute('aria-valuetext', '18／62');
    rerender(<ProgressBar value={9} max={0} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect((container.firstChild?.firstChild as HTMLElement).style.width).toBe('100%');
  });
});

describe('AiNote', () => {
  it('一行灰字；內容與批改各有說法', () => {
    const { rerender } = render(<AiNote />);
    expect(screen.getByText(/AI/)).toBeInTheDocument();
    rerender(<AiNote kind="grading" />);
    expect(screen.getByText(/AI/)).toBeInTheDocument();
  });
});

describe('OptionRow', () => {
  function Single() {
    const [pick, setPick] = useState('');
    return (
      <OptionList label="第 11 題的選項">
        {['A', 'B', 'C'].map((v) => (
          <OptionRow key={v} name="q11" value={v} letter={v} checked={pick === v} onChange={() => setPick(v)}>
            {`word ${v}`}
          </OptionRow>
        ))}
      </OptionList>
    );
  }

  it('單選：radiogroup、名稱是字母加內容；方向鍵換選項', async () => {
    const user = userEvent.setup();
    render(<Single />);
    const group = screen.getByRole('radiogroup', { name: '第 11 題的選項' });
    const [a, b] = within(group).getAllByRole('radio');
    if (!a || !b) throw new Error('沒有選項');
    expect(a).toHaveAccessibleName(/^A\s*word A$/);
    await user.click(screen.getByText('word A'));
    expect(a).toBeChecked();
    await user.keyboard('{ArrowDown}');
    expect(b).toBeChecked();
    expect(a).not.toBeChecked();
  });

  it('多選：checkbox，onChange 帶新的勾選狀態', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <OptionList type="checkbox" label="可複選">
        <OptionRow type="checkbox" name="m1" value="A" letter="A" checked={false} onChange={onChange} exam={false}>
          甲說
        </OptionRow>
      </OptionList>,
    );
    expect(screen.getByRole('group', { name: '可複選' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.getByText('甲說')).not.toHaveAttribute('lang');
  });

  it('對錯寫成文字，不只靠顏色；交卷後不能再改', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <OptionList label="選項">
        <OptionRow name="q" value="A" letter="A" checked result="wrong" onChange={onChange}>
          one
        </OptionRow>
        <OptionRow name="q" value="B" letter="B" checked={false} result="missed" onChange={onChange}>
          two
        </OptionRow>
      </OptionList>,
    );
    const [a, b] = screen.getAllByRole('radio');
    expect(a).toHaveAccessibleName(/你選的$/);
    expect(b).toHaveAccessibleName(/答案$/);
    expect(a).toBeDisabled();
    await user.click(screen.getByText('two'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('QuestionStrip', () => {
  it('狀態寫在名稱裡；目前一題是 step；點了回傳 id', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <QuestionStrip
        currentId="q2"
        onSelect={onSelect}
        items={[
          { id: 'q1', number: 1, state: 'answered' },
          { id: 'q2', number: 2, state: 'empty' },
          { id: 'q3', number: 3, state: 'wrong' },
        ]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: '題號' });
    expect(within(nav).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['第 1 題，已答', '第 2 題，還沒答，目前這一題', '第 3 題，答錯']);
    expect(within(nav).getByRole('button', { current: 'step' })).toHaveAccessibleName(/第 2 題/);
    await user.click(within(nav).getByRole('button', { name: /第 3 題/ }));
    expect(onSelect).toHaveBeenCalledWith('q3');
  });

  it('交卷後部分給分、沒寫的題目各有自己的狀態，不算成答錯', () => {
    render(
      <QuestionStrip
        onSelect={() => {}}
        items={[
          { id: '1', number: 1, state: 'partial' },
          { id: '2', number: 2, state: 'unanswered' },
        ]}
      />,
    );
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['第 1 題，部分給分', '第 2 題，未作答']);
  });
});

describe('Sheet', () => {
  it('是對話框：Esc 關閉，焦點回到按鈕', async () => {
    const user = userEvent.setup();
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            題號一覽
          </button>
          {open && (
            <Sheet title="題號" onClose={() => setOpen(false)}>
              內容
            </Sheet>
          )}
        </>
      );
    }
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: '題號一覽' }));
    expect(screen.getByRole('dialog', { name: '題號' })).toBeInTheDocument();
    // 原生 <dialog> 的 Esc 會發 cancel 事件（happy-dom 沒有做鍵盤那一段）。
    act(() => {
      screen.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '題號一覽' })).toHaveFocus();
  });
});

describe('Section、Rows、ExamTabs 與 PageHeader', () => {
  it('Section 用標題命名；Row 有 to 時整列是連結', () => {
    render(
      <MemoryRouter>
        <Section title="題目">
          <Rows>
            <Row to="/cloze" title="綜合測驗" note="短文挖空" end="12 組" />
            <Row title="沒有連結的列" />
          </Rows>
        </Section>
      </MemoryRouter>,
    );
    const section = screen.getByRole('region', { name: '題目' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(2);
    expect(within(section).getByRole('link', { name: /綜合測驗/ })).toHaveAttribute('href', '/cloze');
    expect(within(section).getAllByRole('link')).toHaveLength(1);
  });

  it('ExamTabs：四個科目，目前那一個是 current', () => {
    render(
      <MemoryRouter initialEntries={['/math']}>
        <ExamTabs current="/math" />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['英文', '數學', '國文', '社會', '自然', '模擬考']);
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('數學');
  });

  it('PageHeader：短說明直接顯示，長說明收在「說明」後面', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <MemoryRouter>
        <PageHeader page={getPage('/settings')} summary="一句話" />
      </MemoryRouter>,
    );
    expect(screen.getByText('一句話')).toBeVisible();
    expect(screen.queryByRole('button', { name: '說明' })).not.toBeInTheDocument();
    const long = '這是一段很長的說明，超過三十個字的時候會先收起來，按了說明才會在標題下面展開。';
    rerender(
      <MemoryRouter>
        <PageHeader page={getPage('/settings')} summary={long} />
      </MemoryRouter>,
    );
    expect(screen.getByText(long)).not.toBeVisible();
    await user.click(screen.getByRole('button', { name: '說明' }));
    expect(screen.getByText(long)).toBeVisible();
    expect(screen.getByRole('button', { name: '說明' })).toHaveAttribute('aria-expanded', 'true');
  });
});
