/** 找起點做到一半、看過結果再返回，還有「結果說的起點＝今天排的第一課」（docs/design/foundation.md §4）。用真的數學路線前三站。 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { clearDataCache } from '../../data/client';
import { resetFoundationStore } from './store';
import { buildFiles, serve, type Files } from './testing';

vi.setConfig({ testTimeout: 60_000 });
let files: Files;
beforeAll(async () => {
  files = await buildFiles({ drafts: true, only: ['f.math.integers', 'f.math.fractions', 'f.math.sets', 'f.math.linear-eq'] });
}, 60_000);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetFoundationStore();
  clearDataCache();
  vi.stubGlobal('scrollTo', () => undefined);
  serve(files);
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
const main = () => screen.getByRole('main');
const button = (name: string | RegExp) => within(main()).findByRole('button', { name }, wait);
const press = async (user: UserEvent, name: string | RegExp) => {
  const b = await button(name);
  await act(async () => {
    await user.click(b);
    await new Promise((r) => setTimeout(r, 300));
  });
};

describe('找起點做到一半', () => {
  const half = async (user: UserEvent) => {
    const view = await open('/foundation/check/math');
    await press(user, '開始');
    await screen.findByTestId('stem', {}, wait);
    await press(user, '還沒學過');
    await waitFor(() => expect(main()).toHaveTextContent('第 2 題'));
    return view;
  };
  it('離開後首頁與科目頁都看得到；隔天回來停在同一題', async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T04:00:00Z') });
    (await half(user)).unmount();
    vi.setSystemTime(new Date('2026-12-21T04:00:00Z'));
    resetFoundationStore();
    let view = await open('/foundation');
    expect(await screen.findByRole('link', { name: '接著找起點，第 2 題' }, wait)).toHaveAttribute('href', '/foundation/check/math');
    view.unmount();
    view = await open('/foundation/math');
    expect(await screen.findByRole('link', { name: '接著找起點，第 2 題' }, wait)).toBeInTheDocument();
    view.unmount();
    await open('/foundation/check/math');
    await screen.findByTestId('stem', {}, wait);
    expect(main()).toHaveTextContent('第 2 題');
  });
  it('空白按「下一題」：說清楚按哪一個；看過結果再返回，結果還在；重新找才從頭', async () => {
    const user = userEvent.setup();
    let view = await half(user);
    await user.click(await button('下一題'));
    expect(screen.getByRole('alert')).toHaveTextContent('「下一題」');
    expect(screen.getByRole('alert')).toHaveTextContent('「還沒學過」');
    for (let i = 0; i < 13 && screen.queryByRole('button', { name: '還沒學過' }); i++) await press(user, '還沒學過');
    // 只用鍵盤的人：畫面換掉之後，焦點接到新的標題。
    expect(await screen.findByRole('heading', { name: '先一起做一題' }, wait)).toHaveFocus();
    view.unmount();
    view = await open('/foundation/check/math');
    const start = await screen.findByRole('link', { name: '開始這一課' }, wait);
    const name = within(screen.getByRole('region', { name: '從這裡開始' })).getAllByRole('paragraph')[0]!.textContent!;
    expect(start).toHaveAttribute('href', expect.stringMatching(/^\/foundation\/math\//));
    view.unmount();
    view = await open('/foundation');
    // 結果頁的起點就是首頁上這一科的下一課，科目頁說的也是同一個。
    expect(await screen.findByRole('region', { name: '你的科目' }, wait)).toHaveTextContent(name);
    view.unmount();
    view = await open('/foundation/math');
    expect(await screen.findByRole('link', { name: `下一步：${name}` }, wait)).toBeInTheDocument();
    view.unmount();
    await open('/foundation/check/math?new=1');
    expect(await button('開始')).toBeInTheDocument();
  });
});
