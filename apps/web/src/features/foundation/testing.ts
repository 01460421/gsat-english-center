/** 頁面測試共用：把示範能力（含草稿）的建置輸出放進假的 fetch，並用題目代號算出正確答案。只給測試用。 */
import type { FoundationItem } from '@gsat/shared/foundation';
import { resolveItem, type Drill } from '@gsat/shared/foundation/engine';
import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { vi } from 'vitest';
import { loadSkill } from './data';
import { FOUNDATION_PREFIX, type DaySession, type OpenCheck } from './store';

export const EXAMPLES = ['f.math.linear-eq', 'f.phy.motion', 'f.en.passive', 'f.his.tw-periods', 'f.zh.locate'];
export type Files = Map<string, unknown>;
/** 在另一個 Node 裡產生：建置程式要的是真的檔案路徑，不是測試環境轉譯過的模組。 */
export async function buildFiles(o: { drafts: boolean; only?: string[] }): Promise<Files> {
  const { execFileSync } = (await import(/* @vite-ignore */ 'node:child_process' as string)) as { execFileSync: (cmd: string, args: string[], opt: object) => string };
  const code = `import('./scripts/lib/foundation-data.mjs').then((m)=>process.stdout.write(JSON.stringify([...m.buildFoundationData(${JSON.stringify({ only: EXAMPLES, subjectsDir: '/nonexistent', ...o })}).files])))`;
  return new Map(JSON.parse(execFileSync('node', ['-e', code], { encoding: 'utf8', maxBuffer: 1e9 })) as Array<[string, unknown]>);
}
/** 只回資料檔；其他（/api）一律 404，並記下問過哪些。 */
export function serve(files: Files, extra: Record<string, unknown> = {}): string[] {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      asked.push(url);
      const key = url.replace(/^.*\/data\//, '');
      const body = extra[key] ?? files.get(key);
      return Promise.resolve(body === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }));
    }),
  );
  return asked;
}

const box = <T>(name: string): T | null => (JSON.parse(localStorage.getItem(FOUNDATION_PREFIX + name) ?? 'null') as { data: T } | null)?.data ?? null;
/** 畫面上這一題的代號：找起點、今天的複習、能力頁各存在自己的鍵。 */
export function currentRef(where: 'check' | 'session' | 'open'): { id: string; ref: string } | null {
  if (where === 'check') {
    const c = box<OpenCheck>('check')?.current;
    return c ? { id: c.step.skill, ref: c.ref } : null;
  }
  const d = where === 'session' ? box<DaySession>('session')?.drill : Object.values(box<Record<string, Drill>>('open') ?? {})[0];
  return d?.current ?? null;
}
export async function currentItem(where: 'check' | 'session' | 'open'): Promise<FoundationItem> {
  const cur = currentRef(where);
  if (!cur) throw new Error(`${where} 沒有正在做的題`);
  const item = resolveItem((await loadSkill(cur.id)).pack, cur.ref);
  if (!item) throw new Error(`${cur.ref} 解不出來`);
  return item;
}

/** 照著答案（或故意錯）操作畫面；送出由呼叫端按。 */
export async function fill(user: UserEvent, item: FoundationItem, right = true): Promise<void> {
  const main = screen.getByRole('main');
  switch (item.kind) {
    case 'single': {
      const at = item.options.findIndex((o) => (o.key === item.answer) === right);
      await user.click(within(main).getAllByRole('radio')[at]!);
      return;
    }
    case 'multi': {
      const want = right ? item.answer : [item.options.find((o) => !item.answer.includes(o.key))!.key];
      const boxes = within(main).getAllByRole('checkbox');
      for (const k of want) await user.click(boxes[item.options.findIndex((o) => o.key === k)]!);
      return;
    }
    case 'number': {
      if (item.unit?.choices) await user.click(within(within(main).getByRole('group', { name: '單位' })).getAllByRole('radio')[item.unit.choices.indexOf(item.unit.answer)]!);
      const input = within(main).getByRole('textbox', { name: '你的答案' });
      await user.clear(input);
      await user.type(input, right ? item.answer : '98765');
      return;
    }
    case 'text': {
      const input = within(main).getByRole('textbox', { name: '你的答案' });
      await user.type(input, right ? item.accepted[0]! : 'zzz');
      return;
    }
    case 'order': {
      const now = item.entries.map((e) => e.key);
      const want = right ? item.answer : [...item.answer.slice(1), item.answer[0]!];
      for (let i = 0; i < want.length; i++)
        for (let j = now.indexOf(want[i]!); j > i; j--) {
          await user.click(within(main).getByRole('button', { name: `第 ${j + 1} 個上移` }));
          now.splice(j - 1, 0, now.splice(j, 1)[0]!);
        }
    }
  }
}

/** 這幾個鍵寫不進去（空間滿了）；回傳還原。換掉整個 localStorage：happy-dom 的 Storage 是 Proxy，攔不到它的 setItem。 */
export function fullFor(...keys: string[]): () => void {
  const real = globalThis.localStorage;
  const fake = new Proxy(real, {
    get: (_t, k) =>
      k === 'setItem'
        ? (key: string, value: string) => {
            if (keys.includes(key)) throw new DOMException('full', 'QuotaExceededError');
            real.setItem(key, value);
          }
        : typeof real[k as keyof Storage] === 'function'
          ? (real[k as 'getItem'] as (...a: unknown[]) => unknown).bind(real)
          : real[k as keyof Storage],
  });
  const put = (value: Storage) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
  put(fake);
  return () => void put(real);
}
