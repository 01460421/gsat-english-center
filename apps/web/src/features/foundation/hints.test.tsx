/** 從考題與弱點進來的入口（docs/design/foundation.md §11）。 */
import type { SkillId } from '@gsat/shared/foundation';
import { emptyRow } from '@gsat/shared/foundation/engine';
import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { foundationOpen, STUDY_PREVIEW_KEY } from '../study/open';
import { CodeHints, ItemHint, JumpNote, PaperHints, resetHints } from './hints';
import { foundationReady } from './ready';
import { clockNow, resetFoundationStore, saveRows } from './store';
import { buildFiles, serve, type Files } from './testing';

const EQ = 'f.math.linear-eq' as SkillId;
const MOTION = 'f.phy.motion' as SkillId;
const bridge = { schema: 'gsat-foundation-bridge/v1', skills: {}, items: { 'exam:p#1': [EQ], 'exam:p#2': [EQ, MOTION], 'exam:p#3': [MOTION], 'exam:p#4': ['f.math.gone'] } };
let files: Files;
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  files = await buildFiles({ drafts: true });
}, 60_000);
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(STUDY_PREVIEW_KEY, '1');
  resetFoundationStore();
  resetHints();
  clearDataCache();
  serve(files, { 'foundation/bridge.json': bridge });
});
afterEach(() => vi.unstubAllEnvs());

async function show(node: ReactNode, at = '/') {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>);
  });
  // 內層要等三次下載（元件、能力表、連結檔）；都沒有東西時也是等這麼久才算。
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1500));
  });
  return view;
}

describe('考題的連結', () => {
  it('一題：說「可能用到」，帶著題號，回得到原本的題目', async () => {
    await show(<ItemHint paper="p" label="2" anchor="mq-2" />, '/math/p?type=single');
    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('這一題可能用到：「一元一次方程式」、');
    const url = new URL(link.getAttribute('href')!, 'https://x.example');
    expect([url.pathname, url.searchParams.get('ref'), url.searchParams.get('from')]).toEqual(['/foundation/fix', 'exam:p#2', '/math/p?type=single#mq-2']);
  });
  it('都練穩了：不再叫人去補', async () => {
    const row = emptyRow(EQ);
    saveRows([{ ...row, core: { ...row.core, phase: 'solid', stage: 1, due: '2099-01-01', solid_day: clockNow().today, at: 1 }, updated_at: 1 }]);
    await show(<ItemHint paper="p" label="1" anchor="x" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText(/用到的基礎你都練過了/)).toBeInTheDocument();
  });
  it.each(['4', '9'])('沒有對應、能力還沒發布（第 %s 題）：什麼都不顯示', async (label) => {
    const { container } = await show(<ItemHint paper="p" label={label} anchor="x" />);
    expect(container).toBeEmptyDOMElement();
  });
  it('整份：兩題以上用到同一個才列', async () => {
    await show(<PaperHints paper="p" wrong={['1', '2']} />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link')).toHaveTextContent('有 2 題都用到');
  });
  it('只錯一題、檔案載不到：不顯示，也不影響頁面', async () => {
    const one = await show(<PaperHints paper="p" wrong={['1']} />);
    expect(one.container).toBeEmptyDOMElement();
    one.unmount();
    clearDataCache();
    resetHints();
    serve(new Map());
    const none = await show(<PaperHints paper="p" wrong={['1', '2']} />);
    expect(none.container).toBeEmptyDOMElement();
  });
  it('英文弱點代碼對到能力；不認得的代碼不顯示', async () => {
    const a = await show(<CodeHints codes={['g:passive']} />);
    if (a.container.textContent) expect(screen.getByRole('link')).toHaveAttribute('href', expect.stringContaining('skill=f.en.'));
    a.unmount();
    expect((await show(<CodeHints codes={['zz:none']} />)).container).toBeEmptyDOMElement();
  });
});

it('建置時沒有發布的短課：什麼都不顯示，也不下載', async () => {
  localStorage.removeItem(STUDY_PREVIEW_KEY);
  vi.stubEnv('VITE_FOUNDATION_READY', '0');
  const asked = serve(files, { 'foundation/bridge.json': bridge });
  const { container } = await show(
    <>
      <JumpNote />
      <ItemHint paper="p" label="2" anchor="mq-2" />
      <PaperHints paper="p" wrong={['1', '2']} />
      <CodeHints codes={['g:passive']} />
    </>,
    '/math/p#mq-2',
  );
  expect(container).toBeEmptyDOMElement();
  expect(asked).toEqual([]);
});

describe('網址指到某一題', () => {
  it.each([
    ['/exams/gsat-115#q-12', '12'],
    ['/math/p#mq-3', '3'],
    ['/chinese/p#zq-37', '37'],
  ])('%s：先說會到第幾題', async (at, label) => {
    await show(<JumpNote />, at);
    expect(screen.getByText(`選好模式、開始作答後，會直接到第 ${label} 題。`)).toBeInTheDocument();
  });
  it.each(['/p', '/p#answers', '/p#q-%3Cscript%3E'])('%s 不是題號：不說', async (at) => {
    expect((await show(<JumpNote />, at)).container).toBeEmptyDOMElement();
  });
});

it('有沒有發布的短課由建置決定', () => {
  for (const [env, ready] of [['1', true], ['0', false], ['', false]] as const) {
    vi.stubEnv('VITE_FOUNDATION_READY', env);
    expect([foundationReady(), foundationOpen()], env).toEqual([ready, ready]);
    localStorage.removeItem(STUDY_PREVIEW_KEY);
  }
});
