/** 家教的頁面：整個網站掛起來，/api 只有功能開關與登入狀態；從點單元到上完一堂課都不需要後端。 */
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { FEATURES_ON, mockApi, renderApp, signedInMe } from '../account/testing';
import { STUDY_PREVIEW_KEY } from '../study/open';
import { listOf, readRecord, recordsNow, reloadTutorStore, writePrefs, writeRecord } from './store';
import { resetSync } from './sync';
import { CATALOG, indexOf, ITEMS, makeItem, tutorFetch } from './testFixtures';

// 頁面是按需載入的，第一次比較慢。
configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 60_000 });
let over: Record<string, unknown> = {};
function backend(routes: Parameters<typeof mockApi>[0] = {}) {
  const api = mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null }, ...routes });
  const viaApi = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes('/data/')) return viaApi(input, init);
    const body = tutorFetch(over)(url);
    return body === undefined ? new Response('x', { status: 404 }) : new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return api;
}
/** use() 等資料時，測試環境要在 act 裡等到載完才會重畫（瀏覽器不需要）。 */
const load = (go: () => Promise<void>) =>
  act(async () => {
    await go();
    await new Promise((r) => setTimeout(r, 30));
  });
const card = () => screen.getByTestId('tutor-card');
const lesson = () => readRecord('lesson', 'ma/exp_log');
const answer = async (user: ReturnType<typeof userEvent.setup>, key: string) => {
  await user.click(within(card()).getByRole('radio', { name: new RegExp(`選項${key}`) }));
  await user.click(within(card()).getByRole('button', { name: '對答案' }));
};

beforeEach(() => {
  over = {};
  localStorage.clear();
  // 上課、幫我挑、混合練習、讀書計畫還沒開放：用站主的預覽打開。
  localStorage.setItem(STUDY_PREVIEW_KEY, '1');
  reloadTutorStore();
  resetSync();
});
afterEach(() => {
  clearDataCache();
});

describe('單元清單', () => {
  it('不登入：科目、分組、還沒寫好的單元照實說；搜尋跨科', async () => {
    backend();
    renderApp('/tutor?s=so');
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { level: 1, name: '單元複習' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '幫我挑' })).toHaveAttribute('href', '/review/start');
    expect(document.getElementById('subject-so')).toHaveAttribute('open');
    expect(screen.getByRole('link', { name: /公民與權利.*重點還沒寫好/ })).toHaveAttribute('href', '/review/so/civ01');
    await user.type(screen.getByRole('searchbox', { name: '找單元' }), '指數');
    expect(await screen.findByText('找到 2 個單元')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^指數與對數/ }).map((l) => l.getAttribute('href'))).toEqual(['/review/ma/exp_log', '/review/mb/exp_log']);
  });
  it('還沒寫好的單元：有歷屆試題才給連結', async () => {
    backend();
    const { unmount } = renderApp('/review/en/cloze/lesson');
    expect(await screen.findByText('重點還沒寫好，先做這個單元的歷屆試題。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '看英文歷屆試題' })).toHaveAttribute('href', '/exams');
    unmount();
    renderApp('/review/so/civ01/lesson');
    expect(await screen.findByText('重點還沒寫好。')).toBeInTheDocument();
  });
  it('沒有的單元是找不到頁面', async () => {
    backend();
    renderApp('/review/ma/nope/lesson');
    expect(await screen.findByRole('heading', { name: '找不到這個頁面' })).toBeInTheDocument();
  });
});

