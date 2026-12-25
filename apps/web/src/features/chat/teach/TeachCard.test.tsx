/**
 * 作答卡：用建置產生的真實形狀（歷屆的迷你考卷、build-data 的題庫與出版社範例）測作答、批改、焦點與各種載入狀態。
 */
import type { ChatAbout } from '@gsat/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import czJson from '../../../../tests/fixtures/publisher-public/bank/groups/pb.cz.5a6b7c@1.json';
import sourcesJson from '../../../../tests/fixtures/publisher-public/bank/sources.json';
import { clearDataCache } from '../../../data/client';
import { MINI_EXAM, jsonResponse } from '../../exams/testFixtures';
import { AI_GROUP_LABEL, PUBLISHER_NOTICE, PUBLISHER_SOURCE_ENDED } from '../../practice/labels';
import { GROUPS } from '../../practice/testFixtures';
import { TeachCard, type TeachCardProps } from './TeachCard';
import { TEACH_GONE_TEXT, TEACH_LICENSE_UNKNOWN_TEXT } from './useTeachItem';

const PB = 'bank:pb.cz.5a6b7c@1#2';
let offline = false;
let sources: unknown = sourcesJson;
const fetchMock = vi.fn(async (url: string) => {
  if (offline) throw new TypeError('offline');
  if (url.endsWith('/data/exams/gsat-115.json')) return jsonResponse(MINI_EXAM);
  if (url.endsWith('/data/bank/sources.json')) return sources ? jsonResponse(sources) : new Response('x', { status: 404 });
  if (url.endsWith('/pb.cz.5a6b7c@1.json')) return jsonResponse(czJson);
  const key = /groups\/(.+)\.json$/.exec(url)?.[1];
  const file = key ? GROUPS[key] : undefined;
  return file ? jsonResponse(file) : new Response('x', { status: 404 });
});

/** 測試用的 IntersectionObserver：show() 才算捲到附近。 */
let observers: (() => void)[] = [];
class FakeObserver {
  constructor(private readonly cb: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    observers.push(() => this.cb([{ isIntersecting: true }]));
  }
  disconnect() {}
}
const show = () => act(async () => observers.splice(0).forEach((f) => f()));

const onAnswer = vi.fn<(choice: string) => void>();
const onExplain = vi.fn<(about: ChatAbout) => void>();

function Host(props: Partial<TeachCardProps> & { itemRef: string }) {
  const [answered, setAnswered] = useState<string | null>(props.answered ?? null);
  return (
    <MemoryRouter>
      <TeachCard
        onExplain={onExplain}
        {...props}
        answered={answered}
        onAnswer={(c) => {
          onAnswer(c);
          setAnswered(c);
        }}
      />
    </MemoryRouter>
  );
}

async function mount(props: Partial<TeachCardProps> & { itemRef: string }) {
  const view = render(<Host {...props} />);
  await show();
  return view;
}

