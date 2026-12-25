/**
 * 歷屆題寫錯回到單元（docs/design/one-study.md §2.10、學生路徑 15）：
 *   六個科目：考卷寫錯三題 → 交卷 → 成績頁的單元連結 → 單元頁看得到 → 隔天今天的複習有這個單元；
 *   題號對照載不到：寫明還沒記到，重新整理之後仍然可以再試；
 *   練習模式看答案、依主題挑題；英文題型練習沒做對的題。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectNoHorizontalOverflow, fakeBackend } from './support/backend';
import { chooseOption } from './support/options';

const data = (file: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(`../public/data/${file}`, import.meta.url)), 'utf8'));
interface Item {
  label: string;
  type?: string;
  mode?: string;
  answer: string | string[] | null;
  fill?: { cells: string[]; answer_cells: Record<string, string> };
}
const itemsOf = (file: string): Item[] => (data(file) as { sections: { groups: { items?: Item[]; questions?: Item[] }[] }[] }).sections.flatMap((s) => s.groups.flatMap((g) => g.items ?? g.questions ?? []));
const unitsOf = (paper: string) => (data(`units/by-paper/${paper}.json`) as { units: Record<string, string[]> }).units;
const names = new Map<string, string>((data('units/index.json') as { subjects: { code: string; units: { code: string; name: string }[] }[] }).subjects.flatMap((s) => s.units.map((u) => [`${s.code}/${u.code}`, u.name] as const)));

const SUBJECTS = [
  { name: '英文', dir: 'exams', paper: 'gsat-115', key: 'gsat-exam-attempt', anchor: 'q-' },
  { name: '數學', dir: 'math', paper: 'gsat-matha-115', key: 'gsat-math-attempt', anchor: 'mq-' },
  { name: '國文', dir: 'chinese', paper: 'gsat-chinese-115', key: 'gsat-chinese-attempt', anchor: 'zq-' },
  { name: '社會', dir: 'social', paper: 'gsat-social-115', key: 'gsat-social-attempt', anchor: 'sq-' },
  { name: '自然', dir: 'science', paper: 'gsat-nat-115', key: 'gsat-science-attempt', anchor: 'nq-' },
  { name: '分科物理', dir: 'science', paper: 'ast-phy-115', key: 'gsat-science-attempt', anchor: 'nq-' },
] as const;
type Subject = (typeof SUBJECTS)[number];
const DAY1 = new Date('2026-10-05T10:00:00+08:00');
const DAY2 = new Date('2026-10-06T10:00:00+08:00');

/** 考試模式、除了 wrong 以外都寫對的一份作答（正解只用程式放進去，不印出來）。 */
function seeded(s: Subject, wrong: readonly string[]) {
  const answers: Record<string, string | string[]> = {};
  for (const i of itemsOf(`${s.dir}/${s.paper}.json`)) {
    if (wrong.includes(i.label)) continue;
    if (i.fill) answers[i.label] = i.fill.cells.map((c) => i.fill!.answer_cells[c]!);
    else if (/^(?:single|multi|bank_choice)/.test(i.type ?? i.mode ?? '') && i.answer !== null) answers[i.label] = i.answer;
  }
  const at = DAY1.toISOString();
  return JSON.stringify({ v: 1, examId: s.paper, mode: 'exam', answers, revealed: [], timeLimitSec: 6000, elapsedSec: 60, startedAt: at, updatedAt: at, submittedAt: null, submitReason: null, result: null });
}
const firstSingles = (s: Subject): Item[] => itemsOf(`${s.dir}/${s.paper}.json`).filter((i) => /^single/.test(i.type ?? i.mode ?? '')).slice(0, 3);
/** 從畫面上選一個錯的選項。 */
async function pickWrong(page: Page, s: Subject, item: Item): Promise<void> {
  const answer = String(item.answer);
  const right = /\d/.test(answer) ? Number(answer) - 1 : answer.charCodeAt(0) - 65;
  await chooseOption(page.locator(`[id="${s.anchor}${item.label}"]`).getByRole('radio').nth(right === 0 ? 1 : 0));
}
async function submit(page: Page): Promise<void> {
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
  await expect(page.getByRole('heading', { name: '交卷結果' })).toBeVisible();
}
interface Rec {
  kind: string;
  key: string;
  data: { exam?: Record<string, [0 | 1, number]>; due?: string | null } | null;
}
const records = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gsat-tutor:v1') ?? '[]') as Rec[]);
const wrongKeys = async (page: Page): Promise<string[]> => [...new Set((await records(page)).flatMap((r) => (r.kind === 'note' ? Object.entries(r.data?.exam ?? {}).flatMap(([k, [ok]]) => (ok === 0 ? [k] : [])) : [])))].sort();