describe('上一堂課', () => {
  it('全對：先試 2 題 → 重點 → 練習 → 想一想 → 結果；每一步都存著', async () => {
    backend();
    const user = userEvent.setup();
    renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：從頭學' }));
    for (let i = 0; i < 2; i += 1) {
      expect(within(card()).getByRole('heading', { name: `先試第 ${i + 1} 題` })).toBeInTheDocument();
      // 先試不給提示。
      expect(within(card()).queryByRole('button', { name: '看提示' })).not.toBeInTheDocument();
      await answer(user, '2');
      expect(within(card()).getByRole('heading', { name: '答對了' })).toHaveFocus();
      await user.click(within(card()).getByRole('button', { name: '繼續' }));
    }
    expect(screen.getByRole('heading', { name: '兩題都對，重點快速看過' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '直接練習' }));
    for (let i = 0; i < 3; i += 1) {
      await answer(user, '2');
      await user.click(within(card()).getByRole('button', { name: '下一題' }));
    }
    for (let i = 0; i < 3; i += 1) {
      await user.click(screen.getByRole('button', { name: '看答案' }));
      await user.click(screen.getByRole('button', { name: '記得' }));
    }
    // 最後一題想完直接是結果；都做對就不問錯在哪裡。
    expect(screen.queryByText('錯在哪裡？')).not.toBeInTheDocument();
    expect(screen.getByText('練習 3 題，自己做對 3 題。')).toBeInTheDocument();
    expect(lesson()).toMatchObject({ step: 'done', outcome: 'today', level: 'strong' });
    expect(readRecord('unit', 'ma/exp_log')?.due).not.toBeNull();
    expect(listOf(recordsNow(), 'item')).toEqual([]);
    expect(screen.getByRole('link', { name: '下一個單元：三角比與三角函數' })).toHaveAttribute('href', '/review/ma/trig/lesson');
  });

  it('答錯：先說還不對與那個選項的說明，不給答案；再錯才有答案；進複習；重新整理還是同一題', async () => {
    backend();
    const user = userEvent.setup();
    const view = renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：直接練' }));
    await user.click(within(card()).getByRole('button', { name: '對答案' }));
    expect(within(card()).getByText('還沒有選答案。')).toBeInTheDocument();
    await answer(user, '1');
    expect(within(card()).getByRole('heading', { name: '還不對' })).toHaveFocus();
    expect(within(card()).getByText('把指數乘起來了')).toBeInTheDocument();
    expect(within(card()).queryByText(/答案：/)).not.toBeInTheDocument();
    expect(lesson()?.attempts).toEqual([]);
    await user.click(within(card()).getByRole('button', { name: '再試一次' }));
    expect(within(card()).getByText('（已劃掉）')).toBeInTheDocument();
    await answer(user, '3');
    expect(within(card()).getByRole('heading', { name: '答錯了' })).toBeInTheDocument();
    expect(within(card()).getByText('怎麼做')).toBeInTheDocument();
    const ref = lesson()!.current!;
    // 紀錄留的是第一次選的。
    expect(lesson()!.attempts[0]).toMatchObject({ ref, answer: '1', result: 'wrong', tries: 2 });
    expect(readRecord('item', ref)).toMatchObject({ stage: 0 });
    view.unmount();
    clearDataCache();
    // 從 localStorage 重讀，和重新整理一樣。
    reloadTutorStore();
    renderApp('/review/ma/exp_log/lesson');
    expect(await screen.findByRole('heading', { name: '答錯了' })).toBeInTheDocument();
    expect(card()).toHaveAttribute('data-ref', ref);
  });

  it('提示一層一層開：看完一層要先動手，次要的連結才給下一層；用過提示明天再出現', async () => {
    backend();
    const user = userEvent.setup();
    renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：直接練' }));
    await user.click(screen.getByRole('button', { name: '看提示' }));
    expect(screen.getByText('看底數一不一樣')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '下一個提示' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '劃掉 1' }));
    await user.click(screen.getByRole('button', { name: '下一個提示' }));
    await user.click(screen.getByRole('button', { name: '我還是不會，看下一個提示' }));
    expect(screen.getByText('先把兩個指數寫下來')).toBeInTheDocument();
    // 三層都看完才有「看答案」。
    expect(screen.getByRole('button', { name: '看答案' })).toBeInTheDocument();
    await answer(user, '2');
    expect(screen.getByText('看過提示，明天再做一次')).toBeInTheDocument();
    expect(lesson()!.attempts[0]).toMatchObject({ hints: 3, result: 'correct' });
  });

  it('不會：例題一步一步看，跟著提示做一題（不算分），再自己練；結果是先補', async () => {
    backend();
    const user = userEvent.setup();
    renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：從頭學' }));
    while (lesson()?.step === 'check') {
      await user.click(within(card()).getByRole('button', { name: '不會' }));
      await user.click(within(card()).getByRole('button', { name: '繼續' }));
    }
    // 按「不會」的沒有選錯什麼：講答案和第一步，不說他選了哪個。
    const missed = screen.getAllByRole('region', { name: '先試時沒做對的題' });
    expect(missed[0]).toHaveTextContent('第一步：底數相同');
    expect(missed[0]).not.toHaveTextContent('你選了');
    await user.click(screen.getByRole('button', { name: '看一題怎麼解' }));
    // 沒有「對數律」的例題：拿一題同技能的示範，不講別的技能。
    const shown = ITEMS.find((i) => i.ref === lesson()!.example)!;
    expect(shown.skills).toEqual(['logs']);
    expect(screen.getByText('第一步你會做什麼？先想一下。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '看第一步' }));
    await user.click(screen.getByRole('button', { name: '看下一步' }));
    expect(screen.getByText('容易錯的地方：把相加做成相乘')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '換我做一題' }));
    expect(screen.getByText('換你做一題，前兩層提示已經打開。這題不算分。')).toBeInTheDocument();
    const before = lesson()!.attempts.length;
    await answer(user, '2');
    expect(lesson()!.attempts).toHaveLength(before);
    await user.click(screen.getByRole('button', { name: '自己練習' }));
    while (lesson()?.step === 'practice') {
      await answer(user, '1');
      await user.click(within(card()).getByRole('button', { name: '看答案' }));
      await user.click(within(card()).getByRole('button', { name: '下一題' }));
    }
    for (let i = 0; i < 3; i += 1) {
      await user.click(screen.getByRole('button', { name: '看答案' }));
      await user.click(screen.getByRole('button', { name: '不記得' }));
    }
    // 結果先出來，下面才問錯在哪裡，最多兩題。
    expect(screen.getAllByRole('group', { name: /題錯在哪裡/ })).toHaveLength(2);
    const pick = screen.getAllByRole('group', { name: /題錯在哪裡/ })[0]!;
    await user.click(within(pick).getAllByRole('button')[0]!);
    expect(within(pick).getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('group', { name: /題錯在哪裡/ })).toHaveLength(2);
    await user.click(within(pick).getByRole('button', { name: '其他' }));
    expect(within(pick).queryByRole('button', { name: '選了原文沒說的內容' })).not.toBeInTheDocument();
    expect(lesson()).toMatchObject({ outcome: 'again', forgot: expect.arrayContaining([0]) });
    expect(screen.getByRole('heading', { name: '先補這些' })).toBeInTheDocument();
    expect(screen.getByText('會算整數的次方')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '從基礎題再練' }));
    expect(lesson()).toMatchObject({ step: 'practice', level: 'start' });
  });

  it('多選、選填、簡答與手寫題', async () => {
    over = {
      'ma/exp_log/bank.json': {
        subject: 'ma',
        unit: 'exp_log', solved: [],
        items: [
          makeItem(1, 'basic', { mode: 'multi', answer: ['1', '3'], hints: [] }),
          makeItem(2, 'basic', { mode: 'short', options: [], answer: ['百分之十', '10%'], option_notes: {}, hints: [] }),
          makeItem(3, 'basic', { mode: 'single' }),
          makeItem(4, 'top', { mode: 'self', options: [], answer: ['先列式再化簡', '有寫出底數'], option_notes: {} }),
        ],
      },
    };
    backend();
    const user = userEvent.setup();
    const view = renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：直接練' }));
    await user.click(within(card()).getByRole('checkbox', { name: /選項1/ }));
    await user.click(within(card()).getByRole('checkbox', { name: /選項2/ }));
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(screen.getByRole('heading', { name: '還不對，有 2 個選項判斷錯' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '看答案' }));
    expect(screen.getByText('(2) 不該選')).toBeInTheDocument();
    expect(screen.getByText('(3) 漏選')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '下一題' }));
    while (!screen.queryByRole('textbox', { name: '你的答案' })) {
      await answer(user, '2');
      await user.click(screen.getByRole('button', { name: '下一題' }));
    }
    await user.type(screen.getByRole('textbox', { name: '你的答案' }), '10%');
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(screen.getByRole('heading', { name: '答對了' })).toBeInTheDocument();
    // 打的字不存。
    expect(JSON.stringify(localStorage)).not.toContain('10%');
    view.unmount();
    renderApp('/review/ma/exp_log/practice?write=1');
    await user.click(await screen.findByRole('button', { name: /看示範答案/ }));
    expect(screen.getByText('先列式再化簡')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: '有寫出底數' }));
    expect(screen.getByText(/做到 1／1 項/)).toBeInTheDocument();
  });

  it('單元檔讀不到：照實說，紀錄不動，再試一次就回來', async () => {
    writeRecord('item', ITEMS[0]!.ref, { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'logs', stage: 1, due: '2026-01-01', seen: [ITEMS[0]!.ref], mistake: null });
    over = { 'ma/exp_log/bank.json': undefined };
    backend();
    const user = userEvent.setup();
    renderApp('/review/today');
    const begin = await screen.findByRole('button', { name: /^開始，約/ });
    await load(() => user.click(begin));
    expect(await screen.findByTestId('tutor-load-error')).toHaveTextContent('你的進度都還在');
    expect(readRecord('item', ITEMS[0]!.ref)?.stage).toBe(1);
    over = {};
    await load(() => user.click(screen.getByRole('button', { name: '再試一次' })));
    expect(await screen.findByTestId('tutor-card')).toHaveAttribute('data-ref', ITEMS[0]!.ref);
    await answer(user, '2');
    expect(readRecord('item', ITEMS[0]!.ref)?.stage).toBe(2);
    await user.click(screen.getByRole('button', { name: '看結果' }));
    expect(screen.getByText('做了 1 題，自己做對 1 題。')).toBeInTheDocument();
  });
});

