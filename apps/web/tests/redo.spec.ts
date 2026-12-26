/**
 * 交卷之後再寫一次（英文、數學、國綜、社會、自然、分科同一套）：
 *   交完卷不用捲動就看得到「再寫一次」（390×800 手機、1366×800 筆電）；
 *   只重寫錯的題，卷子的成績與單元複習都不變；
 *   再寫一次留下成績、回到開始畫面；第二次交卷列得出較早的成績，列表寫得出次數與下一步；可以刪除。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectNoHorizontalOverflow, fakeBackend } from './support/backend';
import { chooseOption } from './support/options';

interface Item {
  label: string;
  type?: string;
  mode?: string;
  answer: string | string[] | null;
  fill?: { cells: string[]; answer_cells: Record<string, string> };
}
const itemsOf = (dir: string, paper: string): Item[] =>
  (JSON.parse(readFileSync(fileURLToPath(new URL(`../public/data/${dir}/${paper}.json`, import.meta.url)), 'utf8')) as { sections: { groups: { items?: Item[]; questions?: Item[] }[] }[] }).sections.flatMap((s) => s.groups.flatMap((g) => g.items ?? g.questions ?? []));

const SUBJECTS = [
  { name: '英文', dir: 'exams', list: '/exams', paper: 'gsat-115', key: 'gsat-exam-attempt', anchor: 'q-' },
  { name: '數學', dir: 'math', list: '/math', paper: 'gsat-matha-115', key: 'gsat-math-attempt', anchor: 'mq-' },
  { name: '國綜', dir: 'chinese', list: '/chinese', paper: 'gsat-chinese-115', key: 'gsat-chinese-attempt', anchor: 'zq-' },
  { name: '社會', dir: 'social', list: '/social', paper: 'gsat-social-115', key: 'gsat-social-attempt', anchor: 'sq-' },
  { name: '自然', dir: 'science', list: '/science', paper: 'gsat-nat-115', key: 'gsat-science-attempt', anchor: 'nq-' },
  { name: '分科物理', dir: 'science', list: '/science?subject=physics', paper: 'ast-phy-115', key: 'gsat-science-attempt', anchor: 'nq-' },
] as const;
type Subject = (typeof SUBJECTS)[number];
const HISTORY = 'gsat-attempt-history:v1';

/** 考試模式、除了 wrong 以外都寫對的一份作答（正解只用程式放進去，不印出來）。 */
function seeded(s: Subject, wrong: readonly string[]): string {
  const answers: Record<string, string | string[]> = {};
  for (const i of itemsOf(s.dir, s.paper)) {
    if (wrong.includes(i.label)) continue;
    if (i.fill) answers[i.label] = i.fill.cells.map((c) => i.fill!.answer_cells[c]!);
    else if (/^(?:single|multi|bank_choice)/.test(i.type ?? i.mode ?? '') && i.answer !== null) answers[i.label] = i.answer;
  }
  const at = '2026-10-04T02:00:00.000Z';
  return JSON.stringify({ v: 1, examId: s.paper, mode: 'exam', answers, revealed: [], timeLimitSec: 6000, elapsedSec: 60, startedAt: at, updatedAt: at, submittedAt: null, submitReason: null, result: null });
}
const singles = (s: Subject): Item[] => itemsOf(s.dir, s.paper).filter((i) => /^single/.test(i.type ?? i.mode ?? ''));
const card = (page: Page, s: Subject, label: string) => page.locator(`[id="${s.anchor}${label}"]`);
async function pick(page: Page, s: Subject, item: Item, right: boolean): Promise<void> {
  const answer = String(item.answer);
  const at = /\d/.test(answer) ? Number(answer) - 1 : answer.charCodeAt(0) - 65;
  await chooseOption(card(page, s, item.label).getByRole('radio').nth(right ? at : at === 0 ? 1 : 0));
}
async function submit(page: Page): Promise<void> {
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
}
async function open(page: Page, s: Subject, wrong: readonly string[]): Promise<void> {
  await page.goto(`/${s.dir}/${s.paper}`);
  await expect(page.getByRole('button', { name: '開始作答' })).toBeVisible();
  await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [`${s.key}:v1:${s.paper}`, seeded(s, wrong)]);
  await page.reload();
}
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
interface Rec {
  kind: string;
  key: string;
  data: { exam?: Record<string, [0 | 1, number]>; due?: string | null } | null;
}
/** 記在單元裡的錯題與排好的複習。 */
const review = (page: Page) =>
  page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('gsat-tutor:v1') ?? '[]') as Rec[];
    return {
      wrong: all.flatMap((r) => (r.kind === 'note' ? Object.entries(r.data?.exam ?? {}).flatMap(([k, [ok]]) => (ok === 0 ? [`${r.key} ${k}`] : [])) : [])).sort(),
      due: all.flatMap((r) => (r.kind === 'unit' ? [`${r.key} ${r.data?.due}`] : [])).sort(),
    };
  });