beforeEach(() => {
  offline = false;
  sources = sourcesJson;
  observers = [];
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => {
  clearDataCache();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('TeachCard：歷屆試題', () => {
  it('捲到附近才下載；答錯後顯示正解、答對率、講解與練習連結，焦點留在選項上', async () => {
    const user = userEvent.setup();
    render(<Host itemRef="exam:gsat-115#1" />);
    expect(screen.getByTestId('teach-loading')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await show();

    expect(await screen.findByRole('heading', { name: '115 學測・詞彙題・第 1 題' })).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: /The mayor has such a/ });
    const status = screen.getByTestId('teach-result');
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByText(/全國答對率/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /依我的答案講解/ })).not.toBeInTheDocument();

    const wrong = within(group).getByRole('radio', { name: '(A) hasty' });
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(screen.getByText('還沒有選答案。')).toBeInTheDocument();
    await user.click(wrong);
    expect(wrong).toBeChecked();
    expect(onAnswer).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(onAnswer).toHaveBeenCalledWith('A');
    expect(wrong).toHaveFocus();
    expect(wrong).toBeChecked();
    expect(wrong).toHaveAccessibleName(/你選的/);
    expect(within(group).getByRole('radio', { name: /tight.*答案/ })).not.toBeChecked();
    expect(screen.getByTestId('teach-result')).toBe(status);
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('答錯了，正確答案是 (B) tight全國答對率 57%');

    await user.click(within(group).getByRole('radio', { name: /tight/ }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: '依我的答案講解' }));
    expect(onExplain).toHaveBeenCalledWith({ ref: 'exam:gsat-115#1', choice: 'A' });
    expect(screen.getByRole('link', { name: '多練詞彙題' })).toHaveAttribute('href', '/vocabulary');
  });

  it('鍵盤：Tab 停一個選項，方向鍵只移動焦點，按空白鍵才選，再按「對答案」', async () => {
    const user = userEvent.setup();
    await mount({ itemRef: 'exam:gsat-115#11' });
    const radios = await screen.findAllByRole('radio');
    act(() => radios[0]?.focus());
    await user.keyboard('{ArrowDown}');
    expect(radios[1]).toHaveFocus();
    expect(onAnswer).not.toHaveBeenCalled();
    await user.keyboard('{End}{ArrowDown}{ArrowUp}{Home}{ArrowRight}');
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1, -1]);
    await user.keyboard(' ');
    expect(onAnswer).not.toHaveBeenCalled();
    await user.tab();
    expect(screen.getByRole('button', { name: '對答案' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onAnswer).toHaveBeenCalledWith('B');
    expect(radios[1]).toHaveFocus();
    expect(screen.getByTestId('teach-result')).toHaveTextContent('答對了，正確答案是 (B) it turns out');
  });

  it('綜合測驗只標出這一題的空格；閱讀題顯示表格', async () => {
    const { container, unmount } = await mount({ itemRef: 'exam:gsat-115#12' });
    expect(await screen.findByRole('radiogroup', { name: '文章第 12 格要填哪一個？' })).toBeInTheDocument();
    const marks = container.querySelectorAll('[data-teach-target]');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('(12)＿＿＿（這一題的空格）');
    // 短文不用收合。
    expect(screen.queryByRole('button', { name: '展開全文' })).not.toBeInTheDocument();
    unmount();
    const reading = MINI_EXAM.sections.find((s) => s.type === 'reading')?.groups[0]?.questions[0];
    await mount({ itemRef: `exam:gsat-115#${reading?.no}` });
    expect(await screen.findByTestId('table-figure')).toBeInTheDocument();
    const expand = screen.getByRole('button', { name: '展開全文' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(expand);
    expect(screen.getByRole('button', { name: '收合文章' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('disabled：不能作答也不能請 AI 講解；沒有 onExplain 時不顯示按鈕', async () => {
    const a = await mount({ itemRef: 'exam:gsat-115#1', disabled: true });
    const radio = await screen.findByRole('radio', { name: /tight/ });
    expect(radio).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(radio);
    await userEvent.click(screen.getByRole('button', { name: '對答案' }));
    expect(onAnswer).not.toHaveBeenCalled();
    a.unmount();
    const b = await mount({ itemRef: 'exam:gsat-115#1', disabled: true, answered: 'B' });
    await userEvent.click(await screen.findByRole('button', { name: /依我的答案講解/ }));
    expect(onExplain).not.toHaveBeenCalled();
    b.unmount();
    await mount({ itemRef: 'exam:gsat-115#1', answered: 'B', onExplain: undefined });
    await screen.findByRole('link', { name: '多練詞彙題' });
    expect(screen.queryByRole('button', { name: /依我的答案講解/ })).not.toBeInTheDocument();
  });
});

describe('TeachCard：題庫', () => {
  it('作答前沒有解析；作答後展開本站解析，可以在文中標出證據句', async () => {
    const user = userEvent.setup();
    const { container } = await mount({ itemRef: 'bank:ai.rd.0c1d2e@1#1' });
    expect(await screen.findByRole('heading', { name: '本站題庫・閱讀測驗（穩定基礎）・第 1 題' })).toBeInTheDocument();
    expect(screen.getByText(AI_GROUP_LABEL)).toBeInTheDocument();
    expect(screen.queryByTestId('explanation-card')).not.toBeInTheDocument();
    expect(container.querySelector('mark')).toBeNull();
    await user.click(screen.getByRole('radio', { name: /Why parents/ }));
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(screen.getByTestId('explanation-card').closest('details')).toHaveAttribute('open');
    expect(screen.queryByText(/全國答對率/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '在文中標出證據句' }));
    expect(screen.getByRole('button', { name: '收合文章' })).toBeInTheDocument();
    expect(container.querySelector('mark[data-evidence-label="1"]')).toHaveFocus();
    expect(screen.getByRole('link', { name: '多練閱讀測驗' })).toHaveAttribute('href', '/practice/reading/basic');
  });

  it('重新開啟已作答的對話：直接顯示結果，解析先收起來；存的選項不存在時當成沒作答', async () => {
    const a = await mount({ itemRef: 'bank:ai.vo.1c2d3e@1#1', answered: 'A' });
    expect(await screen.findByText('答對了')).toBeInTheDocument();
    expect(screen.getByTestId('explanation-card').closest('details')).not.toHaveAttribute('open');
    a.unmount();
    await mount({ itemRef: 'bank:ai.vo.1c2d3e@1#1', answered: 'K' });
    expect(await screen.findByRole('button', { name: '對答案' })).toBeInTheDocument();
  });
});

describe('TeachCard：出版社題', () => {
  const withPub = (change: object) => ({ ...sourcesJson, sources: sourcesJson.sources.map((s) => (s.id === 'pub-test' ? { ...s, ...change } : s)) });

  it('顯示出處句與授權聲明，不標 AI；沒有出版社解析就不畫解析', async () => {
    await mount({ itemRef: PB, answered: 'B' });
    expect(await screen.findByRole('heading', { name: '測試出版・綜合測驗（進階練習）・第 2 題' })).toBeInTheDocument();
    expect(screen.getByTestId('group-source')).toHaveTextContent('本題出自測試出版《測試模擬試題》，經授權使用（原卷（第一回）第 16–18 題）');
    expect(screen.getByText(PUBLISHER_NOTICE)).toBeInTheDocument();
    expect(screen.queryByText(AI_GROUP_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByText('本站解析')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /依我的答案講解/ })).toBeInTheDocument();
  });

  it('授權不含 AI：可以作答，但沒有講解按鈕', async () => {
    sources = withPub({ scope: ['web', 'pdf'] });
    await mount({ itemRef: PB, answered: 'B' });
    expect(await screen.findByText(/授權不包含 AI 解析/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /依我的答案講解/ })).not.toBeInTheDocument();
  });

  it('授權結束或登記檔讀不到：不顯示題目', async () => {
    sources = withPub({ ends_on: '2020-01-01' });
    const a = await mount({ itemRef: PB });
    expect(await screen.findByText(PUBLISHER_SOURCE_ENDED)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    a.unmount();
    clearDataCache();
    sources = null;
    await mount({ itemRef: PB });
    expect(await screen.findByText(TEACH_LICENSE_UNKNOWN_TEXT)).toBeInTheDocument();
  });
});

describe('TeachCard：載入失敗', () => {
  it.each(['exam:gsat-999#1', 'exam:gsat-115#21', 'exam:gsat-115#300', 'bank:ai.vo.ffffff@1#1', 'bank:ai.wb.0a1b2c@1#1', 'not-a-ref'])('%s：說明題目不見了', async (ref) => {
    await mount({ itemRef: ref });
    expect(await screen.findByText(TEACH_GONE_TEXT)).toBeInTheDocument();
  });

  it('離線：可以再試一次，焦點移到卡片上', async () => {
    offline = true;
    await mount({ itemRef: 'exam:gsat-115#1' });
    expect(await screen.findByRole('alert')).toHaveTextContent('題目沒有載入。無法連線');
    offline = false;
    await userEvent.click(screen.getByRole('button', { name: '再試一次' }));
    expect(screen.getByTestId('teach-card')).toHaveFocus();
    await waitFor(() => expect(screen.getByRole('radiogroup')).toBeInTheDocument());
  });
});