describe('還不熟的學生', () => {
  const CAT = structuredClone(CATALOG);
  CAT.subjects.find((s) => s.subject === 'ma')!.units.find((u) => u.code === 'exp_log')!.before = ['ma/poly_func'];
  const FAILED = { mode: 'full', step: 'done', level: 'start', attempts: [], current: null, forgot: [], outcome: 'again' } as const;
  it('結果頁第一個按鈕是先備單元；家教首頁也先帶去那裡；先備學會了就回到這個單元', async () => {
    over = { 'index.json': indexOf(CAT) };
    writeRecord('lesson', 'ma/exp_log', { ...FAILED, attempts: [], forgot: [] });
    backend();
    const view = renderApp('/review/ma/exp_log/lesson');
    expect(await screen.findByRole('link', { name: '先上多項式函數' })).toHaveAttribute('href', '/review/ma/poly_func/lesson');
    view.unmount();
    const home = renderApp('/review');
    expect(await screen.findByRole('link', { name: '先上：多項式函數' })).toHaveAttribute('href', '/review/ma/poly_func/lesson');
    expect(screen.getByText(/上次「指數與對數」還不熟，先把它要用的這個單元學起來/)).toBeInTheDocument();
    home.unmount();
    writeRecord('lesson', 'ma/poly_func', { ...FAILED, attempts: [], forgot: [], outcome: 'today' });
    renderApp('/review');
    expect(await screen.findByRole('link', { name: '再練一次：指數與對數' })).toHaveAttribute('href', '/review/ma/exp_log/lesson');
  });
  it('單元頁的「先會這些單元」可以直接過去', async () => {
    over = { 'index.json': indexOf(CAT) };
    backend();
    renderApp('/review/ma/exp_log');
    expect(await screen.findByText('先會這些單元', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^多項式函數.*還沒學/ })).toHaveAttribute('href', '/review/ma/poly_func');
  });
});