/** 整個按鈕都在畫面裡，沒有被固定的工具列或底部導覽蓋住。 */
async function expectInView(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  await expect(button).toBeVisible();
  const at = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const on = (x: number, y: number) => el.contains(document.elementFromPoint(x, y));
    return { scroll: window.scrollY, top: r.top, bottom: r.bottom, h: window.innerHeight, hit: on(r.left + r.width / 2, r.top + 4) && on(r.left + r.width / 2, r.bottom - 4) };
  });
  expect(at.scroll).toBe(0);
  expect(at.top).toBeGreaterThanOrEqual(0);
  expect(at.bottom).toBeLessThanOrEqual(at.h);
  expect(at.hit).toBe(true);
}

for (const s of SUBJECTS) {
  test(`${s.name}：交卷 → 只重寫錯的題 → 再寫一次 → 比較兩次`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const mobile = testInfo.project.name === 'mobile';
    const size = mobile ? { width: 390, height: 800 } : { width: 1366, height: 800 };
    await page.setViewportSize(size);
    const errors = collectErrors(page);
    await fakeBackend(page);
    const [a, b] = singles(s) as [Item, Item];
    await open(page, s, [a.label, b.label]);
    await pick(page, s, a, false);
    await pick(page, s, b, false);
    await submit(page);

    // 1. 交完卷不用捲動就看得到
    const heading = page.getByRole('heading', { name: '交卷結果' });
    await expect(heading).toBeFocused();
    await expectInView(page, '再寫一次');
    await expect(page.getByText('再寫一次時，成績會留著，作答會清空。')).toBeVisible();
    await expect(page.getByRole('heading', { name: '較早的成績' })).toHaveCount(0);
    await expect.poll(async () => (await review(page)).wrong.length).toBeGreaterThan(0);
    const noted = await review(page);
    if (process.env['REDO_SHOTS']) await page.screenshot({ path: `${process.env['REDO_SHOTS']}/${s.paper}-${size.width}-result.png` });
    await page.setViewportSize({ width: mobile ? 320 : 1366, height: 800 });
    await expectNoHorizontalOverflow(page, mobile);
    await page.setViewportSize(size);

    // 2. 只重寫錯的題：只有那兩題，成績與單元複習都不變
    const paperKey = `${s.key}:v1:${s.paper}`;
    const finished = await stored(page, paperKey);
    await page.getByRole('button', { name: '只重寫錯的題（2 題）' }).click();
    const retry = page.getByRole('heading', { name: '只重寫錯的題（2 題）' });
    await expect(retry).toBeFocused();
    await expect(card(page, s, a.label)).toBeVisible();
    const other = singles(s).find((i) => i.label !== a.label && i.label !== b.label)!;
    await expect(card(page, s, other.label)).toHaveCount(0);
    await pick(page, s, a, true);
    await page.reload();
    await expect(card(page, s, a.label).getByRole('radio', { checked: true })).toHaveCount(1);
    await pick(page, s, b, false);
    await expectNoHorizontalOverflow(page, mobile);
    if (process.env['REDO_SHOTS']) await page.screenshot({ path: `${process.env['REDO_SHOTS']}/${s.paper}-${size.width}-retry.png` });
    await submit(page);
    await expect(page.getByText('重寫 2 題，做對 1 題。這份卷子的成績沒有變。')).toBeVisible();
    expect(await stored(page, paperKey)).toBe(finished);
    expect(await review(page)).toEqual(noted);
    await page.getByRole('button', { name: '回到成績' }).click();
    await expect(heading).toBeVisible();
    await expect(page).not.toHaveURL(/retry/);
    // 做完的再按一次是重新練，不是打開上次的結果
    await page.getByRole('button', { name: '只重寫錯的題（2 題）' }).click();
    await expect(retry).toBeFocused();
    await expect(page.getByRole('button', { name: '交卷', exact: true })).toBeVisible();
    await expect(card(page, s, a.label).getByRole('radio', { checked: true })).toHaveCount(0);
    await page.getByRole('button', { name: '回到成績' }).click();

    // 3. 再寫一次：成績留著，回到開始畫面
    await page.getByRole('button', { name: '再寫一次', exact: true }).click();
    await expect(page.getByRole('button', { name: '開始作答' })).toBeVisible();
    await expect(page.getByText(/^上次（.*）的成績/)).toBeVisible();
    await expect(page.locator('h1')).toBeFocused();
    expect(await stored(page, paperKey)).toBeNull();
    const history = JSON.parse((await stored(page, HISTORY))!) as { v: number; papers: Record<string, { earned: number; max: number; wrong: string[]; mode: string }[]> };
    expect(history.v).toBe(1);
    expect(history.papers[s.paper]).toHaveLength(1);
    expect(history.papers[s.paper]![0]).toMatchObject({ mode: 'exam', wrong: [a.label, b.label] });
    expect(await review(page)).toEqual(noted);
    const { earned, max } = history.papers[s.paper]![0]!;

    // 列表：還沒重寫也看得到上次的成績
    await page.goto(s.list);
    const row = page.getByRole('main').locator('li, tr').filter({ has: page.locator(`a[href^="/${s.dir}/${s.paper}"]`) }).last();
    await expect(row).toContainText(`上次 ${earned}／${max}・寫過 1 次`);

    // 4. 第二次：空白交卷，列得出較早的成績
    await page.goto(`/${s.dir}/${s.paper}`);
    await page.getByRole('radio', { name: /考試模式/ }).check({ force: true });
    await page.getByRole('button', { name: '開始作答' }).click();
    await submit(page);
    await expectInView(page, '再寫一次');
    const earlier = page.getByRole('region', { name: '較早的成績' });
    await expect(earlier.getByRole('listitem')).toHaveCount(1);
    await expect(earlier).toContainText(`${earned}／${max}`);
    await expect(earlier).toContainText(/這次比上次少 [\d.]+ 分。/);
    // 上次記到單元的錯題都還在，一題一筆；排好的複習沒有往後延。
    await expect.poll(async () => (await review(page)).wrong).toEqual(expect.arrayContaining(noted.wrong));
    const after = await review(page);
    expect(new Set(after.wrong).size).toBe(after.wrong.length);
    expect(after.due).toEqual(expect.arrayContaining(noted.due));
    if (process.env['REDO_SHOTS']) await page.screenshot({ path: `${process.env['REDO_SHOTS']}/${s.paper}-${size.width}-second.png`, fullPage: false });
    await expectNoHorizontalOverflow(page, mobile);

    await page.goto(s.list);
    await expect(row).toContainText('已交卷');
    await expect(row).toContainText('寫過 2 次・看檢討或再寫');
    if (process.env['REDO_SHOTS']) await page.screenshot({ path: `${process.env['REDO_SHOTS']}/${s.paper}-${size.width}-list.png` });
    await page.setViewportSize({ width: mobile ? 320 : 1366, height: 800 });
    await expectNoHorizontalOverflow(page, mobile);
    await page.setViewportSize(size);

    // 5. 刪除較早的成績：這次的留著
    await page.goto(s.dir === 'math' ? `/math/${s.paper}/results` : `/${s.dir}/${s.paper}`);
    await page.getByRole('button', { name: '刪除較早的成績' }).click();
    await page.getByRole('button', { name: '確定刪除' }).click();
    await expect(earlier).toHaveCount(0);
    await expect(page.getByText('已刪除較早的成績。')).toBeFocused();
    expect(await stored(page, HISTORY)).toBeNull();
    await expect(heading).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('兩個分頁：甲再寫一次並開始作答，乙在舊成績按再寫一次會接到甲那一次，成績只記一筆', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '和螢幕大小無關，跑一次就好');
  const s = SUBJECTS[2];
  await fakeBackend(page);
  await open(page, s, [singles(s)[0]!.label]);
  await submit(page);
  const old = await context.newPage();
  await fakeBackend(old);
  await old.goto(page.url());
  await expect(old.getByRole('heading', { name: '交卷結果' })).toBeVisible();
  await page.getByRole('button', { name: '再寫一次', exact: true }).click();
  await page.getByRole('radio', { name: /考試模式/ }).check({ force: true });
  await page.getByRole('button', { name: '開始作答' }).click();
  await pick(page, s, singles(s)[1]!, true);
  await old.getByRole('button', { name: '再寫一次', exact: true }).click();
  await expect(old.getByText(/已接續上次的作答進度（考試模式，已答 1 題）/)).toBeVisible();
  const history = JSON.parse((await stored(old, HISTORY))!) as { papers: Record<string, unknown[]> };
  expect(history.papers[s.paper]).toHaveLength(1);
});

