/**
 * 基礎能力的頁面（docs/design/foundation.md §16）：真的走一遍，答案用題目代號重新算出來。
 * 資料只用示範能力，內容作者同時在寫的其他能力不影響這裡。
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { SkillId } from '@gsat/shared/foundation';
import { addEvidence, emptyRow, statusOf } from '@gsat/shared/foundation/engine';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { clearDataCache } from '../../data/client';
import { setDesktopViewport } from '../../test/viewport';
import { DEFAULT_PREFS, reloadTutorStore, writeRecord } from '../tutor/store';
import { mistakeAt } from './SkillPage';
import { clockNow, exportProgress, foundationState, importProgress, resetFoundationStore, savePrefs, saveRows } from './store';
import { buildFiles, currentItem, currentRef, EXAMPLES, fill, serve, type Files } from './testing';

vi.setConfig({ testTimeout: 60_000 });
const EQ = 'f.math.linear-eq' as SkillId;
let drafts: Files;
let live: Files;
beforeAll(async () => {
  drafts = await buildFiles({ drafts: true });
  // 一個都還沒發布的樣子；示範能力之後會陸續通過檢查，所以不靠它們的狀態。
  live = await buildFiles({ drafts: false, only: [] });
}, 60_000);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetFoundationStore();
  reloadTutorStore();
  clearDataCache();
  vi.stubGlobal('scrollTo', () => undefined);
  serve(drafts);
});
afterEach(() => vi.useRealTimers());

async function open(path: string) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
  });
  return view;
}
const wait = { timeout: 25_000 };
/** 按下去才下載的東西：整個動作包在 act 裡，use() 才會接著畫（App.test.tsx 也遇過；瀏覽器沒有這個問題）。 */
const press = async (user: UserEvent, name: string | RegExp) => {
  const b = await button(name);
  await act(async () => {
    await user.click(b);
    await new Promise((r) => setTimeout(r, 300));
  });
};
const button = (name: string | RegExp) => screen.findByRole('button', { name }, wait);
const main = () => screen.getByRole('main');

/** 做一題並看到說明；回傳按下一題前的標題。 */
async function answer(user: UserEvent, where: 'session' | 'open', right = true): Promise<void> {
  await screen.findByTestId('stem', {}, wait);
  await waitFor(() => expect(currentRef(where)).not.toBeNull());
  await fill(user, await currentItem(where), right);
  await user.click(await button('對答案'));
  expect((await screen.findByTestId('feedback')).dataset['ok']).toBe(String(right));
}
const nextItem = async (user: UserEvent) => user.click(within(screen.getByTestId('feedback')).getAllByRole('button').at(-1)!);

describe('同一個能力，每一處說的一樣', () => {
  it('標題寫的熟了與之後確認幾個，等於下面各列標出來的數目；找起點會的不寫「還沒學」', async () => {
    const clock = clockNow();
    const put = (id: string, core: Partial<ReturnType<typeof emptyRow>['core']>) => {
      const row = emptyRow(id as SkillId);
      return { ...row, updated_at: clock.now, core: { ...row.core, at: clock.now, ...core } };
    };
    saveRows([put(EQ, { phase: 'checked', check: 'assumed' })]);
    await open('/foundation/math');
    const box = (await screen.findByText('方程與不等式', {}, wait)).closest('details') ?? (await screen.findByText('方程與不等式')).closest('div')!;
    expect(box).toHaveTextContent(/1 個之後確認/);
    const row = screen.getByRole('link', { name: /一元一次方程式/ });
    expect(row).toHaveTextContent('找起點時會了，之後再確認');
    expect(row).not.toHaveTextContent('還沒學');
    cleanup();
    saveRows([put(EQ, { phase: 'solid', stage: 1, solid_day: clock.today, due: clock.today, at: clock.now + 1 })]);
    await open('/foundation/math');
    expect((await screen.findAllByText('熟了', {}, wait)).length).toBe(1);
    expect(main()).toHaveTextContent(/個，熟了 1 個/);
    expect(main()).not.toHaveTextContent(/會了 \d 個/);
  });
});