describe('題目卡與載入', () => {
  it('按下開始：焦點到第一題；重點檔還沒到也能先做題', async () => {
    let send = () => {};
    const review = tutorFetch()('/data/units/ma/exp_log/review.json');
    backend();
    const base = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input instanceof Request ? input.url : input).endsWith('/exp_log/review.json')) return base(input, init);
      await new Promise<void>((done) => (send = done));
      return new Response(JSON.stringify(review), { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const user = userEvent.setup();
    renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：從頭學' }));
    expect(within(card()).getByRole('heading', { name: '先試第 1 題' })).toHaveFocus();
    await answer(user, '2');
    expect(within(card()).getByRole('heading', { name: '答對了' })).toBeInTheDocument();
    await load(async () => send());
    await user.click(within(card()).getByRole('button', { name: '繼續' }));
    await answer(user, '2');
    await user.click(within(card()).getByRole('button', { name: '繼續' }));
    expect(await screen.findByRole('heading', { name: '兩題都對，重點快速看過' })).toBeInTheDocument();
  });
  it('多選第一次錯：自動打開第一層提示；答案只有代號畫螢光筆', async () => {
    over = { 'ma/exp_log/bank.json': { subject: 'ma', unit: 'exp_log', solved: [], items: [makeItem(1, 'basic', { mode: 'multi', answer: ['1', '3'] }), makeItem(2, 'basic'), makeItem(3, 'basic')] } };
    backend();
    const user = userEvent.setup();
    renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：直接練' }));
    await user.click(within(card()).getByRole('checkbox', { name: /選項2/ }));
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(screen.getByText('看底數一不一樣')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '看答案' }));
    await user.click(screen.getByRole('button', { name: '下一題' }));
    expect(within(card()).getByText('基礎題')).toBeInTheDocument();
    await answer(user, '2');
    expect(within(card()).getByText('(2)', { selector: 'mark' })).toBeInTheDocument();
  });
  it('圖載不到：只留說明與重新載入', async () => {
    over = { 'ma/exp_log/bank.json': { subject: 'ma', unit: 'exp_log', solved: [], items: ITEMS.map((i) => ({ ...i, figures: [{ file: 'tutor/x.svg', alt: '一條往上的曲線', width: 320, height: 200 }] })) } };
    backend();
    const user = userEvent.setup();
    renderApp('/review/ma/exp_log/lesson');
    await user.click(await screen.findByRole('button', { name: '開始：直接練' }));
    fireEvent.error(within(card()).getByRole('img', { name: '一條往上的曲線' }));
    expect(within(card()).getByText('圖片暫時讀不到。圖的說明：一條往上的曲線')).toBeInTheDocument();
    expect(within(card()).queryByRole('img')).not.toBeInTheDocument();
    await user.click(within(card()).getByRole('button', { name: '重新載入圖' }));
    expect(within(card()).getByRole('img', { name: '一條往上的曲線' })).toBeInTheDocument();
  });
  it('搜尋：名詞、別名也找得到；台和臺一樣', async () => {
    backend();
    const user = userEvent.setup();
    renderApp('/review');
    const box = await screen.findByRole('searchbox', { name: '找單元' });
    await user.type(box, '正弦定理');
    expect(await screen.findByRole('link', { name: /三角比與三角函數/ })).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, '臺灣');
    expect(screen.getByRole('link', { name: /台灣早期歷史/ })).toBeInTheDocument();
  });
  it('還在複習的題：列出題目開頭，才知道移除的是哪一題', async () => {
    for (const i of ITEMS.slice(0, 2)) writeRecord('item', i.ref, { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'logs', stage: 0, due: '2026-01-01', seen: [i.ref], mistake: null });
    backend();
    renderApp('/review/today');
    expect(await screen.findByText(/basic 第 1 題/)).toBeInTheDocument();
    expect(await screen.findByText(/basic 第 2 題/)).toBeInTheDocument();
  });
});