test('兩個分頁停在同一次成績：甲再寫一次之後，乙不把這次當成較早的，清除作答也真的清掉', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '和螢幕大小無關，跑一次就好');
  const s = SUBJECTS[2];
  await fakeBackend(page);
  await open(page, s, [singles(s)[0]!.label]);
  await submit(page);
  const old = await context.newPage();
  await fakeBackend(old);
  await old.goto(page.url());
  await expect(old.getByRole('heading', { name: '交卷結果' })).toBeVisible();
  await page.getByRole('button', { name: '再寫一次', exact: true }).click();
  await expect(page.getByRole('button', { name: '開始作答' })).toBeVisible();
  await expect.poll(() => stored(old, HISTORY)).not.toBeNull();
  await expect(old.getByRole('heading', { name: '較早的成績' })).toHaveCount(0);
  await old.getByRole('button', { name: '清除作答，重新開始' }).click();
  await old.getByRole('button', { name: '確定清除' }).click();
  await expect(old.getByRole('button', { name: '開始作答' })).toBeVisible();
  expect(await stored(old, HISTORY)).toBeNull();
});

for (const s of [SUBJECTS[0], SUBJECTS[2]]) {
  test(`${s.name}：有打的字時先問一次，取消什麼都不動`, async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    await fakeBackend(page);
    await open(page, s, [singles(s)[0]!.label]);
    const key = `${s.key}:v1:${s.paper}`;
    const written = itemsOf(s.dir, s.paper).find((i) => !/^(?:single|multi|bank_choice)/.test(i.type ?? i.mode ?? ''))!;
    await page.evaluate(([k, label]) => {
      const a = JSON.parse(localStorage.getItem(k!)!) as { answers: Record<string, unknown> };
      a.answers[label!] = '我打的字';
      localStorage.setItem(k!, JSON.stringify(a));
    }, [key, written.label]);
    await page.reload();
    await submit(page);
    const before = await stored(page, key);
    await page.getByRole('button', { name: '再寫一次', exact: true }).click();
    await expect(page.getByText(/這次打的字和自評會一起清掉/)).toBeVisible();
    await expect(page.getByRole('button', { name: '取消' })).toBeFocused();
    await page.setViewportSize({ width: mobile ? 320 : 1280, height: 800 });
    await expectNoHorizontalOverflow(page, mobile);
    await page.getByRole('button', { name: '取消' }).click();
    await expect(page.getByRole('button', { name: '再寫一次', exact: true })).toBeFocused();
    expect(await stored(page, key)).toBe(before);
    await page.getByRole('button', { name: '再寫一次', exact: true }).click();
    await page.getByRole('button', { name: '清掉並再寫一次' }).click();
    await expect(page.getByRole('button', { name: '開始作答' })).toBeVisible();
    expect(await stored(page, key)).toBeNull();
  });
}

