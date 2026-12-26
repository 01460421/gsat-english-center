/** 選填有空格沒填：不批改、不用掉一次機會，說出哪一格沒填。 */
import type { TutorAttempt } from '@gsat/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';
import { prepareMathDom } from '../math/testSetup';
import { TutorCard, type CardMode } from './components/TutorCard';
import { makeItem } from './testFixtures';

beforeAll(prepareMathDom);

const item = makeItem(1, 'basic', { mode: 'cells', stem: '兩位數是多少？', options: [], answer: ['1', '2'], template: '\\square\\square', option_notes: {} });

it.each<CardMode>(['practice', 'check'])('%s：還有第 2 格沒填時不批改，填完才對答案', async (mode) => {
  const user = userEvent.setup();
  const onDone = vi.fn<(a: TutorAttempt) => void>();
  const { container } = render(
    <MemoryRouter>
      <TutorCard item={item} mode={mode} title="第 1 題" onDone={onDone} />
    </MemoryRouter>,
  );
  await waitFor(() => expect(container.querySelectorAll('[data-fill-row]')).toHaveLength(2));
  const submit = () => user.click(screen.getByRole('button', { name: '對答案' }));
  await submit();
  expect(screen.getByRole('status')).toHaveTextContent('還沒有填答案。');
  const mark = async (cell: number, digit: string) => {
    const row = container.querySelectorAll<HTMLElement>('[data-fill-row]')[cell - 1];
    await user.click(within(row as HTMLElement).getByRole('radio', { name: digit }));
  };
  await mark(1, '1');
  await submit();
  expect(screen.getByRole('status')).toHaveTextContent('還有第 2 格沒填。');
  expect(screen.queryByText(/還不對|答錯了/)).toBeNull();
  expect(onDone).not.toHaveBeenCalled();
  await mark(2, '2');
  await submit();
  expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ result: 'correct', tries: 1 }));
});