describe('幫我挑、混合練習、計畫', () => {
  it('幫我挑：做完推薦一個單元並寫理由', async () => {
    over = Object.fromEntries(['trig', 'poly_func'].flatMap((u) => [[`ma/${u}/review.json`, tutorFetch()('/data/units/ma/exp_log/review.json')], [`ma/${u}/bank.json`, { subject: 'ma', unit: u, solved: [], items: ITEMS.map((i) => ({ ...i, ref: i.ref.replace('exp_log', u), unit: { subject: 'ma', unit: u } })) }]]));
    backend();
    const user = userEvent.setup();
    renderApp('/review/start');
    await user.click(await screen.findByRole('link', { name: '數學A' }));
    const begin = await screen.findByRole('button', { name: '先做 3 題' });
    await load(() => user.click(begin));
    for (const key of ['2', '1', '2']) {
      await screen.findByTestId('tutor-card');
      await answer(user, key);
      await load(() => user.click(screen.getByRole('button', { name: /下一題|看建議/ })));
    }
    expect(screen.getByRole('heading', { name: '指數與對數' })).toBeInTheDocument();
    expect(screen.getByText('這個單元的題你選了 (1)，近五年約考 11 題。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '開始這個單元' })).toHaveAttribute('href', '/review/ma/exp_log/lesson');
  });

  it('計畫：選一個時間就排好；可以打勾、重新安排', async () => {
    writePrefs({ exam_date: '2099-01-01' });
    backend();
    const user = userEvent.setup();
    renderApp('/review/plan');
    await user.click(await screen.findByRole('radio', { name: '60 分鐘' }));
    expect(await screen.findByRole('heading', { name: /^今天，/ })).toBeInTheDocument();
    const plan = () => readRecord('plan', 'me')!;
    expect(plan().input).toMatchObject({ minutes: 60, exam_date: '2099-01-01' });
    const boxes = screen.queryAllByRole('checkbox', { name: /^做完了：/ });
    if (boxes[0]) {
      await user.click(boxes[0]);
      expect(plan().days[0]!.tasks[0]!.done).toBe(true);
      await user.click(screen.getByRole('button', { name: '重新安排' }));
      expect(plan().days[0]!.tasks[0]!.done).toBe(true);
    }
  });
  it('換了考試：計畫頁說清楚還是舊的，填了日期重排成新的科目', async () => {
    over = { 'index.json': indexOf({ ...CATALOG, subjects: [...CATALOG.subjects, { subject: 'ph', units: [{ code: 'newton', name: '牛頓運動定律', ready: true, bank: [5, 5, 5], exam_count: 3, foundation: [] }] }] }) };
    writePrefs({ exam_date: '2099-01-01' });
    backend();
    const user = userEvent.setup();
    renderApp('/review/plan');
    await user.click(await screen.findByRole('radio', { name: '60 分鐘' }));
    expect(screen.getAllByText(/^共 \d+ 分鐘$/).length).toBeGreaterThan(0);
    expect(screen.queryByText('你的計畫還是學測的')).not.toBeInTheDocument();
    act(() => writePrefs({ exam: 'ast', exam_date: null }));
    expect(screen.getByRole('heading', { name: '你的計畫還是學測的' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('分科測驗第一天'), { target: { value: '2099-07-10' } });
    await user.click(screen.getByRole('button', { name: '重排成分科測驗的計畫' }));
    expect(readRecord('plan', 'me')!.input).toMatchObject({ exam_date: '2099-07-10', subjects: ['ph'] });
    expect(screen.queryByText('你的計畫還是學測的')).not.toBeInTheDocument();
  });
  it('設定：分科的日期可以留空，在欄位旁說清楚', async () => {
    writePrefs({ exam: 'ast', exam_date: null });
    backend();
    renderApp('/settings');
    await screen.findByRole('heading', { name: '學習紀錄' });
    expect(screen.getByLabelText('分科考試第一天')).toHaveAccessibleDescription(/日期公布後再填/);
  });
  it('混合練習要先學過 3 個單元', async () => {
    backend();
    renderApp('/review/mixed');
    expect(await screen.findByText(/先上完 3 個單元/)).toBeInTheDocument();
  });
});

describe('存到帳號（開關打開時才有）', () => {
  const ON = { ...FEATURES_ON, tutorSync: true };
  it('沒打開：設定裡完全不提', async () => {
    backend();
    renderApp('/settings');
    await screen.findByRole('heading', { name: '學習紀錄' });
    expect(screen.queryByText('存到帳號')).not.toBeInTheDocument();
    expect(screen.getByText('這些設定和學習紀錄都只存在這台裝置。')).toBeInTheDocument();
  });
  it('帳號裡已經有進度：先問是不是同一個人；合併後把這台比較新的傳上去', async () => {
    const mine = { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'logs', stage: 1, due: '2026-01-01', seen: [], mistake: null } as const;
    writeRecord('item', ITEMS[0]!.ref, { ...mine, seen: [] });
    const remote = { kind: 'item', key: ITEMS[1]!.ref, at: Date.now() - 1000, data: { ...mine, seen: [] } };
    const api = backend({
      'GET /api/features': ON,
      'GET /api/me': signedInMe({}),
      'GET /api/tutor/records': { records: [remote], next_cursor: null },
      'PUT /api/tutor/records': { records: [] },
    });
    const user = userEvent.setup();
    renderApp('/settings');
    await screen.findByRole('heading', { name: '學習紀錄' });
    await user.click(await screen.findByRole('button', { name: '把進度存到帳號' }));
    expect(api.callsTo('PUT', '/api/tutor/records')).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: '是我的，合併' }));
    expect(await screen.findByText('進度會自動存到你的帳號。')).toBeInTheDocument();
    expect(listOf(recordsNow(), 'item').map((r) => r.key).sort()).toEqual([ITEMS[0]!.ref, ITEMS[1]!.ref]);
    const sent = api.callsTo('PUT', '/api/tutor/records').flatMap((c) => (c.body as { records: { key: string }[] }).records.map((r) => r.key));
    expect(sent).toEqual([ITEMS[0]!.ref]);
  });
  it.each([
    ['是我的，存到帳號', 1, 1],
    ['不是我的，從頭開始', 0, 0],
  ] as const)('帳號是空的、這台有進度：也先問；選「%s」', async (label, kept, sentCount) => {
    writeRecord('item', ITEMS[0]!.ref, { unit: null, skill: null, stage: 1, due: '2026-01-01', seen: [], mistake: null });
    const api = backend({ 'GET /api/features': ON, 'GET /api/me': signedInMe({}), 'GET /api/tutor/records': { records: [], next_cursor: null }, 'PUT /api/tutor/records': { records: [] } });
    const user = userEvent.setup();
    renderApp('/settings');
    await screen.findByRole('heading', { name: '學習紀錄' });
    await user.click(await screen.findByRole('button', { name: '把進度存到帳號' }));
    expect(await screen.findByText(/是你自己做的嗎/)).toBeInTheDocument();
    expect(api.callsTo('PUT', '/api/tutor/records')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: label }));
    expect(await screen.findByText('進度會自動存到你的帳號。')).toBeInTheDocument();
    expect(listOf(recordsNow(), 'item')).toHaveLength(kept);
    expect(api.callsTo('PUT', '/api/tutor/records')).toHaveLength(sentCount);
  });
  it('登出：先把還沒存的送出去，再清掉這台的家教進度與同步設定', async () => {
    const me = signedInMe({});
    writeRecord('item', ITEMS[0]!.ref, { unit: null, skill: null, stage: 1, due: '2026-01-01', seen: [], mistake: null });
    localStorage.setItem('gsat-tutor-sync:v1', JSON.stringify({ user: String((me as { user: { id: unknown } }).user.id), reset: 0 }));
    const order: string[] = [];
    let out = false;
    const saved: unknown[] = [];
    const api = backend({
      'GET /api/features': ON,
      'GET /api/me': () => new Response(JSON.stringify(out ? { user: null } : me)),
      'GET /api/tutor/records': () => new Response(JSON.stringify({ records: saved, next_cursor: null })),
      'PUT /api/tutor/records': () => {
        order.push('save');
        saved.push(...(api.callsTo('PUT', '/api/tutor/records').at(-1)!.body as { records: unknown[] }).records);
        return new Response(JSON.stringify({ records: [] }));
      },
      'POST /auth/logout-all': () => (order.push('logout'), (out = true), new Response(null, { status: 204 })),
    });
    const user = userEvent.setup();
    renderApp('/account');
    await user.click(await screen.findByRole('button', { name: '登出所有裝置' }));
    await user.click(screen.getByRole('button', { name: '確定登出所有裝置' }));
    await waitFor(() => expect(localStorage.getItem('gsat-tutor-sync:v1')).toBeNull());
    expect(order).toEqual(['save', 'logout']);
    expect(listOf(recordsNow(), 'item')).toHaveLength(0);
  });
  it('帳號裡的進度被刪除過：停止同步，不把舊的傳回去，這台的留著', async () => {
    writeRecord('item', ITEMS[0]!.ref, { unit: null, skill: null, stage: 1, due: '2026-01-01', seen: [], mistake: null });
    const me = signedInMe({});
    localStorage.setItem('gsat-tutor-sync:v1', JSON.stringify({ user: String((me as { user: { id: unknown } }).user.id), reset: 0 }));
    const api = backend({ 'GET /api/features': ON, 'GET /api/me': me, 'GET /api/tutor/records': { records: [{ kind: 'reset', key: 'me', at: Date.now() - 5, data: {} }], next_cursor: null } });
    renderApp('/review');
    await waitFor(() => expect(localStorage.getItem('gsat-tutor-sync:v1')).toBeNull());
    await act(async () => undefined);
    expect(api.callsTo('PUT', '/api/tutor/records')).toHaveLength(0);
    expect(listOf(recordsNow(), 'item')).toHaveLength(1);
  });
});

