/** 題目卡的「查單字」：站內字典，不碰 /api；作答前查過算看過提示。 */
import type { TutorAttempt, TutorItem } from '@gsat/shared';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { TutorCard, type CardMode } from './components/TutorCard';
import { makeItem } from './testFixtures';
import { hasWordLookup, lookupSentence, wordPieces } from './words';

const entry = (word: string, pos: string[], zh: string) => ({ id: `${word}|${pos.join('/')}|3`, word, level: 3, pos, zh, cefr: null, exam_total: 0, exam_answer: 0 });
const INDEX = { version: 't', count: 3, entries: [entry('reluctant', ['adj.'], '不情願的'), entry('arrive', ['v.'], '到達'), entry('eager', ['adj.'], '渴望的')] };
const VOCAB: TutorItem = makeItem(1, 'basic', {
  ref: 'bank:ai.vocab.b.001@1#1',
  unit: { subject: 'en', unit: 'context_meaning' },
  section: 'vocabulary',
  stem: 'Kevin was ___ to leave when the train <u>arrived</u>.',
  options: [
    { key: 'A', text: 'eager' },
    { key: 'B', text: 'reluctant' },
  ],
  answer: 'B',
  option_notes: {},
});

const calls: string[] = [];
let ok = true;
const realFetch = globalThis.fetch;
beforeEach(() => {
  calls.length = 0;
  ok = true;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input instanceof Request ? input.url : input));
    return ok ? new Response(JSON.stringify(INDEX), { headers: { 'content-type': 'application/json' } }) : new Response('x', { status: 404 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  clearDataCache();
});
function show(item: TutorItem, mode: CardMode = 'practice') {
  const onDone = vi.fn<(a: TutorAttempt) => void>();
  render(
    <MemoryRouter>
      <TutorCard item={item} mode={mode} title="第 1 題" onDone={onDone} />
    </MemoryRouter>,
  );
  return onDone;
}
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: '查單字' }));
  return screen.findByRole('dialog', { name: '查單字' });
};
const solve = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('radio', { name: /reluctant/ }));
  await user.click(screen.getByRole('button', { name: '對答案' }));
};

describe('查單字', () => {
  it('點句子或選項裡的字就看到意思；變化形找得到原形；只下載站內字典', async () => {
    const user = userEvent.setup();
    show(VOCAB);
    expect(calls).toEqual([]);
    const box = await open(user);
    await user.click(within(box).getByRole('button', { name: 'arrived' }));
    expect(await within(box).findByText('到達')).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'eager' }));
    expect(within(box).getByText('渴望的')).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Kevin' }));
    expect(within(box).getByText(/站內字典沒有/)).toHaveTextContent('Kevin');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/data/vocab/index.json');
  });
  it('作答前查過字算看過提示；打開沒有查、作答後才查都不算', async () => {
    const user = userEvent.setup();
    const looked = show(VOCAB);
    const box = await open(user);
    await user.click(within(box).getByRole('button', { name: 'eager' }));
    await within(box).findByText('渴望的');
    await user.click(within(box).getByRole('button', { name: '關閉' }));
    await solve(user);
    expect(looked.mock.calls[0]![0]).toMatchObject({ result: 'correct', hints: 1 });
    expect(screen.getByText(/看過提示或查過字/)).toBeInTheDocument();
  });
  it('只打開面板不算', async () => {
    const user = userEvent.setup();
    const done = show(VOCAB);
    const box = await open(user);
    await user.click(within(box).getByRole('button', { name: '關閉' }));
    await solve(user);
    expect(done.mock.calls[0]![0]).toMatchObject({ result: 'correct', hints: 0 });
    await open(user);
    expect(screen.queryByText(/算看過提示/)).not.toBeInTheDocument();
  });
  it('先試的時候沒有，作答後才有；別的題型與別科沒有', async () => {
    const user = userEvent.setup();
    show(VOCAB, 'check');
    expect(screen.queryByRole('button', { name: '查單字' })).not.toBeInTheDocument();
    await solve(user);
    expect(screen.getByRole('button', { name: '查單字' })).toBeInTheDocument();
    expect([hasWordLookup({ ...VOCAB, section: 'reading' }), hasWordLookup({ ...VOCAB, section: 'word_bank' }), hasWordLookup(makeItem(1, 'basic'))]).toEqual([false, true, false]);
  });
  it('字典載不到：照實說，題目照常做，可以再試', async () => {
    ok = false;
    const user = userEvent.setup();
    show(VOCAB);
    const box = await open(user);
    expect(await within(box).findByText(/字典沒有載入/)).toBeInTheDocument();
    ok = true;
    await user.click(within(box).getByRole('button', { name: '再試一次' }));
    await user.click(within(box).getByRole('button', { name: 'eager' }));
    await act(async () => undefined);
    expect(await within(box).findByText('渴望的')).toBeInTheDocument();
  });
});

describe('列出哪些字', () => {
  it('標記與空格不是字；連字號與撇號不拆', () => {
    expect(wordPieces("The <b>well-known</b> chef didn't [[3]] it.").filter((p) => p.word).map((p) => p.text)).toEqual(['The', 'well-known', 'chef', "didn't", 'it']);
  });
  it('文意選填用選文裡有這一格的那一句', () => {
    const passage = 'It was late. The bus [[2]] slowly. Then it [[3]] again.';
    expect(lookupSentence({ stem: '第 (3) 格要填哪一個？', passage })).toBe('Then it [[3]] again.');
    expect(lookupSentence({ stem: '第 (9) 格要填哪一個？', passage })).toBeNull();
    expect(lookupSentence({ stem: 'He ___ it.', passage: null })).toBe('He ___ it.');
  });
});
