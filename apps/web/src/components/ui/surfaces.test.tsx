/**
 * 卡片、標章、提示（components/ui/Card.tsx、Badge.tsx、Alert.tsx；docs/design/highlighter-redesign.md §1、§6）。
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Alert, alertCls } from './Alert';
import { Badge, badgeCls } from './Badge';
import { Card, calloutCls, cardCls, cardCompactCls, cardLinkCls } from './Card';

const tokens = (cls: string) => cls.split(/\s+/);

describe('卡片', () => {
  it('沒有包起來的框：區塊只有上緣分隔線、左右貼齊；可點的與說明是淡底；都沒有陰影', () => {
    for (const cls of [cardCls, cardCompactCls]) {
      expect(tokens(cls)).toEqual(expect.arrayContaining(['border-t', 'border-line', 'px-0']));
      expect(tokens(cls)).not.toContain('border');
    }
    expect(tokens(cardLinkCls)).toEqual(expect.arrayContaining(['rounded-control', 'bg-surface-2', 'hover:bg-primary-soft']));
    expect(tokens(calloutCls)).toEqual(['rounded-control', 'bg-surface-2', 'p-4']);
    for (const cls of [cardCls, cardCompactCls, cardLinkCls, calloutCls]) expect(cls).not.toMatch(/shadow/);
  });

  it('<Card>：as 與 variant', () => {
    render(
      <Card as="section" aria-label="說明" variant="callout">
        內容
      </Card>,
    );
    expect(screen.getByRole('region', { name: '說明' }).className).toBe(calloutCls);
  });
});

describe('標章', () => {
  it('xs 至少 20 高、12px（下限）；sm 24 高、14px；圓角不是膠囊；顏色只用 token', () => {
    expect(tokens(badgeCls('neutral', 'xs'))).toEqual(expect.arrayContaining(['min-h-5', 'text-xs', 'font-medium', 'rounded-md', 'bg-surface-2', 'text-muted']));
    expect(tokens(badgeCls('ok', 'sm'))).toEqual(expect.arrayContaining(['min-h-6', 'text-meta', 'bg-ok-soft', 'text-ok']));
    expect(tokens(badgeCls('bad'))).toEqual(expect.arrayContaining(['bg-bad-soft', 'text-bad']));
    expect(tokens(badgeCls('ai'))).toEqual(tokens(badgeCls('neutral')));
    // 黃色只留給真正的警告。
    expect(tokens(badgeCls('warn'))).toEqual(expect.arrayContaining(['bg-badge-bg', 'text-badge-fg']));
    expect(badgeCls('primary')).not.toMatch(/\[0\.\d+rem\]|\/\d+\b/);
  });

  it('AI 標章是安靜的灰字，不帶圖示；要圖示時自己給 icon', () => {
    const { container, rerender } = render(<Badge tone="ai">AI 出題</Badge>);
    expect(container.querySelector('svg')).toBeNull();
    rerender(
      <Badge tone="ai" icon={<svg />}>
        AI 出題
      </Badge>,
    );
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('提示', () => {
  it('錯誤：淡紅底（沒有框線）、標題紅字、內文 fg；role 由呼叫端決定（常駐提示不用 alert）', () => {
    const { rerender } = render(
      <Alert tone="error" title="送出失敗" role="alert">
        作答還在，等一下再試一次。
      </Alert>,
    );
    const box = screen.getByRole('alert');
    expect(tokens(box.className)).toEqual(expect.arrayContaining(['border-transparent', 'bg-bad-soft', 'text-fg']));
    expect(screen.getByText('送出失敗').className).toContain('text-bad');
    rerender(<Alert tone="info">作答紀錄只存在這台裝置</Alert>);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('四種外觀都用 token、沒有框線；AI 說明不是黃色', () => {
    expect(tokens(alertCls('success'))).toEqual(expect.arrayContaining(['border-transparent', 'bg-ok-soft']));
    expect(tokens(alertCls('warn'))).toEqual(expect.arrayContaining(['border-transparent', 'bg-badge-bg', 'text-badge-fg']));
    expect(tokens(alertCls('info'))).toContain('bg-surface-2');
    expect(alertCls('ai')).not.toMatch(/badge/);
    for (const t of ['info', 'warn', 'ai', 'error', 'success'] as const) expect(alertCls(t)).not.toMatch(/\/\d+\b/);
  });
});
