/** 練習裡的原文：同一段原文（含圖表）只出現一次，自己另有的題文、表格跟著那一題；手機可以打開面板對照；新詩看得出分節。 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { UnitItem, UnitTable } from '../../data/units';
import type { LibraryQuestion } from './data';
import { CardQuestions } from './Practice';
import { resetLibraryForTests } from './store';

const item = (stem: string): UnitItem => ({ no: 1, type: 'single', stem, skills: [], steps: [], hints: [], options: [{ key: 'A', text: '對', why: null }, { key: 'B', text: '錯', why: null }] as unknown as NonNullable<UnitItem['options']>, answer: ['A'], rev: 'r' });
const table = (caption: string): UnitTable => ({ caption, head: ['欄'], rows: [['格']], source: null }) as unknown as UnitTable;
const q = (key: string, passage: string, stem: string, extra: Partial<LibraryQuestion> = {}): LibraryQuestion => ({ key, unit: 'u', tier: 'basic', para: null, passage, stem: null, figures: [], tables: [], items: [item(stem)], ...extra });

beforeEach(() => {
  localStorage.clear();
  resetLibraryForTests();
});

describe('練習裡的原文', () => {
  it('三題共用一篇有表格的文章：文章與表格各一次；第二題自己的題文在它的題目裡', async () => {
    const text = '這是文章。\n[[TABLE:1]]\n文章完了。';
    const shared = { tables: [table('共用的表')] };
    render(<CardQuestions id="modern-x" title="甲" questions={[q('q01', text, '第一問', shared), q('q02', text, '第二問', { ...shared, stem: '另外假設下雨。' }), q('q03', text, '第三問', shared)]} />);
    expect(screen.getAllByText('這是文章。')).toHaveLength(1);
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(within(screen.getByRole('region', { name: '選文' })).getByText('第 1–3 題共用')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: /第 2 題/ })).getByText('另外假設下雨。')).toBeInTheDocument();

    const user = userEvent.setup();
    const look = screen.getByRole('button', { name: '看原文' });
    await user.click(look);
    const sheet = screen.getByRole('dialog', { name: '第 1–3 題共用' });
    expect(within(sheet).getByText('這是文章。')).toBeInTheDocument();
    expect(within(sheet).getByRole('table')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /關閉/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByText('這是文章。')).toHaveLength(1);
  });

  it('題目自己的表格：標在題目裡就畫在那裡，沒標的接在題文後面，都只有一次', () => {
    render(<CardQuestions id="extra-x" title="乙" questions={[q('q01', '短文。', '看原文回答'), q('q02', '短文。', '看表\n[[TABLE:1]]', { tables: [table('標了位置')] }), q('q03', '短文。', '沒有標', { tables: [table('沒標位置')] })]} />);
    expect(screen.getAllByText('短文。')).toHaveLength(1);
    expect(within(screen.getByRole('article', { name: /第 1 題/ })).queryByRole('table')).toBeNull();
    for (const n of [2, 3]) expect(within(screen.getByRole('article', { name: new RegExp(`第 ${n} 題`) })).getAllByRole('table')).toHaveLength(1);
  });

  it('新詩：節與節之間空一行', () => {
    render(<CardQuestions id="modern-y" title="丙" questions={[q('q01', '一節甲\n一節乙\n\n二節甲', '末節說什麼？')]} />);
    expect(screen.getByText('一節乙')).not.toHaveAttribute('data-gap');
    expect(screen.getByText('二節甲')).toHaveAttribute('data-gap');
  });
});