describe('基礎能力首頁', () => {
  it('正式版還沒有檢查過的能力：帶到單元複習，不放空清單', async () => {
    serve(live);
    await open('/foundation');
    expect(await screen.findByRole('link', { name: '到單元複習' }, wait)).toHaveAttribute('href', '/review');
    expect(main().textContent).not.toMatch(/一元一次方程式/);
  });
  it('第一次來：從選科目開始，不問東問西', async () => {
    await open('/foundation');
    const start = await screen.findByRole('region', { name: '找一個適合開始的地方' }, wait);
    expect(within(start).getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/foundation/check/math');
    expect(screen.queryByText('你哪一年考學測？')).toBeNull();
    // 全站只問這一次的那一題，這裡也會問。
    expect(screen.getByText(/你準備哪一個考試/)).toBeInTheDocument();
  });
  it('準備分科的人：分科要考的科目排前面', async () => {
    writeRecord('prefs', 'me', { ...DEFAULT_PREFS, exam: 'ast', exam_year: 116 });
    await open('/foundation');
    const start = await screen.findByRole('region', { name: '找一個適合開始的地方' }, wait);
    const at = (s: string) => within(start).getAllByRole('link').findIndex((a) => a.getAttribute('href') === `/foundation/check/${s}`);
    expect(at('math')).toBeGreaterThanOrEqual(0);
    for (const s of ['math', 'phy', 'his'].filter((x) => at(x) >= 0)) expect(at(s), s).toBeLessThan(at('en'));
  });
  it('選過科目：連到今天的複習、一科一個下一課；這裡沒有自己的每日清單，也不問每天幾分鐘與考試年', async () => {
    savePrefs({ subjects: ['math'] });
    const clock = clockNow();
    const row = emptyRow(EQ);
    saveRows([{ ...row, updated_at: clock.now, core: { ...row.core, phase: 'solid', solid_day: clock.today, stage: 1, at: clock.now - 5 * 86_400_000, due: clock.today } }]);
    await open('/foundation');
    expect(await screen.findByRole('link', { name: /今天的複習.*基礎能力 1 個到期/ }, wait)).toHaveAttribute('href', '/review/today');
    const mine = screen.getByRole('region', { name: '你的科目' });
    expect(within(mine).getByRole('link', { name: '數學的全部能力' })).toHaveAttribute('href', '/foundation/math');
    expect(main().textContent).not.toMatch(/每天做多久|考試年|哪一年考|今天：|今天這一輪/);
    expect(screen.queryByRole('link', { name: /^開始/ })).toBeNull();
  });
  it('清除前先問；匯出再匯入進度一樣', async () => {
    const user = userEvent.setup();
    savePrefs({ subjects: ['math'] });
    const clock = clockNow();
    saveRows([addEvidence(emptyRow(EQ), { eid: 'evidence-1', at: clock.now, day: clock.today, ref: null, family: 'both-sides', level: 1, correct: true, hints: 0, first: true, source: 'practice' }, clock)]);
    const file = exportProgress();
    await open('/foundation');
    await user.click(await button('清除這台裝置的進度'));
    await user.click(screen.getByRole('button', { name: '清除' }));
    expect(foundationState().rows.size).toBe(0);
    expect(importProgress('{"schema":"other"}')).toBeNull();
    act(() => void importProgress(file));
    expect(foundationState().rows.get(EQ)?.ev).toHaveLength(1);
  });
});

describe('找起點', () => {
  it('都做對：先寫會的；作答中不顯示對錯，每一題當下就算', async () => {
    const user = userEvent.setup();
    await open('/foundation/check/math');
    await press(user, '開始');
    for (let i = 0; i < 13 && !screen.queryByRole('heading', { level: 2, name: '你會' }); i++) {
      await screen.findByTestId('stem', {}, wait);
      await waitFor(() => expect(currentRef('check')).not.toBeNull());
      await fill(user, await currentItem('check'));
      expect(screen.queryByRole('button', { name: '看提示' })).toBeNull();
      await user.click(within(main()).getByRole('button', { name: '下一題' }));
      expect(screen.queryByTestId('feedback')).toBeNull();
      await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: '你會' }) ?? currentRef('check')).not.toBeNull());
    }
    expect(await screen.findByRole('heading', { level: 2, name: '你會' })).toHaveFocus();
    expect(['confirmed', 'assumed']).toContain(statusOf(foundationState().rows.get(EQ)));
    expect(foundationState().prefs.subjects).toEqual(['math']);
    expect(main().textContent).not.toMatch(/測驗|診斷|不會|精熟/);
  });
  it('一題都沒做對：先帶他補一步，再給一個起點', async () => {
    const user = userEvent.setup();
    await open('/foundation/check/math');
    await press(user, '開始');
    for (let i = 0; i < 13 && !screen.queryByText('先一起做一題'); i++) {
      await press(user, '還沒學過');
      await waitFor(() => expect(screen.queryByText('先一起做一題') ?? screen.queryByRole('button', { name: '還沒學過' })).not.toBeNull());
    }
    await user.click(await button('對答案'));
    expect(screen.getByRole('alert')).toHaveTextContent('先填答案');
    const { file } = await (await import('./data')).loadSkill(EQ);
    await fill(user, { ...file.faded.item, ref: 'x', skill: EQ, origin: 'fixed' } as never);
    await user.click(await button('對答案'));
    await user.click(await button('看從哪裡開始'));
    expect(await screen.findByRole('link', { name: '開始這一課' })).toHaveAttribute('href', '/foundation/math/linear-eq');
    expect(statusOf(foundationState().rows.get(EQ))).not.toBe('new');
  });
});