describe('這台的紀錄是別人的、讀不出來的舊紀錄', () => {
  const mine = { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'logs', stage: 1, due: '2026-01-01', seen: [], mistake: null } as const;
  const seed = (owner: string) => {
    writeRecord('item', ITEMS[0]!.ref, { ...mine, seen: [] });
    localStorage.setItem('gsat-tutor-owner:v1', owner);
  };
  const stored = () => (JSON.parse(localStorage.getItem('gsat-tutor:v1') ?? '[]') as unknown[]).length;
  const htmlError = () => new Response('<p>維護中</p>', { status: 500 });

  it('沒有登入：寫明是上一位的、這次不會存；清掉要再確認一次，之後可以存', async () => {
    seed('someone');
    backend({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null } });
    const user = userEvent.setup();
    renderApp('/review/today');
    expect(await screen.findByText('這台有上一位使用者的學習紀錄，登入就看得到。')).toBeInTheDocument();
    expect(screen.queryByText('還在複習的題')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '清掉，從頭開始' }));
    expect(stored()).toBe(1);
    await waitFor(() => expect(screen.getByRole('button', { name: '不要清' })).toHaveFocus());
    await user.click(screen.getByRole('button', { name: '不要清' }));
    await user.click(screen.getByRole('button', { name: '清掉，從頭開始' }));
    await user.click(screen.getByRole('button', { name: '確定清掉' }));
    await waitFor(() => expect(screen.queryByText(/上一位使用者/)).not.toBeInTheDocument());
    expect(localStorage.getItem('gsat-tutor:v1')).toBeNull();
    act(() => void writePrefs({ timer: true }));
    expect(stored()).toBe(1);
  });
  it('按下確定清掉時讀不到登入狀態：不清，說明原因', async () => {
    seed('someone');
    let broken = false;
    backend({ 'GET /api/features': FEATURES_ON, 'GET /api/me': () => (broken ? htmlError() : new Response('{"user":null}', { headers: { 'Content-Type': 'application/json' } })) });
    const user = userEvent.setup();
    renderApp('/review/today');
    await user.click(await screen.findByRole('button', { name: '清掉，從頭開始' }));
    broken = true;
    await user.click(screen.getByRole('button', { name: '確定清掉' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('現在連不到帳號');
    expect(stored()).toBe(1);
  });
  it('按下確定清掉時本人剛在別的分頁登入：還給他，不清', async () => {
    const me = signedInMe({});
    seed(me.user.id);
    let back = false;
    backend({ 'GET /api/features': FEATURES_ON, 'GET /api/me': () => new Response(JSON.stringify(back ? me : { user: null }), { headers: { 'Content-Type': 'application/json' } }) });
    const user = userEvent.setup();
    renderApp('/review/today');
    await user.click(await screen.findByRole('button', { name: '清掉，從頭開始' }));
    back = true;
    await user.click(screen.getByRole('button', { name: '確定清掉' }));
    expect(await screen.findByText('還在複習的題')).toBeInTheDocument();
    expect(stored()).toBe(1);
  });
  it('/api/me 回 500：自己的錯題還在，畫面上沒有「清掉」', async () => {
    seed('u-self');
    backend({ 'GET /api/features': FEATURES_ON, 'GET /api/me': htmlError });
    renderApp('/review/today');
    expect(await screen.findByText('還在複習的題')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /清掉/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/上一位使用者/)).not.toBeInTheDocument();
  });
  it('另一個帳號登入：看不到，寫明要換帳號', async () => {
    seed('someone');
    backend({ 'GET /api/features': FEATURES_ON, 'GET /api/me': signedInMe({}) });
    renderApp('/review/today');
    expect(await screen.findByText(/屬於另一個帳號/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '換帳號登入' })).toHaveAttribute('href', expect.stringContaining('/auth/google/start'));
    expect(screen.queryByText('還在複習的題')).not.toBeInTheDocument();
  });
  it('登出：預設不清、鎖住；勾「也清掉」時先寫明做到一半的練習會不見', async () => {
    const me = signedInMe({});
    seed(me.user.id);
    localStorage.setItem('gsat-unit-practice:v1', JSON.stringify({ k: { finished: false, answers: { a: ['A'] } } }));
    let out = false;
    backend({ 'GET /api/features': FEATURES_ON, 'GET /api/me': () => new Response(JSON.stringify(out ? { user: null } : me), { headers: { 'Content-Type': 'application/json' } }), 'POST /auth/logout': () => ((out = true), new Response(null, { status: 204 })) });
    const user = userEvent.setup();
    renderApp('/account');
    const box = await screen.findByRole('checkbox', { name: /也清掉這台的學習紀錄（共用電腦）/ });
    expect(box).not.toBeChecked();
    expect(screen.queryByText(/做到一半的練習/)).not.toBeInTheDocument();
    await user.click(box);
    expect(screen.getByText('有做到一半的練習，登出後會一起清掉。')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /也清掉/ }));
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: '登出' }));
    await screen.findByText('已登出。');
    expect(stored()).toBe(1);
    expect(listOf(recordsNow(), 'item')).toHaveLength(0);
  });
  it('讀不出來的舊紀錄：設定裡看得到，刪除要再確認', async () => {
    localStorage.setItem('gsat-tutor:v1', '{oops');
    reloadTutorStore();
    backend();
    const user = userEvent.setup();
    renderApp('/settings');
    await screen.findByRole('heading', { name: '學習紀錄' });
    const box = within(screen.getByRole('region', { name: '讀不出來的舊紀錄' }));
    expect(box.getByRole('button', { name: '下載' })).toBeInTheDocument();
    await user.click(box.getByRole('button', { name: '刪除' }));
    expect(localStorage.getItem('gsat-tutor-kept:v1')).toContain('{oops');
    await user.click(box.getByRole('button', { name: '刪除舊紀錄' }));
    expect(localStorage.getItem('gsat-tutor-kept:v1')).toBeNull();
  });
});
