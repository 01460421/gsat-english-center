/** 單元複習的頁面：入口（全部單元、還沒寫的照實寫）、單元頁（10 分鐘版在前、必背先遮、排進複習）、練習與結果。 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import LastPage from './LastPage';
import ReviewIndexPage from './ReviewIndexPage';
import ReviewPracticePage from './ReviewPracticePage';
import ReviewUnitPage from './ReviewUnitPage';
import type { TutorItem, TutorUnitBank } from '@gsat/shared';
import type { UnitIndex, UnitMore, UnitReview } from '../../data/units';
import { readRecord, reloadTutorStore, writePrefs } from '../tutor/store';
import { resetStoreForTests } from './store';

const EMPTY = { exam_count: 0, before: [], foundation: [] };
const INDEX: UnitIndex = {
  version: 'test',
  count: { units: 3, full: 1, partial: 0, none: 1, items: 6 },
  subjects: [
    { code: 'ma', name: '學測數學A', exam: 'gsat', units: [{ code: 'u1', name: '指數', state: 'full', items: 6, bank: [5, 0, 0], exams: 1, ...EMPTY }, { code: 'u2', name: '圓', state: 'none', items: 0, bank: [0, 0, 0], exams: 1, ...EMPTY }] },
    { code: 'mb', name: '學測數學B', exam: 'gsat', units: [{ code: 'u1', home: 'ma', name: '指數', state: 'full', items: 6, bank: [5, 0, 0], exams: 0, ...EMPTY }] },
  ],
};
const REVIEW: UnitReview = {
  subject: 'ma', unit: 'u1', name: '指數', overview: '概說', exam_focus: '常考', prerequisites: ['先備觀念甲'], skills: [{ id: 's', name: '指數律' }],
  key_points: [{ title: '重點一', body: '內容', points: [], skill: 's', figure: null, table: null }],
  essentials: [{ term: '零次方', formula: null, meaning: '等於一', condition: null }],
  examples: [{ stem: '例題甲', figure: null, steps: ['步驟一', '步驟二'], answer: '答案是七', takeaway: '記得', skill: 's' }],
  mistakes: [{ wrong: '錯', why: '因', right: '對' }], self_check: [{ q: '自測甲', a: '自測答案', why: '因為', skill: 's' }], last_minute: ['記住甲'],
};
const single = (key: string, over: Partial<TutorItem> = {}): TutorItem => ({
  ref: `unit:ma.u1.${key}#1`, rev: 'r', unit: { subject: 'ma', unit: 'u1' }, mode: 'single', tier: 'basic', skills: ['s'], group: null, passage: null, stem: '題目1', figures: [], tables: [],
  options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }], answer: 'A', hints: ['提示一', '提示二'], steps: ['解'], option_notes: { A: '甲的理由', B: '乙的理由' }, mistake: null, ...over,
});
const BANK: TutorUnitBank = {
  subject: 'ma', unit: 'u1', solved: [],
  items: [
    ...[1, 2, 3, 4].map((n) => single(`g${n}`)),
    single('g5', { mode: 'short', options: [], option_notes: {}, stem: '短答題', answer: ['29'] }),
    single('g6', { mode: 'self', options: [], option_notes: {}, stem: '說明題', steps: [], hints: [], answer: ['示範作答', '有寫理由'] }),
  ],
};
const MORE: UnitMore = { exams: [{ key: 'gsat-matha-115#3', year: 115, label: '115 數學A 第 3 題', to: '/math/gsat-matha-115#mq-3', rate: 40 }], topics: [], foundation: [], writing: null, papers: true };
const FILES: Record<string, unknown> = { 'units/index.json': INDEX, 'units/ma/u1/review.json': REVIEW, 'units/ma/u1/bank.json': BANK, 'units/ma/u1/more.json': MORE, 'units/ma/u2/more.json': MORE, 'units/mb/u1/more.json': { ...MORE, exams: [], papers: false } };
let asked: string[] = [];

beforeEach(() => {
  localStorage.clear();
  resetStoreForTests();
  reloadTutorStore();
  clearDataCache();
  asked = [];
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const file = String(url).replace(/^.*\/data\//, '');
    asked.push(file);
    return file in FILES ? new Response(JSON.stringify(FILES[file]), { headers: { 'Content-Type': 'application/json' } }) : new Response('', { status: 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function open(path: string) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/review" element={<ReviewIndexPage />} />
          <Route path="/review/last" element={<LastPage />} />
          <Route path="/review/:subject/:unit" element={<ReviewUnitPage />} />
          <Route path="/review/:subject/:unit/practice" element={<ReviewPracticePage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return userEvent.setup();
}

describe('入口', () => {
  it('列出全部科目與單元，還沒寫的也能點；只載清單', async () => {
    const user = await open('/review?s=ma');
    expect((await screen.findAllByRole('link', { name: /指數/ }))[0]).toHaveAttribute('href', '/review/ma/u1');
    const none = screen.getByRole('link', { name: /圓/ });
    expect(none).toHaveAttribute('href', '/review/ma/u2');
    expect(none).toHaveTextContent('重點還沒寫好');
    expect(asked).toEqual(['units/index.json']);
    await user.type(screen.getByRole('searchbox', { name: '找單元' }), '指數');
    expect(screen.getByText('找到 2 個單元')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /指數/ }).map((l) => l.getAttribute('href'))).toEqual(['/review/ma/u1', '/review/mb/u1']);
  });
});

describe('單元頁', () => {
  it('10 分鐘版錯了一半以上：基礎能力開放時，結果底下直接列兩個短課，帶著回來的地方；沒開放時沒有', async () => {
    const foundation = ['a', 'b', 'c'].map((x) => ({ name: `基礎${x}`, to: `/foundation/math/${x}` }));
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const file = String(url).replace(/^.*\/data\//, '');
      const body = file === 'units/ma/u1/more.json' ? { ...MORE, foundation } : FILES[file];
      return body ? new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }) : new Response('', { status: 404 });
    }));
    for (const opened of [true, false]) {
      cleanup();
      localStorage.clear();
      resetStoreForTests();
      reloadTutorStore();
      clearDataCache();
      vi.stubEnv('VITE_FOUNDATION_READY', opened ? '1' : '0');
      const user = await open('/review/ma/u1');
      await act(() => user.click(screen.getByRole('button', { name: '開始做 4 題' })));
      await screen.findAllByRole('heading', { name: /^第 \d 題/ });
      const giveUp = screen.queryAllByRole('button', { name: /^不會做，直接看答案/ });
      expect(giveUp.length).toBeGreaterThan(0);
      for (const b of giveUp) await user.click(b);
      await screen.findByText(/^錯了一半以上/);
      const quick = document.getElementById('quick')!;
      expect(within(quick).queryAllByRole('link', { name: /^基礎/ }).map((a) => a.getAttribute('href'))).toEqual(opened ? ['a', 'b'].map((x) => `/foundation/math/${x}?back=${encodeURIComponent('/review/ma/u1#quick')}`) : []);
    }
    vi.unstubAllEnvs();
  });
  it('10 分鐘版在完整版前面；題庫按開始才載；必背與答案先遮住', async () => {
    const user = await open('/review/ma/u1');
    const quick = await screen.findByRole('heading', { level: 2, name: '10 分鐘版' });
    const full = screen.getByRole('heading', { level: 2, name: '完整版' });
    expect(quick.compareDocumentPosition(full) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(asked).not.toContain('units/ma/u1/bank.json');
    expect(screen.getByText('等於一').closest('.hidden')).not.toBeNull();
    expect(screen.getByText('答案是七').closest('.hidden')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /看第 1 步/ }));
    await user.click(screen.getByRole('button', { name: /看下一步（1／2）/ }));
    expect(screen.getByText('答案是七').closest('.hidden')).toBeNull();
    await act(() => user.click(screen.getByRole('button', { name: '開始做 4 題' })));
    expect(await screen.findAllByRole('heading', { name: /^第 \d 題/ })).toHaveLength(4);
    expect(asked).toContain('units/ma/u1/bank.json');
    expect(screen.queryByText('說明題')).toBeNull();
  });

  it('排進複習：排明天，可以取消；歷屆題連到那一題；不宣稱老師審過', async () => {
    const user = await open('/review/ma/u1');
    await user.click(await screen.findByRole('button', { name: '排進複習' }));
    expect(screen.getByText(/下次複習：.*（明天）/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '取消提醒' }));
    expect(screen.getByRole('button', { name: '排進複習' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /115 數學A 第 3 題/, hidden: true })).toHaveAttribute('href', '/math/gsat-matha-115?u=ma/u1#mq-3');
    expect(screen.getByText(/沒有經過老師審查，請和課本對照/)).toHaveTextContent('不是歷屆試題');
  });

  it('還沒寫的單元照樣打得開；共用單元讀原本那一科的內容、用自己的歷屆題；亂打的網址', async () => {
    await open('/review/ma/u2');
    expect(await screen.findByText('這個單元的重點還沒寫好。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /115 數學A 第 3 題/ })).toBeInTheDocument();
  });
  it('共用單元', async () => {
    await open('/review/mb/u1');
    expect(await screen.findByText('學測數學B的單元')).toBeInTheDocument();
    expect(asked).toEqual(expect.arrayContaining(['units/ma/u1/review.json', 'units/mb/u1/more.json']));
    expect(screen.getByText(/本站還沒收錄這一科的歷屆試題/)).toBeInTheDocument();
  });
  it('找不到的單元', async () => {
    await open('/review/ma/nope');
    expect(await screen.findByRole('heading', { name: '找不到這個單元' })).toBeInTheDocument();
  });
});

describe('練習', () => {
  it('小測直接開始、全部做完再對、記下成績；每個選項都有理由；錯題可以重做', async () => {
    const user = await open('/review/ma/u1/practice?tier=basic&test=1');
    await screen.findByRole('button', { name: '全部對答案' });
    expect(screen.queryByText('說明題')).toBeNull();
    expect(screen.queryByText('甲的理由')).toBeNull();
    await user.click(screen.getByRole('button', { name: '全部對答案' }));
    expect(screen.getByText(/還有 4 題沒答完/)).toBeInTheDocument();
    await act(() => user.click(screen.getByRole('button', { name: '還是要對答案' })));
    expect(await screen.findByRole('heading', { name: '穩定基礎小測：答對 0／4 題' })).toBeInTheDocument();
    expect(screen.getAllByText('甲的理由').length).toBeGreaterThan(0);
    expect(await screen.findByText('指數律')).toBeInTheDocument();
    expect(readRecord('note', 'ma/u1')?.tests.basic).toMatchObject({ right: 0, total: 4 });
    expect(localStorage.getItem('gsat-unit-review:v1')).toBeNull();
    await user.click(screen.getByRole('button', { name: '換難度或題數' }));
    expect(screen.getByRole('button', { name: '重做答錯的 4 題' })).toBeInTheDocument();
    expect(screen.getByText(/目前沒有「另一次獨立作答」的核對紀錄/)).toBeInTheDocument();
  });

  it('逐題：提示一次一層、短答可以改判、非選自評不算分、重新打開接著做', async () => {
    const user = await open('/review/ma/u1/practice');
    await user.click(await screen.findByText('全部 6 題'));
    await user.click(screen.getByRole('button', { name: '開始練習' }));
    const short = screen.getByText('短答題').closest('article')!;
    await user.click(within(short).getByRole('button', { name: /看提示/ }));
    expect(within(short).getByText('提示一')).toBeInTheDocument();
    expect(within(short).queryByText('提示二')).toBeNull();
    await user.type(within(short).getByRole('textbox'), '二十九');
    await user.click(within(short).getByRole('button', { name: /^對答案/ }));
    expect(within(short).getByText('答錯了')).toBeInTheDocument();
    await user.click(within(short).getByRole('button', { name: '算我答對' }));
    expect(within(short).getByText('你判定為答對')).toBeInTheDocument();
    const essay = screen.getByText('說明題').closest('article')!;
    await user.click(within(essay).getByRole('button', { name: /看示範答案/ }));
    await user.click(within(essay).getByRole('checkbox', { name: '有寫理由' }));
    expect(within(essay).getByText(/做到 1／1 項/)).toBeInTheDocument();
    expect(screen.getByText('對過答案 2／6 題')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '換難度或題數' }));
    await user.click(screen.getByRole('button', { name: '接著做' }));
    expect(screen.getByText('對過答案 2／6 題')).toBeInTheDocument();
  });

  it('做完重新整理看得到上次的結果；換下一級後網址跟著換', async () => {
    const user = await open('/review/ma/u1/practice?tier=basic&test=1');
    await user.click(await screen.findByRole('button', { name: '全部對答案' }));
    await act(() => user.click(screen.getByRole('button', { name: '還是要對答案' })));
    cleanup();
    await open('/review/ma/u1/practice?tier=basic&test=1');
    expect(await screen.findByRole('heading', { name: '穩定基礎小測：答對 0／4 題' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再做一組穩定基礎' })).toBeInTheDocument();
    // 進階沒有題目，不給按。
    expect(screen.queryByRole('button', { name: /進階/ })).toBeNull();
  });

  it('自由練習沒做完，開始新的之前先問', async () => {
    const user = await open('/review/ma/u1/practice');
    await user.click(await screen.findByRole('button', { name: '開始練習' }));
    await user.click(screen.getAllByRole('button', { name: /^(對答案|不會做|看示範答案)/ })[0]!);
    await user.click(screen.getByRole('button', { name: '換難度或題數' }));
    await user.click(await screen.findByRole('button', { name: '開始練習' }));
    expect(screen.getByText(/上次的作答就會刪掉/)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '接著做上次的' }));
    expect(await screen.findByText(/^對過答案 1／/)).toBeInTheDocument();
  });

  it('只重做題組的第 2 小題時，附上前一小題、它的答案和圖', async () => {
    const figure = { file: 'f.svg', alt: '歐洲地圖', width: 100, height: 80 };
    const inGroup = (no: number, stem: string) => single('gg', { ref: `unit:ma.u1.gg#${no}`, group: 'u1.gg', passage: '題文', figures: [figure], stem });
    FILES['units/ma/u1/bank.json'] = { ...BANK, items: [inGroup(1, '看[[FIG:1]]，甲國是？'), inGroup(2, '承上題，圖中丙國是？')] };
    try {
      localStorage.setItem('gsat-tutor:v1', JSON.stringify([{ kind: 'item', key: 'unit:ma.u1.gg#2', at: Date.now(), data: { unit: { subject: 'ma', unit: 'u1' }, skill: null, stage: 0, due: '2020-01-01', seen: [], mistake: null } }]));
      await open('/review/ma/u1/practice?mistakes=1');
      expect(await screen.findByText('承上題，圖中丙國是？')).toBeInTheDocument();
      expect(screen.getAllByRole('img', { name: '歐洲地圖' })).toHaveLength(1);
      const earlier = screen.getByText(/甲國是/).closest('details')!;
      expect(earlier).toHaveAttribute('open');
      expect(earlier).toHaveTextContent('答案(A)');
      expect(screen.getAllByRole('article', { name: /^第 \d 題/ })).toHaveLength(1);
    } finally {
      FILES['units/ma/u1/bank.json'] = BANK;
    }
  });

  it('對答案後焦點在解析上', async () => {
    const user = await open('/review/ma/u1/practice?tier=basic');
    await user.click(await screen.findByRole('button', { name: '開始練習' }));
    await user.click(screen.getAllByRole('button', { name: /^(對答案|不會做|看示範答案)/ })[0]!);
    expect(screen.getByRole('group', { name: /^第 1 題的解析/ })).toHaveFocus();
  });
});

describe('做到一半與只在考卷上寫錯過', () => {
  it('練習做到一半：單元頁的主要按鈕是「接著做」，寫還有幾題', async () => {
    const user = await open('/review/ma/u1/practice');
    await user.click(await screen.findByText('全部 6 題'));
    await user.click(screen.getByRole('button', { name: '開始練習' }));
    const short = screen.getByText('短答題').closest('article')!;
    await user.type(within(short).getByRole('textbox'), '29');
    await user.click(within(short).getByRole('button', { name: /^對答案/ }));
    cleanup();
    await open('/review/ma/u1');
    const go = await screen.findByRole('link', { name: '接著做' });
    expect(go).toHaveAttribute('href', '/review/ma/u1/practice?go=1');
    expect(within(go.parentElement!).getAllByRole('link')[0]).toBe(go);
    expect(screen.getByText(/^上次的.*還有 5 題。$/)).toBeInTheDocument();
  });
  it('單元清單：寫「有錯題」不寫「還沒學」，也不算學過', async () => {
    put([noteOf({ exam: { 'gsat-matha-115#3': [0, 1] } })]);
    const user = await open('/review');
    await user.click(await screen.findByText('學測數學A'));
    expect(screen.getAllByRole('link', { name: /^指數/ })[0]).toHaveTextContent('有錯題');
    expect(screen.queryByText(/學過 1 個/)).toBeNull();
    await user.click(screen.getByRole('button', { name: '還沒學' }));
    expect(screen.queryByRole('link', { name: /^指數/ })).toBeNull();
  });
});

describe('存在這台裝置的紀錄', () => {
  it('改名的單元留下的提醒可以清掉', async () => {
    localStorage.setItem('gsat-tutor:v1', JSON.stringify([{ kind: 'unit', key: 'ma/old', at: Date.now(), data: { stage: 0, due: '2020-01-01', seen: [] } }]));
    const user = await open('/review');
    await user.click(await screen.findByRole('button', { name: '清掉這些提醒' }));
    expect(screen.queryByRole('button', { name: '清掉這些提醒' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('gsat-tutor:v1')!)).toMatchObject([{ key: 'ma/old', data: null }]);
  });
  it('存壞的欄位不讓單元頁打不開', async () => {
    localStorage.setItem('gsat-unit-review:v1', JSON.stringify({ units: { 'ma/u1': { quick: 5 } } }));
    await open('/review/ma/u1');
    expect(await screen.findByRole('heading', { level: 1, name: '指數' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/undefined|NaN/);
  });
});

// ───────────────────────── 單元的家、清單、考前重點（docs/design/one-study.md §1.4、§1.6、§1.7） ─────────────────────────

const put = (list: object[]) => {
  localStorage.setItem('gsat-tutor:v1', JSON.stringify(list));
  reloadTutorStore();
};
const missOf = (n: number, over: object = {}) => ({ kind: 'item', key: `unit:ma.u1.g${n}#1`, at: Date.now(), data: { unit: { subject: 'ma', unit: 'u1' }, skill: null, stage: 0, due: '2020-01-01', seen: [], mistake: null, ...over } });
const noteOf = (over: object = {}) => ({ kind: 'note', key: 'ma/u1', at: Date.now(), data: { quick: null, tests: {}, seen: {}, exam: {}, ...over } });
async function withFiles(files: Record<string, unknown>, run: () => Promise<void>) {
  const old = { ...FILES };
  Object.assign(FILES, files);
  try {
    await run();
  } finally {
    for (const k of Object.keys(files)) delete FILES[k];
    Object.assign(FILES, old);
  }
}

describe('你在這個單元錯的題', () => {
  it('沒有錯題就不顯示；練習題可以重做一題、可以移除，題庫換過的照樣移除', async () => {
    await open('/review/ma/u1');
    expect(await screen.findByRole('heading', { level: 1, name: '指數' })).toBeInTheDocument();
    expect(screen.queryByText('你在這個單元錯的題')).toBeNull();
    cleanup();
    put([missOf(1), missOf(9, { due: '2020-01-02' })]);
    const user = await open('/review/ma/u1');
    expect(await screen.findByText('題目1')).toBeInTheDocument();
    expect(screen.getByText('這題換過了，複習時會出同類的題')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^重做第/ }).map((a) => a.getAttribute('href'))).toEqual([`/review/ma/u1/practice?mistakes=1&item=${encodeURIComponent('unit:ma.u1.g1#1')}`]);
    await user.click(screen.getByRole('button', { name: '移除第 2 題' }));
    expect(screen.queryByText('這題換過了，複習時會出同類的題')).toBeNull();
    expect(readRecord('item', 'unit:ma.u1.g9#1')).toBeNull();
    expect(readRecord('item', 'unit:ma.u1.g1#1')).not.toBeNull();
    await act(() => user.click(screen.getByRole('link', { name: '重做第 1 題' })));
    expect(await screen.findAllByRole('heading', { name: /^第 \d 題/ })).toHaveLength(1);
  });
  it('歷屆題：連到那一題，按「已經會了」就拿掉；不在清單裡的也寫得出名稱', async () => {
    put([noteOf({ exam: { 'gsat-matha-115#3': [0, 5], 'gsat-math-109r#7': [0, 4], 'gsat-matha-114#1': [1, 3] } })]);
    const user = await open('/review/ma/u1');
    const box = await screen.findByRole('group', { name: '歷屆題 2 題' });
    expect(within(box).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['115 數學A 第 3 題', '/math/gsat-matha-115?u=ma/u1#mq-3'], ['109 數學補考 第 7 題', '/math/gsat-math-109r?u=ma/u1#mq-7']]);
    expect(within(box).getByText('這個版本以前做的考卷，錯題在各份考卷的成績頁。')).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: '已經會了：115 數學A 第 3 題' }));
    expect(screen.getByRole('group', { name: '歷屆題 1 題' })).toBeInTheDocument();
    expect(readRecord('note', 'ma/u1')?.exam['gsat-matha-115#3']?.[0]).toBe(1);
  });
});

describe('單元的狀態與按鈕', () => {
  it('B 版主要按鈕是練習；小測全對後改成超越頂標小測', async () => {
    const units = INDEX.subjects[0]!.units;
    await withFiles({ 'units/index.json': { ...INDEX, subjects: [{ ...INDEX.subjects[0]!, units: [{ ...units[0]!, bank: [5, 4, 4], exam_count: 3 }, units[1]!] }] } }, async () => {
      await open('/review/ma/u1');
      expect(await screen.findByRole('link', { name: '練習' })).toHaveAttribute('href', '/review/ma/u1/practice');
      expect(screen.getByRole('link', { name: '超越頂標小測' })).toHaveAttribute('href', '/review/ma/u1/practice?tier=top&test=1');
      expect(screen.queryByRole('link', { name: '上課' })).toBeNull();
      expect(screen.getByText(/近五年約考 3 題/)).toHaveTextContent('還沒學');
      cleanup();
      put([noteOf({ tests: { advanced: { right: 4, total: 4, at: 1 } } })]);
      await open('/review/ma/u1');
      expect((await screen.findByText(/小測通過/)).textContent).toContain('學習中');
      const row = screen.getByRole('link', { name: '超越頂標小測' }).parentElement!;
      expect(within(row).getAllByRole('link').map((a) => a.textContent)).toEqual(['超越頂標小測', '練習']);
    });
  });
  it('要自己寫的單元：說清楚沒有自動批改，連到寫作；到期是回想 3 題', async () => {
    const own = { code: 'u1', name: '翻譯', state: 'partial' as const, items: 0, bank: [0, 0, 0] as [number, number, number], exams: 0, ...EMPTY };
    await withFiles({ 'units/index.json': { ...INDEX, subjects: [{ ...INDEX.subjects[0]!, units: [own] }] }, 'units/ma/u1/more.json': { ...MORE, writing: '/writing/translation' } }, async () => {
      put([{ kind: 'unit', key: 'ma/u1', at: Date.now(), data: { stage: 0, due: '2020-01-01', seen: [] } }]);
      await open('/review/ma/u1');
      expect(await screen.findByText(/這個單元要自己寫，沒有自動批改；今天該確認這個單元/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '回想 3 題' })).toHaveAttribute('href', '/review/today?unit=ma/u1');
      expect(screen.getAllByRole('link', { name: '去寫一題' })[0]).toHaveAttribute('href', '/writing/translation');
    });
  });
  it('先會這些單元：名稱、狀態、連結；數B 裡連數B 的共用單元', async () => {
    const [a, b] = INDEX.subjects as [(typeof INDEX.subjects)[0], (typeof INDEX.subjects)[0]];
    await withFiles({ 'units/index.json': { ...INDEX, subjects: [a, { ...b, units: [b.units[0]!, { code: 'u2', name: '圓B', state: 'full', items: 6, bank: [5, 0, 0], exams: 0, ...EMPTY, before: ['ma/u1'] }] }] }, 'units/mb/u2/review.json': REVIEW, 'units/mb/u2/more.json': MORE }, async () => {
      await open('/review/mb/u2');
      expect(await screen.findByText('先會這些單元', { selector: 'h3' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^指數.*還沒學/ })).toHaveAttribute('href', '/review/mb/u1');
    });
  });
});

describe('寫一寫', () => {
  it('只出要自己寫的題，寫完對照', async () => {
    const user = await open('/review/ma/u1/practice?write=1');
    expect(await screen.findByText('說明題')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /^第 \d 題/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /看示範答案/ }));
    expect(screen.getByText('示範作答')).toBeInTheDocument();
  });
});

describe('準備哪一個考試', () => {
  const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
  const both = { 'units/index.json': { ...INDEX, subjects: [...INDEX.subjects, { code: 'ph', name: '分科物理', exam: 'ast', units: [{ code: 'u9', name: '牛頓', state: 'full', items: 6, bank: [5, 0, 0], exams: 0, ...EMPTY }] }] } };
  it('第一次問；116 分科的日期可以留空，分科排到前面；之後不再問', async () => {
    await withFiles(both, async () => {
      const user = await open('/review');
      await screen.findByText('全部單元');
      expect(headings()).toEqual(['學測', '分科測驗']);
      await user.click(screen.getByRole('button', { name: '116 分科' }));
      // 按那一下就存好了；日期是另外補的。
      expect(screen.getByText(/記下來了：116 分科/)).toBeInTheDocument();
      expect(readRecord('prefs', 'me')).toMatchObject({ exam: 'ast', exam_year: 116, exam_asked: true, exam_date: null });
      expect(headings()).toEqual(['分科測驗', '學測']);
      expect(screen.getByLabelText('分科考試第一天')).toHaveAccessibleDescription(/日期公布後再填/);
      expect(screen.getByText('分科的歷史、地理、公民與社會還沒有單元與考卷。')).toBeInTheDocument();
      cleanup();
      await open('/review');
      await screen.findByText('全部單元');
      expect(screen.queryByText('你準備哪一個考試、哪一年？')).toBeNull();
    });
  });
  it('先不選也算回答過；搜尋結果標「學測」或「分科」', async () => {
    await withFiles(both, async () => {
      const user = await open('/review');
      await user.click(await screen.findByRole('button', { name: '先不選' }));
      expect(readRecord('prefs', 'me')).toMatchObject({ exam: null, exam_year: null, exam_asked: true });
      cleanup();
      await open('/review?q=牛頓');
      expect(await screen.findByRole('link', { name: /^牛頓/ })).toHaveTextContent('分科');
      expect(screen.queryByText('你準備哪一個考試、哪一年？')).toBeNull();
    });
  });
  it('單元確認過了、之前的錯題還沒重做：一次說清楚，不讓「熟了」和「錯 1 題」互相打架', async () => {
    put([missOf(1), { kind: 'unit', key: 'ma/u1', at: Date.now(), data: { stage: 1, due: '2030-01-02', seen: [] } }]);
    const user = await open('/review');
    await user.click(await screen.findByRole('button', { name: '有錯題' }));
    const row = screen.getAllByRole('link', { name: /^指數/ })[0]!;
    expect(row).toHaveTextContent(/還有 1 題要重做/);
    expect(row).toHaveTextContent(/熟了，還有錯題/);
    expect(row).not.toHaveTextContent(/錯 1 題/);
  });
  it('篩選：有錯題、學習中、還沒學；每一列有狀態與錯題數', async () => {
    put([missOf(1), noteOf({ quick: '2026-12-01' })]);
    const user = await open('/review');
    await user.click(await screen.findByRole('button', { name: '有錯題' }));
    expect(screen.getAllByRole('link', { name: /^指數/ })[0]).toHaveTextContent(/學測・錯 1 題/);
    expect(screen.queryByRole('link', { name: /^圓/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: '還沒學' }));
    expect(screen.getAllByRole('link', { name: /還沒學/ }).map((a) => a.getAttribute('href'))).toEqual(['/review/ma/u2']);
  });
});

describe('考前重點', () => {
  it('沒有紀錄：照考題挑並寫明；五點、做 2 題、看完整重點', async () => {
    await open('/review/last');
    expect(await screen.findByText(/還沒有學習紀錄，每一科先放近五年考最多的 3 個單元/)).toBeInTheDocument();
    expect(await screen.findByText('記住甲')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '做 2 題：指數' })).toHaveAttribute('href', '/review/today?unit=ma/u1');
    expect(screen.getByRole('link', { name: '看完整重點：指數' })).toHaveAttribute('href', '/review/ma/u1');
    expect(asked).not.toContain('units/ma/u1/bank.json');
  });
  it('印一科：其他科不印，印完恢復', async () => {
    const units = [{ code: 'u9', name: '牛頓', state: 'full', items: 6, bank: [5, 0, 0], exams: 0, ...EMPTY }];
    await withFiles({ 'units/index.json': { ...INDEX, subjects: [INDEX.subjects[0]!, { code: 'ph', name: '分科物理', exam: 'ast', units }] }, 'units/ph/u9/review.json': { ...REVIEW, last_minute: ['記住乙'] } }, async () => {
      let printed: boolean[] = [];
      const print = vi.fn(() => (printed = screen.getAllByTestId('last-subject').map((s) => !s.classList.contains('report-screen-only'))));
      vi.stubGlobal('print', print);
      const user = await open('/review/last');
      await user.click(await screen.findByRole('button', { name: '列印學測數學A' }));
      expect(print).toHaveBeenCalledOnce();
      expect(printed).toEqual([true, false]);
      act(() => void window.dispatchEvent(new Event('afterprint')));
      expect(screen.getAllByTestId('last-subject').every((s) => !s.classList.contains('report-screen-only'))).toBe(true);
    });
  });
  it('Ctrl+P：還沒捲到的科目也印得出來', async () => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    const units = [{ code: 'u9', name: '牛頓', state: 'full', items: 6, bank: [5, 0, 0], exams: 0, ...EMPTY }];
    await withFiles({ 'units/index.json': { ...INDEX, subjects: [INDEX.subjects[0]!, { code: 'ph', name: '分科物理', exam: 'ast', units }] }, 'units/ph/u9/review.json': { ...REVIEW, last_minute: ['記住乙'] } }, async () => {
      await open('/review/last');
      expect(await screen.findByText('記住甲')).toBeInTheDocument();
      expect(screen.queryByText('記住乙')).toBeNull();
      // 還沒捲到的在背景先載好，印的時候才來得及：等它載完再印。
      await waitFor(() => expect(asked).toContain('units/ph/u9/review.json'), { timeout: 10_000 });
      // use() 等資料時，測試環境要在 act 裡等到載完才會重畫。
      await act(async () => {
        window.dispatchEvent(new Event('beforeprint'));
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(await screen.findByText('記住乙')).toBeInTheDocument();
    });
  });
  it('離考試 14 天內，單元複習多一列；平常只有標題旁的連結', async () => {
    writePrefs({ exam_asked: true });
    await open('/review');
    await screen.findByText('全部單元');
    expect(screen.getByRole('link', { name: '考前重點' })).toBeInTheDocument();
    cleanup();
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    writePrefs({ exam: 'ast', exam_year: 116, exam_date: soon });
    await open('/review');
    expect(await screen.findByRole('link', { name: /^考前重點\s*每個單元五點/ })).toHaveAttribute('href', '/review/last');
  });
});