test('國文主題題組：再寫一次直接開始，上次的成績寫在題目上面', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/chinese');
  await page.locator('main a[href^="/chinese/units/"]').first().click();
  await submit(page);
  await page.getByRole('button', { name: '再寫一次', exact: true }).click();
  await expect(page.getByRole('button', { name: '交卷', exact: true })).toBeVisible();
  await expect(page.getByText(/^上次（.*）的成績/)).toBeVisible();
  await submit(page);
  await expect(page.getByRole('region', { name: '較早的成績' }).getByRole('listitem')).toHaveCount(1);
});

test('空間滿了存不下成績：不清掉作答，寫明原因；清除全部時連較早的成績一起刪', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', '和螢幕大小無關，跑一次就好');
  const s = SUBJECTS[2];
  await fakeBackend(page);
  await open(page, s, [singles(s)[0]!.label]);
  await submit(page);
  const before = await stored(page, `${s.key}:v1:${s.paper}`);
  await page.evaluate((k) => {
    const set = Storage.prototype.setItem;
    (window as unknown as { restore: () => void }).restore = () => (Storage.prototype.setItem = set);
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === k) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  }, HISTORY);
  await page.getByRole('button', { name: '再寫一次', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: '還沒有重新開始' })).toBeVisible();
  expect(await stored(page, `${s.key}:v1:${s.paper}`)).toBe(before);
  await page.evaluate(() => (window as unknown as { restore: () => void }).restore());
  await page.getByRole('button', { name: '再寫一次', exact: true }).click();
  await page.getByRole('button', { name: '開始作答' }).click();
  await submit(page);
  await page.getByRole('button', { name: '清除作答，重新開始' }).click();
  await expect(page.getByText(/較早的 1 次成績也會一起刪除/)).toBeVisible();
  await page.getByRole('button', { name: '確定清除' }).click();
  await expect(page.getByRole('button', { name: '開始作答' })).toBeVisible();
  expect(await stored(page, HISTORY)).toBeNull();
});
