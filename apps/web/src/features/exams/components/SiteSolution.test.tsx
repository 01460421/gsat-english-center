/** 英文歷屆試題的本站詳解：什麼時候下載、畫面內容、答對收起來、沒有詳解時不佔位置、下載失敗可以再試。 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../../data/client';
import ExamPaperPage from '../ExamPaperPage';
import { MINI_EXAM, jsonResponse } from '../testFixtures';
import { evidencePlace } from './SiteSolution';

const SOLUTIONS = {
  version: 'v',
  id: 'gsat-115',
  count: 2,
  items: {
    '1': {
      tested: '從後面的結果反推行程有多滿',
      evidence: [{ where: 'stem', quote: 'it takes weeks to arrange an interview', option: null, note: '要等好幾週才約得到採訪。' }],
      reason: '要等好幾週才約得到，表示行程排得很滿。',
      wrong_options: [
        { options: ['A'], why: 'hasty 是匆促的。' },
        { options: ['C'], why: 'diligent 是勤奮的，形容人。' },
        { options: ['D'], why: 'routine 是例行的。' },
      ],
    },
    '21': {
      tested: '用前後文判斷作者怎麼看午睡',
      evidence: [{ where: 'passage', quote: 'Taking a nap is by no means [[21]].', option: null, note: '作者說午睡絕對不是這樣。' }],
      reason: '作者支持午睡，所以否定的是懶惰。',
      wrong_options: [
        { options: ['A', 'B'], why: '這兩個是動詞，這裡要形容詞。' },
        { options: ['C', 'D'], why: '這兩個不能放在 by no means 後面。' },
      ],
    },
  },
};
let solutionsOk = true;
let siteSolutions: number | undefined = 2;
const requests: string[] = [];

beforeEach(() => {
  solutionsOk = true;
  siteSolutions = 2;
  requests.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requests.push(url);
      if (url.endsWith('/exams/gsat-115.json')) return jsonResponse(siteSolutions === undefined ? MINI_EXAM : { ...MINI_EXAM, site_solutions: siteSolutions });
      if (url.endsWith('/exams/solutions/gsat-115.json')) return solutionsOk ? jsonResponse(SOLUTIONS) : new Response('壞了', { status: 500 });
      return new Response('not found', { status: 404 });
    }),
  );
});
afterEach(() => {
  clearDataCache();
  localStorage.clear();
});

it('證據句的出處：沒有標代號的多篇文本照順序寫第幾篇', () => {
  expect([evidencePlace('part:A'), evidencePlace('part:2'), evidencePlace('passage'), evidencePlace('option:B')]).toEqual(['(A) 篇', '第 2 篇', '選文', '選項 (B)']);
});

const card = (label: string) => document.getElementById(`q-${label}`)!;
const asked = () => requests.filter((u) => u.includes('/solutions/')).length;

async function start() {
  const user = userEvent.setup();
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/exams/gsat-115']}>
        <Routes>
          <Route path="/exams/:examId" element={<ExamPaperPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  await user.click(await screen.findByRole('button', { name: '開始作答' }));
  return user;
}

async function answer(user: ReturnType<typeof userEvent.setup>, label: string, option: RegExp) {
  await user.click(within(card(label)).getByRole('radio', { name: option }));
  await act(async () => {
    await user.click(within(card(label)).getByRole('button', { name: '看答案' }));
  });
}

it('看答案才下載；答錯時打開，學生選的錯誤選項排第一', async () => {
  const user = await start();
  expect(asked()).toBe(0);
  await answer(user, '1', /^C\s*diligent/);
  const box = await within(card('1')).findByRole('region', { name: '第 1 題詳解' });
  expect(asked()).toBe(1);
  expect(box.querySelector('details')).toHaveAttribute('open');
  expect(within(box).getByText('it takes weeks to arrange an interview')).toHaveAttribute('lang', 'en');
  expect(box).toHaveTextContent('(C) 你選的 diligent 是勤奮的，形容人。(A) hasty 是匆促的。');
  expect(box).toHaveTextContent('沒有經過老師審查');
});

it('答對時收起來', async () => {
  const user = await start();
  await answer(user, '1', /^B\s*tight/);
  const box = await within(card('1')).findByRole('region', { name: '第 1 題詳解' });
  expect(box.querySelector('details')).not.toHaveAttribute('open');
});

it('這一題還沒有詳解：不留空位', async () => {
  const user = await start();
  await answer(user, '11', /^A\s*what is more/);
  expect(asked()).toBe(1);
  expect(within(card('11')).queryByText(/本站詳解|詳解載入中/)).not.toBeInTheDocument();
});

it('整份考卷都沒有詳解：不下載', async () => {
  siteSolutions = undefined;
  const user = await start();
  await answer(user, '1', /^C\s*diligent/);
  expect(asked()).toBe(0);
  expect(screen.queryByText('本站詳解')).not.toBeInTheDocument();
});

it('下載失敗只影響詳解區，可以再試', async () => {
  solutionsOk = false;
  const user = await start();
  await answer(user, '1', /^C\s*diligent/);
  const retry = await within(card('1')).findByRole('button', { name: '再試一次' });
  expect(within(card('1')).getByText('答錯')).toBeInTheDocument();
  solutionsOk = true;
  await act(async () => {
    await user.click(retry);
  });
  expect(await within(card('1')).findByText('從後面的結果反推行程有多滿')).toBeInTheDocument();
});