for (const s of SUBJECTS) {
  test(`${s.name}：寫錯三題 → 交卷 → 單元連結 → 單元頁 → 隔天的複習`, async ({ page }, testInfo) => {
    const mobile = testInfo.project.name === 'mobile';
    const errors = collectErrors(page);
    await fakeBackend(page);
    await page.clock.install({ time: DAY1 });
    const wrong = firstSingles(s);
    await page.addInitScript(([k, v]) => {
      if (localStorage.getItem(k!) === null) localStorage.setItem(k!, v!);
    }, [`${s.key}:v1:${s.paper}`, seeded(s, wrong.map((i) => i.label))]);
    await page.goto(`/${s.dir}/${s.paper}`);
    for (const item of wrong) await pickWrong(page, s, item);
    await submit(page);

    const map = unitsOf(s.paper);
    const mine = wrong.filter((i) => (map[i.label] ?? []).length > 0);
    await expect(page.getByText(`沒做對的 ${mine.length} 題記到這些單元，在單元頁看得到；寫了日期的，那天會排進今天的複習：`)).toBeVisible();
    await expect(page.getByText('10 月 6 日（二）複習', { exact: true })).toHaveCount(new Set(mine.map((i) => map[i.label]![0]!)).size);
    expect(await wrongKeys(page)).toEqual(mine.map((i) => `${s.paper}#${i.label}`).sort());
    // 排的是每一題的第一個單元，都在明天（不到 3 個單元以上時）。
    const planned = [...new Set(mine.map((i) => map[i.label]![0]!))];
    expect((await records(page)).filter((r) => r.kind === 'unit').map((r) => [r.key, r.data?.due]).sort()).toEqual(planned.map((u) => [u, '2026-10-06']).sort());
    await expectNoHorizontalOverflow(page, mobile);

    const unit = map[mine[0]!.label]![0]!;
    const here = mine.filter((i) => map[i.label]!.includes(unit));
    await page.getByRole('link', { name: `${names.get(unit)!}（${here.length} 題）` }).click();
    await expect(page).toHaveURL(new RegExp(`/review/${unit}$`));
    for (const i of here) await expect(page.getByRole('group', { name: /^歷屆題 \d+ 題$/ }).getByRole('link', { name: new RegExp(`第 ${i.label} 題$`) })).toBeVisible();
    // 「已經會了」：從清單消失。
    await page.getByRole('button', { name: new RegExp(`^已經會了：.*第 ${here[0]!.label} 題$`) }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^已經會了：.*第 ${here[0]!.label} 題$`) })).toHaveCount(0);

    await page.clock.setSystemTime(DAY2);
    await page.goto('/review/today');
    await page.getByRole('button', { name: /^開始，約 \d+ 分鐘$/ }).click();
    await expect(page.getByText(new RegExp(`(?:${planned.map((u) => names.get(u)!).join('|')})・單元確認`)).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('題號對照載不到：寫明還沒記到，重新整理之後再試一次才記；320 寬不超出', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  await fakeBackend(page);
  let down = true;
  await page.route('**/data/units/by-paper/**', (route) => (down ? route.abort() : route.continue()));
  await page.goto('/social/gsat-social-115');
  await page.getByRole('radio', { name: /考試模式/ }).check({ force: true });
  await page.getByRole('button', { name: '開始作答' }).click();
  await submit(page);
  const note = page.getByRole('status').filter({ hasText: '還沒記到單元複習' });
  await expect(note).toBeVisible();
  if (mobile) await page.setViewportSize({ width: 320, height: 667 });
  await expectNoHorizontalOverflow(page, mobile);
  await note.getByRole('button', { name: '再試一次' }).click();
  await expect(note.getByRole('button', { name: '再試一次' })).toBeEnabled();
  expect(await records(page)).toEqual([]);

  await page.reload();
  await expect(note).toBeVisible();
  down = false;
  await note.getByRole('button', { name: '再試一次' }).focus();
  await page.keyboard.press('Enter');
  await expect(note).toHaveCount(0);
  // 整份沒寫：選擇題全部算錯；要記的單元很多，一天最多排 3 個。
  await expect(page.getByText(/^沒做對的 \d+ 題記到這些單元/)).toBeVisible();
  await expectNoHorizontalOverflow(page, mobile);
  const days = new Map<string, number>();
  for (const r of await records(page)) if (r.kind === 'unit') days.set(r.data!.due!, (days.get(r.data!.due!) ?? 0) + 1);
  expect([...days.values()].every((n) => n <= 3)).toBe(true);
  expect(days.size).toBeGreaterThan(5);
});

test('練習模式看答案、依主題挑題：看的那一題才記', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/math/gsat-matha-115');
  await page.getByRole('radio', { name: /練習模式/ }).check({ force: true });
  await page.getByRole('button', { name: '開始作答' }).click();
  await page.locator('#mq-1').getByRole('button', { name: '看答案' }).click();
  await expect.poll(() => wrongKeys(page)).toEqual(['gsat-matha-115#1']);

  // 依主題挑題：一頁有好幾份卷子，題號要對回那一份。
  for (const [path, paper] of [['/math/units?unit=probability', 'gsat-math'], ['/social/units?unit=his.A', 'gsat-social-'], ['/science/units/physics/phy_kinematics', 'ast-phy-'], ['/chinese/units/words_idioms', 'gsat-chinese-']] as const) {
    const before = await wrongKeys(page);
    await page.goto(path);
    await page.getByRole('button', { name: '看答案' }).nth(1).click();
    await expect.poll(async () => (await wrongKeys(page)).filter((k) => !before.includes(k) && k.startsWith(paper)).length, path).toBe(1);
  }
});

test('英文題型練習：沒做對的題變成單元的錯題，連得到單元', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile';
  await fakeBackend(page);
  // 題組是抽的，單元題庫只收了其中一部分：指定一組有收的。
  const { groups } = data('units/by-bank.json') as { groups: Record<string, Record<string, string[]>> };
  const group = (data('bank/index.json') as { groups: { uid: string; version: number; section_type: string; tier: string }[] }).groups.find((g) => g.section_type === 'cloze' && g.tier === 'basic' && groups[`${g.uid}@${g.version}`])!;
  const key = `${group.uid}@${group.version}`;
  await page.addInitScript((k) => {
    if (localStorage.getItem('gsat-bank-practice:v1') === null) localStorage.setItem('gsat-bank-practice:v1', JSON.stringify({ v: 1, done: {}, current: { 'cloze/basic': k }, hints: {}, graded: {} }));
  }, key);
  await page.goto('/practice/cloze/basic');
  await expect(page.getByRole('link', { name: '這個題型的重點與單元複習' })).toHaveAttribute('href', '/review/en/cloze');
  await submit(page);
  await expect(page.getByText(/^沒做對的 \d+ 題記到這些單元，在單元頁看得到；寫了日期的，那天會排進今天的複習：$/)).toBeVisible();
  await expectNoHorizontalOverflow(page, mobile);
  const items = (await records(page)).filter((r) => r.kind === 'item');
  expect(items.map((r) => r.key).sort()).toEqual(Object.keys(groups[key]!).map((n) => `bank:${key}#${n}`).sort());
  // 重新整理不會再記一次。
  const before = await page.evaluate(() => localStorage.getItem('gsat-tutor:v1'));
  await page.reload();
  await expect(page.getByRole('heading', { name: '交卷結果' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gsat-tutor:v1'))).toBe(before);
});

test('主題頁首的單元連結和對照表一致；成績頁第二個連結到得了那個主題', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const mobile = testInfo.project.name === 'mobile';
  await fakeBackend(page);
  const { topics } = data('units/by-topic.json') as { topics: Record<string, Record<string, string[]>> };
  if (mobile) await page.setViewportSize({ width: 320, height: 667 });
  const pages = [
    ['ma', 'exp_log', '/math/units?unit=exp_log&subject=a'], ['mb', 'exp_log', '/math/units?unit=exp_log&subject=b'], ['mj', 'derivative_apps', '/math/units?unit=derivative_apps&subject=ast-a'],
    ['zh', 'words_idioms', '/chinese/units/words_idioms'], ['so', 'his.Da', '/social/units?unit=his.Da'], ['ns', 'chem_redox', '/science/units/science/chem_redox'], ['ph', 'phy_kinematics', '/science/units/physics/phy_kinematics'],
  ] as const;
  for (const [subject, topic, path] of pages) {
    const want = topics[subject]?.[topic] ?? [];
    expect(want.length, `${subject} ${topic}`).toBeGreaterThan(0);
    await page.goto(path);
    const line = page.getByText('重點與練習：');
    await expect(line.getByRole('link'), path).toHaveCount(want.length);
    expect((await line.getByRole('link').allInnerTexts()).map((t) => t.trim()), path).toEqual(want.map((r) => names.get(r)));
    await expectNoHorizontalOverflow(page, mobile);
  }
  // 三科的成績頁：主題連結打開的那一頁，單元連結連得回來。
  for (const s of SUBJECTS.filter((x) => ['math', 'social', 'science'].includes(x.dir))) {
    const saved = { ...(JSON.parse(seeded(s, firstSingles(s).map((i) => i.label))) as object), submittedAt: DAY1.toISOString(), submitReason: 'manual' };
    await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [`${s.key}:v1:${s.paper}`, JSON.stringify(saved)]);
    await page.goto(`/${s.dir}/${s.paper}${s.dir === 'math' ? '/results' : ''}`);
    // 記單元之前就交了的卷：從作答算，不說「記到」。
    const block = page.getByRole('region', { name: '可以加強的單元' });
    await expect(block.getByText(/^沒做對的 \d+ 題屬於這些單元：$/), s.paper).toBeVisible();
    await expectNoHorizontalOverflow(page, mobile);
    const row = block.getByRole('listitem').first();
    const unit = (await row.getByRole('link').first().innerText()).split('（')[0]!.trim();
    await row.getByRole('link', { name: '這個主題的歷屆題' }).click();
    await expect(page.getByText('重點與練習：').getByRole('link', { name: unit, exact: true }), s.paper).toBeVisible();
  }
});
