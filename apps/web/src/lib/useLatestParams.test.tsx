/** 連續改兩個條件：第二個接著第一個改，不會把它蓋掉；網址換到別的（上一頁）就照網址。 */
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useNavigate } from 'react-router';
import { expect, it } from 'vitest';
import { useLatestParams } from './useLatestParams';

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={['/x?keep=1']}>{children}</MemoryRouter>;
const set = (key: string, value: string) => (p: URLSearchParams) => (p.set(key, value), p);

it('同一次更新裡改兩次，兩個都在', () => {
  const { result } = renderHook(() => ({ params: useLatestParams(), navigate: useNavigate() }), { wrapper });
  act(() => {
    const change = result.current.params[1];
    change(set('a', '1'));
    change(set('b', '2'));
  });
  expect(result.current.params[0].toString()).toBe('keep=1&a=1&b=2');
  act(() => void result.current.navigate('/x?a=9'));
  expect(result.current.params[0].toString()).toBe('a=9');
  act(() => result.current.params[1](set('b', '3')));
  expect(result.current.params[0].toString()).toBe('a=9&b=3');
});