describe('能力頁', () => {
  it('已經知道還不會的：短課在前，試題放到練習旁邊', async () => {
    const row = emptyRow(EQ);
    saveRows([{ ...row, core: { ...row.core, check: 'gap', at: 1 } }]);
    await open('/foundation/math/linear-eq');
    const lesson = await screen.findByRole('region', { name: '短課' }, wait);
    const practice = screen.getByRole('region', { name: '練習' });
    expect(screen.queryByRole('region', { name: /先試 3 題/ })).toBeNull();
    expect(within(practice).getByRole('button', { name: /先試 3 題/ })).toBeInTheDocument();
    expect(lesson.compareDocumentPosition(practice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('練習可以說不會：直接看做法，算沒做出來，不必亂填', async () => {
    const user = userEvent.setup();
    await open('/foundation/math/linear-eq');
    await user.click(await button('開始練習'));
    await screen.findByTestId('stem', {}, wait);
    expect(screen.queryByRole('button', { name: '不會，看做法' })).toBeNull();
    await user.click(await button('看提示'));
    await user.click(await button('不會，看做法'));
    const feedback = await screen.findByTestId('feedback');
    expect(within(feedback).getByRole('heading', { name: '這一題這樣做' })).toHaveFocus();
    expect(foundationState().rows.get(EQ)?.ev).toMatchObject([{ correct: false, hints: 1 }]);
  });
  it('先試 3 題做錯：看到的是剛才那一題，不是別的錯', async () => {
    const user = userEvent.setup();
    await open('/foundation/math/linear-eq');
    await user.click(await button('先試 3 題'));
    await answer(user, 'open', false);
    const stem = screen.getByTestId('stem').textContent!;
    await nextItem(user);
    const box = await screen.findByRole('region', { name: '剛才卡住的這一題' }, wait);
    expect(box.textContent).toContain(stem);
    expect(main()).toHaveTextContent('第 1 題還沒，試到這裡就夠了');
  });
  it('先試 3 題都對：狀態寫學習中', async () => {
    const user = userEvent.setup();
    await open('/foundation/math/linear-eq');
    await user.click(await button('先試 3 題'));
    for (let i = 0; i < 3; i++) {
      expect(main()).toHaveTextContent(`第 ${i + 1} 題，共 3 題`);
      await answer(user, 'open');
      await nextItem(user);
    }
    expect(await screen.findByRole('heading', { level: 2, name: '「一元一次方程式」這幾題你都會' })).toHaveFocus();
    expect(statusOf(foundationState().rows.get(EQ))).toBe('confirmed');
  });
  it('下一題：焦點回到題目，不留在頁面最外層', async () => {
    const user = userEvent.setup();
    await open('/foundation/math/linear-eq');
    await user.click(await button('先試 3 題'));
    await answer(user, 'open');
    await nextItem(user);
    expect(main()).toHaveTextContent('第 2 題');
    expect(document.activeElement).not.toBe(document.body);
    expect(main()).toContainElement(document.activeElement as HTMLElement);
  });
  it('錯法對不到就不指定是哪一種', () => {
    const list = [{ mistake: {} as never, skill: EQ }, { mistake: {} as never }];
    expect(mistakeAt(list, EQ)).toBe(0);
    expect(mistakeAt(list, 'f.math.ratio' as SkillId)).toBe(-1);
    expect(mistakeAt(list, null)).toBe(-1);
  });
  it('沒選過科目就開始練：這一科算選過的，首頁和明天的複習接得到；先試就都會的不算', async () => {
    const user = userEvent.setup();
    let view = await open('/foundation/math/linear-eq');
    await user.click(await button('先試 3 題'));
    for (let i = 0; i < 3; i++) {
      await answer(user, 'open');
      await nextItem(user);
    }
    expect(foundationState().prefs.subjects).toEqual([]);
    view.unmount();
    localStorage.clear();
    resetFoundationStore();
    view = await open('/foundation/math/linear-eq');
    await user.click(await button('開始練習'));
    await answer(user, 'open');
    expect(foundationState().prefs.subjects).toEqual(['math']);
    view.unmount();
    await open('/foundation');
    expect(await screen.findByRole('region', { name: '你的科目' }, wait)).toHaveTextContent('一元一次方程式');
  });
  it('練習做錯：說明在哪一步；離開再回來停在同一題，那一次作答不重複算', async () => {
    const user = userEvent.setup();
    const view = await open('/foundation/math/linear-eq');
    await user.click(await button('開始練習'));
    await answer(user, 'open', false);
    expect(within(screen.getByTestId('feedback')).getByRole('heading', { name: /再看一次這一步/ })).toBeInTheDocument();
    expect(foundationState().rows.get(EQ)?.ev).toHaveLength(1);
    view.unmount();
    resetFoundationStore();
    await open('/foundation/math/linear-eq');
    await user.click(await button('接著做'));
    await screen.findByTestId('stem', {}, wait);
    expect(main()).toHaveTextContent('第 2 題');
    expect(foundationState().rows.get(EQ)?.ev).toHaveLength(1);
  });
  it('看不懂的答案不算作答；三層提示照順序', async () => {
    const user = userEvent.setup();
    await open('/foundation/math/linear-eq');
    await user.click(await button('開始練習'));
    await screen.findByTestId('stem', {}, wait);
    await user.click(await button('對答案'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(foundationState().rows.size).toBe(0);
    await user.click(await button('看提示'));
    await user.click(await button('第 2 層提示'));
    expect(within(screen.getByRole('list', { name: '提示' })).getAllByRole('listitem')).toHaveLength(2);
  });
  it('桌機鍵盤：H 看提示、數字鍵選、Enter 對答案', async () => {
    setDesktopViewport();
    const user = userEvent.setup();
    await open('/foundation/his/tw-periods');
    await user.click(await button('開始練習'));
    await screen.findByTestId('stem', {}, wait);
    const item = await currentItem('open');
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('h');
    expect(await screen.findByRole('list', { name: '提示' })).toBeInTheDocument();
    if (item.kind === 'single') {
      await user.keyboard(String(item.options.findIndex((o) => o.key === item.answer) + 1));
      await user.keyboard('{Enter}');
      expect((await screen.findByTestId('feedback')).dataset['ok']).toBe('true');
    }
  });
  it('每個示範能力都打得開，也有快速複習', async () => {
    for (const id of EXAMPLES) {
      const [, s, slug] = id.split('.');
      const view = await open(`/foundation/${s}/${slug}?view=review`);
      expect(await button('開始，5 題')).toBeInTheDocument();
      expect(screen.getByRole('region', { name: '常見錯誤' })).toBeInTheDocument();
      view.unmount();
    }
  });
  it('不存在的能力與亂打的學科', async () => {
    await open('/foundation/math/nope');
    expect(await screen.findByRole('heading', { level: 1, name: '找不到這一頁' }, wait)).toBeInTheDocument();
    cleanup();
    await open('/foundation/xx');
    expect(await screen.findByRole('heading', { level: 1, name: '找不到這一頁' }, wait)).toBeInTheDocument();
  });
});

describe('各科', () => {
  it('不寫分母與百分比；下一步是連結', async () => {
    const clock = clockNow();
    saveRows([addEvidence(emptyRow(EQ), { eid: 'evidence-1', at: clock.now, day: clock.today, ref: null, family: 'both-sides', level: 1, correct: true, hints: 0, first: true, source: 'practice' }, clock)]);
    await open('/foundation/math');
    expect(await screen.findByRole('link', { name: '下一步：一元一次方程式' }, wait)).toBeInTheDocument();
    expect(main().textContent).not.toMatch(/%|\d\s*／\s*\d/);
  });
});

describe('從錯題來', () => {
  it('先試 2 題，隨時回得去考題；出題本身不改狀態', async () => {
    const user = userEvent.setup();
    await open(`/foundation/fix?skill=${EQ}&from=${encodeURIComponent('/math/gsat-matha-115#mq-3')}`);
    await press(user, /^先試 2 題/);
    expect(await screen.findByTestId('stem', {}, wait)).toBeInTheDocument();
    expect(main()).toHaveTextContent('一元一次方程式・第 1 題，共 2 題');
    expect(statusOf(foundationState().rows.get(EQ))).toBe('new');
    expect(screen.getByRole('link', { name: '回到 115 數學A 第 3 題' })).toHaveAttribute('href', '/math/gsat-matha-115#mq-3');
  });
  it('短課寫出要回去的地方；補先備也帶著，繞一圈還回得去', async () => {
    const user = userEvent.setup();
    await open(`/foundation/math/linear-eq?back=${encodeURIComponent('/review/today')}`);
    expect(await screen.findByRole('link', { name: '回到今天的複習' }, wait)).toHaveAttribute('href', '/review/today');
    await user.click(await button('先試 3 題'));
    for (let i = 0; i < 3; i++) {
      await answer(user, 'open');
      await nextItem(user);
    }
    expect(await screen.findByRole('link', { name: '回到今天的複習' }, wait)).toHaveAttribute('href', '/review/today');
  });
  it('連到沒有內容的能力：回得去原本那一頁，也連到那一科', async () => {
    await open(`/foundation/math/nope?back=${encodeURIComponent('/review/today')}`);
    expect(await screen.findByRole('link', { name: '回到今天的複習' }, wait)).toHaveAttribute('href', '/review/today');
    expect(screen.getByRole('link', { name: '看數學的全部能力' })).toHaveAttribute('href', '/foundation/math');
    cleanup();
    await open(`/foundation/math/nope?back=${encodeURIComponent('https://evil.example')}`);
    await screen.findByRole('link', { name: '看數學的全部能力' }, wait);
    expect(within(main()).getAllByRole('link').map((a) => a.getAttribute('href')).filter((h) => h?.includes('evil'))).toEqual([]);
  });
  it('站外的回去網址不收', async () => {
    await open(`/foundation/fix?skill=${EQ}&from=${encodeURIComponent('//evil.example')}`);
    await button(/^先試 2 題/);
    expect(within(main()).getAllByRole('link').map((a) => a.getAttribute('href')).filter((h) => h?.includes('evil'))).toEqual([]);
  });
});

it('做基礎能力的題不進考題的錯題本與單字的複習', async () => {
  const user = userEvent.setup();
  await open('/foundation/math/linear-eq');
  await user.click(await button('開始練習'));
  await answer(user, 'open', false);
  const keys = Object.keys(localStorage).filter((k) => !k.startsWith('gsat-foundation:v1:') && !/theme/.test(k));
  expect(keys).toEqual([]);
});
