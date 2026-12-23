/**
 * 首頁的提問框（帶文字到 /chat、不打 API）、後端狀態（連得上時不顯示）、全部功能的短說明。
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendStatus } from '../../components/BackendStatus';
import { PAGES, isPageEnabled } from '../../modules';
import HomePage from '../../pages/HomePage';
import { ASK_EXAMPLES, AskBox } from './AskBox';
import { featureLine } from './featureLines';

const HEALTH = { ok: true, service: 'gsat-english-api', version: '0.1.0', time: '2026-10-07T00:00:00.000Z' };
const online = () => new Response(JSON.stringify(HEALTH), { headers: { 'Content-Type': 'application/json' } });

function Probe() {
  const { pathname, state } = useLocation();
  return <p data-testid="probe">{JSON.stringify({ pathname, state })}</p>;
}
function renderAsk() {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<AskBox />} />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}
const arrived = (chatText: string) => expect(screen.getByTestId('probe')).toHaveTextContent(JSON.stringify({ pathname: '/chat', state: { chatText } }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetchMock);
});

describe('提問框', () => {
  it('送出：去頭尾空白後帶到 /chat，不打 API', async () => {
    renderAsk();
    await userEvent.type(screen.getByRole('textbox'), '  affect 和 effect{Enter}');
    arrived('affect 和 effect');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('空白不送出，焦點回到輸入框', async () => {
    renderAsk();
    await userEvent.click(screen.getByRole('button', { name: '送出問題' }));
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('範例問題直接帶到 /chat', async () => {
    renderAsk();
    await userEvent.click(screen.getByRole('button', { name: ASK_EXAMPLES[1] }));
    arrived(ASK_EXAMPLES[1]);
  });

  it('輸入法選字中的 Enter 不送出', () => {
    renderAsk();
    const input = screen.getByRole('textbox');
    expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: true })).toBe(false);
    expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })).toBe(false);
    expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 })).toBe(true);
  });
});

describe('後端狀態', () => {
  it('連得上：什麼都不顯示', async () => {
    fetchMock.mockResolvedValue(online());
    render(<BackendStatus />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('連不上：說明影響與「重新檢查」；再檢查成功後消失', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(online());
    render(<BackendStatus />);
    expect(await screen.findByText('後端未連線')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '重新檢查' }));
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('全部功能', () => {
  const modules = PAGES.filter((p) => p.isStudyModule);

  it('每一項是標題＋短說明，不重複頁首的長說明', () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    const all = screen.getByRole('region', { name: '全部功能' });
    const enabled = modules.filter((p) => isPageEnabled(p, { assistant: false }));
    expect(within(all).getAllByRole('link').map((a) => a.getAttribute('href')).sort()).toEqual(enabled.map((p) => p.path).sort());
    for (const page of enabled) {
      expect(within(all).getByRole('link', { name: new RegExp(`^${page.title}`) })).toHaveTextContent(`${page.title}${featureLine(page)}`);
    }
  });

  it('每個學習模組都有短說明（10 字以內），不含其他模組的標題', () => {
    for (const page of modules) {
      const line = featureLine(page);
      expect(line, page.path).not.toBe(page.summary);
      expect(line.length, page.path).toBeLessThanOrEqual(10);
      for (const other of modules) if (other.path !== page.path) expect(line).not.toContain(other.title);
    }
  });
});
