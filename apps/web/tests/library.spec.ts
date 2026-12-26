/**
 * 國文專區（/zh）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/zhlib/）：
 * 分批載入、逐句閱讀與隱藏的翻譯、字詞卡的間隔複習、搜尋、單元與歷屆試題的連結、標示只寫查證紀錄、320／390／深色不溢出。
 */
import { expect, test, type Page } from '@playwright/test';
import { fakeBackend } from './support/backend';

const lib = (page: Page): string[] => {
  const files: string[] = [];
  page.on('request', (r) => {
    const m = /\/data\/(zhlib\/[^?]+)/.exec(decodeURIComponent(r.url()));
    if (m) files.push(m[1]!);
  });
  return files;
};
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gsat-zh-library:v1') ?? '{}') as Record<string, Record<string, { due: string }>>);
const fits = async (page: Page, where: string) => {
  const [w, c] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w, `${where} 水平溢出`).toBeLessThanOrEqual(c!);
};

/** 看得到的按鈕、連結、選項：手機至少 44px 高、桌機 36px（highlighter-redesign.md §5；同 chinese.spec.ts）；篩選小方塊在桌機是共用元件的 32px，不算。 */
const small = (page: Page) => {
  const min = (page.viewportSize()?.width ?? 0) < 1024 ? 43.5 : 35.5;
  return page.locator('main').evaluate(
    (main, min) =>
      [...main.querySelectorAll<HTMLElement>('button, a[href], summary, label:has(input)')]
        .filter((el) => el.checkVisibility() && !(min < 40 && el.tagName === 'LABEL') && el.getBoundingClientRect().height < min)
        .map((el) => `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 20)} ${el.getBoundingClientRect().height}`),
    min,
  );
};

test.beforeEach(async ({ page }) => {
  await fakeBackend(page);
});

test('入口只載一個檔；進哪一類才載哪一類；打字才載搜尋', async ({ page }) => {
  const files = lib(page);
  await page.goto('/zh');
  await expect(page.getByRole('heading', { level: 1, name: '國文專區' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(files).toEqual(['zhlib/index.json']);
  await page.getByRole('searchbox').fill('清風');
  await expect(page.getByRole('link', { name: /赤壁賦/ })).toBeVisible();
  expect(files).toContain('zhlib/search.json');
  await page.getByRole('link', { name: /赤壁賦/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '赤壁賦' })).toBeVisible();
  expect(files.filter((f) => f.startsWith('zhlib/text/'))).toEqual(['zhlib/text/core-chibi.json']);
  expect(files.some((f) => /^zhlib\/(quiz|pack|list)\//.test(f))).toBe(false);
});

test('逐句閱讀：翻譯先收著；鍵盤可以用；讀完一段會記住', async ({ page }) => {
  await page.goto('/zh/core/core-chibi');
  const first = page.locator('[data-line="0"]');
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const box = page.getByRole('region', { name: '第 3 句的註解' });
  await expect(box).toBeVisible();
  await expect(box.getByText('我舉起酒杯勸客人喝酒')).toHaveCount(0);
  await box.getByRole('button', { name: '看翻譯' }).click();
  await expect(box.getByText('我舉起酒杯勸客人喝酒')).toBeVisible();
  await page.locator('[data-line="2"]').focus();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await page.getByRole('button', { name: '讀完第 1／5 段' }).click();
  expect((await stored(page))['read']).toHaveProperty('core-chibi');
});

test('標示只寫查證紀錄，並寫明沒有老師審查', async ({ page }) => {
  await page.goto('/zh/core/core-chibi');
  await expect(page.getByText(/還沒有老師審查，請和課本對照/)).toBeVisible();
  await page.getByText('查證紀錄與出處').click();
  await expect(page.getByText('還沒有老師審查', { exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/老師審過|專家審定|保證正確/);
});

test('字詞卡：看答案、記得或忘了，明天才到期，重新整理還在', async ({ page }) => {
  await page.goto('/zh/cards?kind=idioms');
  await page.getByRole('button', { name: /看答案/ }).click();
  await page.getByRole('button', { name: '記得' }).click();
  await expect(page.getByText(/第 2／\d+ 張/)).toBeVisible();
  await page.getByRole('button', { name: /看答案/ }).click();
  await page.getByRole('button', { name: '忘了' }).click();
  const cards = Object.values((await stored(page))['cards']!);
  expect(cards).toHaveLength(2);
  await page.reload();
  expect(Object.keys((await stored(page))['cards']!)).toHaveLength(2);
});

test('到期的字詞卡在「今天的複習」是一行：連過去只看到期的，看完那一行就不見', async ({ page }) => {
  await page.goto('/zh');
  const ids = await page.evaluate(async () => ((await (await fetch('/data/zhlib/list/idioms.json')).json()) as { rows: { id: string }[] }).rows.slice(0, 2).map((r) => r.id));
  await page.evaluate((list) => localStorage.setItem('gsat-zh-library:v1', JSON.stringify({ cards: Object.fromEntries(list.map((id) => [id, { kind: 'idioms', stage: 0, due: '2020-01-01' }])) })), ids);
  await page.goto('/');
  await expect(page.locator('main').getByRole('link', { name: /今天的複習|開始複習/ }).first()).toHaveAttribute('href', '/review/today');
  await page.goto('/zh');
  await page.getByRole('region', { name: '接著讀' }).getByRole('link', { name: '今天的複習' }).click();
  await page.getByRole('link', { name: '複習國文字詞卡 2 張' }).click();
  await expect(page.getByText(/第 1／2 張・成語・複習/)).toBeVisible();
  for (let i = 0; i < 2; i += 1) {
    await page.getByRole('button', { name: /看答案/ }).click();
    await page.getByRole('button', { name: '記得' }).click();
  }
  await expect(page.getByRole('heading', { name: /這一輪看完了：2 張/ })).toBeVisible();
  await page.getByRole('link', { name: '回今天的複習' }).click();
  await expect(page.getByText(/今天沒有要複習的/)).toBeVisible();
  await expect(page.getByRole('link', { name: /國文字詞卡/ })).toHaveCount(0);
});

test('從首頁與題型練習都找得到國文專區；側邊欄最上層還是 7 項', async ({ page }, info) => {
  for (const url of ['/', '/practice']) {
    await page.goto(url);
    await page.locator('main').getByRole('link', { name: /^國文專區/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: '國文專區' })).toBeVisible();
  }
  if (info.project.name === 'mobile') return;
  const nav = page.getByRole('navigation', { name: '主要導覽' });
  await expect(nav.getByRole('link', { name: '國文專區' })).toBeVisible();
  await expect(nav.getByRole('list', { name: '全站' }).locator(':scope > li')).toHaveCount(7);
});

test('國文專區、基礎能力、單元複習、歷屆試題互相連得到', async ({ page }) => {
  for (const url of ['/zh', '/zh/unit/classical_core']) {
    await page.goto(url);
    for (const to of ['/foundation/zh', '/review', '/chinese']) await expect(page.locator(`main a[href^="${to}"]`).first(), `${url} → ${to}`).toBeVisible();
  }
  await page.goto('/foundation/zh');
  await page.locator('main a[href="/zh"]').click();
  await expect(page.getByRole('heading', { level: 1, name: '國文專區' })).toBeVisible();
});

test('單元複習、歷屆試題的單元頁都連得到國文專區', async ({ page }) => {
  await page.goto('/review/zh/classical_core');
  await page.locator('main a[href="/zh/unit/classical_core"], main a[href^="/zh/core"]').first().waitFor({ state: 'attached' });
  await page.goto('/chinese/units/poetry_classical');
  await page.locator('main a[href="/zh/unit/poetry_classical"]').first().click();
  await expect(page.getByRole('link', { name: /古典詩詞曲/ }).first()).toBeVisible();
});

test('不存在的網址有說明與回去的連結', async ({ page }) => {
  for (const url of ['/zh/core/core-nope', '/zh/nope', '/zh/unit/nope']) {
    await page.goto(url);
    await expect(page.locator('main a[href^="/zh"]').first()).toBeVisible();
  }
});

/** 整個在看得到的範圍：頂端列與底部導覽之間。 */
const inView = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    // 句子可能從一行的中間開始：看第一行那一段。
    const r = el.getClientRects()[0]!;
    const hit = document.elementFromPoint(r.left + Math.min(12, r.width / 2), r.top + Math.min(12, r.height / 2));
    return r.top >= 0 && r.top < window.innerHeight - 60 && hit !== null && (el.contains(hit) || hit.contains(el));
  });

test('手機：一直按下一句、改點別句，打開的句子都看得到', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '註解夾在句子中間只有手機版');
  await page.setViewportSize({ width: 320, height: 568 });
  for (const id of ['core-zhuzhiwu', 'core-chibi']) {
    await page.goto(`/zh/core/${id}`);
    await page.locator('[data-line="0"]').click();
    for (let i = 1; i <= 8; i += 1) {
      await page.getByRole('button', { name: '下一句' }).click();
      await expect(page.locator(`[data-line="${i}"]`)).toHaveAttribute('aria-expanded', 'true');
      expect(await inView(page, `[data-line="${i}"]`), `${id} 第 ${i + 1} 句`).toBe(true);
    }
    // 上面的註解還開著時點下面的句子；收起註解。
    await page.locator('[data-line="10"]').click();
    expect(await inView(page, '[data-line="10"]')).toBe(true);
    await page.getByRole('button', { name: /收起\s*註解/ }).click();
    expect(await inView(page, '[data-line="10"]')).toBe(true);
  }
});

/** 做一題：選第一個選項、對答案。 */
const answerOne = async (page: Page, i = 0) => {
  const q = page.locator('article article').nth(i);
  await q.locator('label').first().click();
  await q.getByRole('button', { name: /對答案/ }).click();
};
const focused = (page: Page) => page.evaluate(() => (document.activeElement?.textContent ?? '').trim().slice(0, 30));

test('接著讀：接著上次的段落；只問讀過的段落，每次換題目；讀完一份有下一步', async ({ page }) => {
  await page.goto('/zh');
  const box = page.getByRole('region', { name: '接著讀' });
  await expect(box).toContainText('〈燭之武退秦師〉第 1–2 段');
  await box.getByRole('link', { name: /^開始讀/ }).click();
  await page.getByRole('button', { name: '讀完第 1／5 段' }).click();
  await expect(page.getByText('第 1／5 段讀完了')).toBeFocused();
  await page.goto('/zh');
  await expect(box).toContainText('〈燭之武退秦師〉第 2 段');
  // 讀到一半也可以改讀現代文，換回來從原來的地方接。
  await box.getByRole('button', { name: '改讀現代文' }).click();
  await expect(box).not.toContainText('第 2 段');
  await box.getByRole('button', { name: '改讀文言文' }).click();
  await expect(box.getByRole('link', { name: /^接著讀/ })).toHaveAttribute('href', '/zh/core/core-zhuzhiwu?p=2');
  await box.getByRole('link', { name: /^接著讀/ }).click();
  await page.getByRole('button', { name: '讀完第 2／5 段' }).click();
  const done = page.getByText('第 2／5 段讀完了，這一次的份也讀完了。');
  await expect(done).toBeFocused();
  await expect(page.getByRole('link', { name: '接著讀第 3 段' })).toBeVisible();
  await page.getByRole('link', { name: '回國文專區' }).click();
  await expect(box.getByRole('link', { name: /^接著讀/ })).toHaveAttribute('href', '/zh/core/core-zhuzhiwu?p=3');
  // 全站只有「今天的複習」是每天的清單：這裡不寫今天還差什麼，也不打勾。
  await expect(page.locator('main')).not.toContainText(/今天 15 分鐘|今天的份|做完了/);
  // 前兩段只有 1 題：就做 1 題，不拿還沒讀的段落來補。
  const quiz = box.getByRole('link', { name: /^做 1 題\s*〈燭之武退秦師〉/ });
  await expect(quiz).toHaveAttribute('href', '/zh/core/core-zhuzhiwu?tab=quiz&n=3');
  await quiz.click();
  await page.getByRole('button', { name: '做 1 題' }).click();
  await expect(page.locator('article article')).toHaveCount(1);
  await expect(page.locator('article article')).not.toContainText('還沒讀');
  const one = await page.locator('article article h3 + div').innerText();
  await answerOne(page);
  await expect(page.getByRole('region', { name: '結果' }).getByRole('link', { name: '回原文' })).toBeVisible();
  await page.getByRole('region', { name: '結果' }).getByRole('link', { name: '回國文專區' }).click();
  // 讀過的都答對了：再做就會考到後面的段落，首頁與每一題都寫出來。
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('gsat-zh-library:v1')!) as { seen: Record<string, number>; miss: string[] };
    for (const r of Object.keys(s.seen)) s.seen[r] = 1;
    localStorage.setItem('gsat-zh-library:v1', JSON.stringify({ ...s, miss: [] }));
  });
  await page.reload();
  await box.getByRole('link', { name: /^再做 3 題\s*〈燭之武退秦師〉，會考到還沒讀的段落/ }).click();
  await page.getByRole('button', { name: '做 3 題' }).click();
  await expect(page.locator('article article h3', { hasText: '還沒讀到' })).toHaveCount(3);
  expect(await page.locator('article article h3 + div').allInnerTexts()).not.toContain(one);
});

test('從後面的段落標：前面的一起算讀過；讀到最後一定按得到「全文讀完了」', async ({ page }) => {
  await page.goto('/zh/core/core-qiuranke');
  await page.getByRole('button', { name: '讀到第 5／13 段' }).click();
  await expect(page.getByRole('button', { name: /第 [1-5]／13 段/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '讀完第 6／13 段' })).toBeVisible();
  await page.getByRole('button', { name: '全文讀完了' }).click();
  await expect(page.getByText('全文讀完了。')).toBeFocused();
  expect((await stored(page))['read']!['core-qiuranke']).toMatchObject({ para: 13, done: true });
});

test('同一篇第二次打開也停在指定的段落與句子', async ({ page }) => {
  await page.goto('/zh');
  await page.evaluate(() => localStorage.setItem('gsat-zh-library:v1', JSON.stringify({ read: { 'core-zhuzhiwu': { para: 4, done: false, at: 1 } } })));
  await page.reload();
  const go = page.getByRole('region', { name: '接著讀' }).getByRole('link', { name: /^接著讀/ });
  for (let i = 1; i <= 3; i += 1) {
    await go.click();
    await expect(page.getByRole('heading', { level: 1, name: '燭之武退秦師' })).toBeVisible();
    await expect.poll(() => page.locator('#para-5').evaluate((el) => Math.round(el.getBoundingClientRect().top)), { message: `第 ${i} 次` }).toBeLessThan(200);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    await page.goBack();
    await expect(go).toBeVisible();
  }
  await page.getByRole('searchbox').fill('東方之既白');
  const hit = page.getByRole('link', { name: /赤壁賦/ });
  for (let i = 1; i <= 2; i += 1) {
    await hit.click();
    const line = page.locator('[data-line][aria-expanded="true"]');
    await expect(line).toBeFocused();
    await expect(line, `第 ${i} 次`).toBeInViewport();
    await page.goBack();
    await expect(hit).toBeVisible();
  }
});

test('做幾題、只做一種難度，都不會蓋掉做到一半的整份練習', async ({ page }) => {
  await page.goto('/zh/core/core-chibi?tab=quiz');
  await page.getByRole('button', { name: /開始練習/ }).click();
  await answerOne(page);
  await page.goto('/zh/core/core-chibi?tab=quiz&n=3');
  await page.getByRole('button', { name: '做 3 題' }).click();
  await answerOne(page);
  // 頂標題進來，選好頂標，開始之後整份的那一半還在。
  await page.goto('/zh/top');
  await page.locator('main a[href*="core-chibi"]').click();
  await expect(page.getByRole('radio', { name: /頂標/ })).toBeChecked();
  await page.getByRole('button', { name: /^開始練習/ }).click();
  await answerOne(page);
  await page.reload();
  await expect(page.getByText(/上次做到一半，對過 1／16 題/)).toBeVisible();
  await expect(page.getByText(/^3 題做到一半，對過 1／3 題/)).toBeVisible();
  await expect(page.getByText(/^「.*頂標.*」做到一半，對過 1／\d 題/)).toBeVisible();
  await page.getByRole('button', { name: /^接著做.*上次做到一半/ }).click();
  await expect(page.locator('article article')).toHaveCount(16);
});

test('做幾題做到一半：首頁接著做；練習頁先接著做，不做了才有新的', async ({ page }) => {
  await page.goto('/zh/core/core-chibi?tab=quiz&n=3');
  await page.getByRole('button', { name: '做 3 題' }).click();
  await answerOne(page);
  await page.goto('/zh');
  await page.getByRole('region', { name: '接著讀' }).getByRole('link', { name: /接著做，還有 2 題\s*〈赤壁賦〉/ }).click();
  await expect(page.getByRole('button', { name: '做 3 題' })).toHaveCount(0);
  await page.getByRole('button', { name: '不做了，重新選題' }).click();
  await expect(page.getByRole('button', { name: /^做 \d 題$/ })).toBeVisible();
});

test('國寫草稿：清單排最前面，專區首頁有「接著寫」', async ({ page }) => {
  await page.goto('/zh/writing/writing-1-apology');
  await page.getByLabel(/問題（二）|全文/).fill('那天我把話說重了。');
  await page.goto('/zh/writing');
  const first = page.locator('main li a[href^="/zh/writing/"]').first();
  await expect(first).toHaveAttribute('href', '/zh/writing/writing-1-apology');
  await expect(first).toContainText('草稿 9 字');
  await page.goto('/zh');
  await page.getByRole('link', { name: /^接著寫：/ }).click();
  await expect(page.getByLabel(/問題（二）|全文/)).toHaveValue('那天我把話說重了。');
});

test('答錯的題在專區首頁最上面那一塊，也在「今天的複習」；那裡不說「做完練習就會排進來」', async ({ page }) => {
  await page.goto('/zh');
  await page.evaluate(() => localStorage.setItem('gsat-zh-library:v1', JSON.stringify({ miss: ['lib:core-chibi.q01#1', 'lib:core-chibi.q02#1'] })));
  await page.reload();
  await expect(page.getByRole('region', { name: '接著讀' }).getByRole('link', { name: /答錯過的題.*2 題/ })).toBeVisible();
  await page.goto('/review/today');
  await expect(page.getByText(/做完單元練習/)).toBeVisible();
  await page.getByRole('link', { name: /國文專區答錯過的題.*2 題/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '答錯過的題' })).toBeVisible();
  await page.getByRole('navigation', { name: '返回' }).getByRole('link', { name: '今天的複習' }).click();
  await expect(page).toHaveURL(/\/review\/today$/);
});

test('字詞卡：看完整說明再回來，從同一張接著；確認題做到一半，重新整理可以接著做', async ({ page }) => {
  await page.goto('/zh/cards?k=idioms');
  const flip = async (ok: boolean) => {
    await page.getByRole('button', { name: /看答案/ }).click();
    await page.getByRole('button', { name: ok ? '記得' : '忘了' }).click();
  };
  for (let i = 0; i < 2; i += 1) await flip(false);
  await expect(page.getByText(/第 3／12 張/)).toBeVisible();
  await page.getByRole('button', { name: /看答案/ }).click();
  await page.getByRole('link', { name: /看完整說明/ }).click();
  await page.getByRole('navigation', { name: '返回' }).getByRole('link', { name: '字詞卡' }).click();
  await expect(page.getByText(/第 3／12 張/)).toBeVisible();
  await page.getByRole('button', { name: '記得' }).click();
  for (let i = 3; i < 12; i += 1) await flip(true);
  await page.getByRole('button', { name: /題確認真的會了/ }).click();
  await answerOne(page);
  await page.reload();
  await expect(page.getByText(/確認題做到一半，對過 1／\d+ 題/)).toBeVisible();
  await page.getByRole('button', { name: /接著做/ }).click();
  await expect(page.getByText(/對過答案 1／\d+ 題/)).toBeVisible();
});

test('搜尋：作者的字號、句式名稱、類別的說法；找不到時列出清單', async ({ page }) => {
  await page.goto('/zh?q=東坡');
  await expect(page.getByRole('link', { name: /赤壁賦/ })).toBeVisible();
  for (const [q, name] of [['文言文', '推薦選文'], ['國寫', '國寫練習'], ['作文', '國寫練習'], ['修辭', '語法、修辭與文意銜接'], ['通假字', '虛詞與一字多義']] as const) {
    await page.getByRole('searchbox').fill(q);
    await expect(page.getByRole('list', { name: '相關的頁面' }).getByRole('link', { name: new RegExp(name) }), q).toBeVisible();
  }
  await page.getByRole('searchbox').fill('倒裝句');
  await page.locator('main a[href*="?s="]').first().click();
  await expect(page.locator('[data-line][aria-expanded="true"]')).toBeInViewport();
  await page.goto('/zh?q=xyzxyz');
  await expect(page.getByRole('list', { name: '所有清單' }).getByRole('link')).toHaveCount(9);
});

test('返回連結回到來的地方：頂標題、單元篩選過的清單', async ({ page }) => {
  const back = page.getByRole('navigation', { name: '返回' }).getByRole('link');
  await page.goto('/zh/top');
  await page.locator('main a[href*="tier=top"]').first().click();
  await page.getByRole('link', { name: '原文', exact: true }).click();
  await back.filter({ hasText: '頂標題' }).click();
  await expect(page).toHaveURL(/\/zh\/top$/);
  await page.goto('/zh/unit/poetry_classical');
  await page.getByRole('link', { name: /^古典詩詞曲/ }).click();
  await page.locator('main li a[href^="/zh/poems/"]').first().click();
  await back.filter({ hasText: '古典詩詞曲' }).click();
  await expect(page).toHaveURL(/\/zh\/poems\?unit=poetry_classical$/);
  await back.filter({ hasText: '古典詩詞曲' }).click();
  await expect(page).toHaveURL(/\/zh\/unit\/poetry_classical$/);
});

test('按了會消失的按鈕，焦點接到練習；標題層級不跳', async ({ page }) => {
  await page.goto('/zh/writing/writing-1-apology');
  await page.getByRole('button', { name: /題審題練習/ }).press('Enter');
  await expect(page.getByRole('button', { name: /^開始練習/ })).toBeVisible();
  await expect.poll(() => focused(page)).toBe('練習');
  await page.goto('/zh/poems/poem-1-chilege');
  await page.getByRole('button', { name: '讀完了' }).press('Enter');
  await page.getByRole('link', { name: '做練習' }).press('Enter');
  await expect(page.getByRole('button', { name: /^做 \d 題$/ })).toBeVisible();
  await expect.poll(() => focused(page)).toBe('練習');
  await page.getByRole('button', { name: /^做 \d 題$/ }).click();
  await expect(page.locator('article article').first()).toBeVisible();
  const levels = await page.locator('main').evaluate((m) => [...m.querySelectorAll('h1,h2,h3')].map((h) => Number(h.tagName[1])));
  for (let i = 1; i < levels.length; i += 1) expect(levels[i]! - levels[i - 1]!, levels.join(' ')).toBeLessThanOrEqual(1);
});

test('桌機：最下面的線和頁尾一樣寬；標題的高度和「今天的複習」相同', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '桌機版面');
  await page.setViewportSize({ width: 1536, height: 900 });
  const top = async (url: string) => {
    await page.goto(url);
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toBeVisible();
    return (await h1.boundingBox())!.y;
  };
  const y = await top('/review/today');
  for (const url of ['/zh/core', '/zh/core/core-chibi', '/zh/core/nope', '/zh/cards', '/zh/unit/nope']) expect(Math.abs((await top(url)) - y), url).toBeLessThanOrEqual(1);
  for (const url of ['/zh', '/zh/core', '/zh/cards', '/zh/mistakes', '/zh/top', '/zh/unit/culture_practical', '/zh/core/core-chibi']) {
    await page.goto(url);
    await expect(page.getByText(/還沒有老師審查，請和課本對照/)).toBeVisible();
    const [line, site] = await page.evaluate(() => {
      const note = [...document.querySelectorAll('main footer')].find((f) => f.textContent!.includes('還沒有老師審查'))!.getBoundingClientRect();
      const nav = document.querySelector('main footer nav[aria-label="網站資訊"]')!.getBoundingClientRect();
      return [[note.left, note.right], [nav.left, nav.right]];
    });
    expect(Math.abs(line![0]! - site![0]!) + Math.abs(line![1]! - site![1]!), url).toBeLessThanOrEqual(2);
  }
});

test('學完今天的成語，字音字形還有自己的新卡；每張卡的按鈕都在畫面裡', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/zh/cards?k=idioms');
  for (let i = 0; i < 10; i += 1) {
    await expect(page.getByRole('button', { name: /看答案/ })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: /看答案/ }).click();
    await expect(page.getByRole('button', { name: '記得' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('group', { name: '答案' })).toBeInViewport();
    await page.getByRole('button', { name: '記得' }).click();
  }
  await expect(page.getByRole('heading', { name: /這一輪看完了/ })).toBeInViewport();
  await page.goto('/zh/forms');
  await page.getByRole('link', { name: '用卡片練' }).click();
  await expect(page.getByText(/第 1／10 張・字音字形/)).toBeVisible();
});

test('成語全部學過之後照實說，不再叫學生學新的', async ({ page }) => {
  await page.goto('/zh');
  const rows = await page.evaluate(async () => ((await (await fetch('/data/zhlib/list/idioms.json')).json()) as { rows: { id: string }[] }).rows.map((r) => r.id));
  await page.evaluate((ids) => localStorage.setItem('gsat-zh-library:v1', JSON.stringify({ cards: Object.fromEntries(ids.map((id) => [id, { kind: 'idioms', stage: 4, due: null }])) })), rows);
  await page.goto('/zh/cards?k=idioms');
  await expect(page.getByText('成語全部學過了')).toBeVisible();
  await expect(page.getByRole('button', { name: /再學/ })).toHaveCount(0);
  await page.goto('/zh/cards');
  await expect(page.getByText(/第 1／10 張/)).toBeVisible();
});

test('國寫草稿開兩個分頁：後面那一頁跟著更新，不會用舊的蓋掉', async ({ page, context }) => {
  await page.goto('/zh/writing/writing-1-apology');
  const other = await context.newPage();
  await fakeBackend(other);
  await other.goto('/zh/writing/writing-1-apology');
  await other.getByLabel(/問題（二）|全文/).fill('第二頁寫的很長一段');
  const box = page.getByLabel(/問題（二）|全文/);
  await expect(box).toHaveValue('第二頁寫的很長一段');
  await box.press('End');
  await box.press('Control+End');
  await box.pressSequentially('。接著寫');
  await expect(other.getByLabel(/問題（二）|全文/)).toHaveValue('第二頁寫的很長一段。接著寫');
});

test('不能存資料時，讀完一段照實說', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
  });
  await page.goto('/zh/core/core-chibi');
  await page.getByRole('button', { name: '讀完第 1／5 段' }).click();
  await expect(page.getByText(/這個瀏覽器不能存資料/)).toBeVisible();
});

test('清單按過「再列」，點進去再回來還是一樣長、停在原來的地方', async ({ page }) => {
  await page.goto('/zh/idioms');
  await page.getByRole('button', { name: /再列 60/ }).click();
  const row = page.locator('main li a[href^="/zh/idioms/"]').nth(100);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByRole('link', { name: '成語', exact: true }).first()).toBeVisible();
  await page.goBack();
  await expect(row).toBeInViewport();
});

test('桌機：內容在側邊欄右邊置中，標題、清單、頁尾同寬', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '桌機版面');
  for (const width of [1366, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const url of ['/zh', '/zh/cards', '/zh/core', '/zh/core/core-chibi']) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const [left, right, foot] = await page.evaluate(() => {
        const main = document.querySelector('main')!.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(document.querySelector('main')!).paddingLeft);
        const h1 = document.querySelector('main h1')!.getBoundingClientRect();
        const nav = document.querySelector('main footer nav[aria-label="網站資訊"]')!.getBoundingClientRect();
        return [h1.left - main.left - pad, main.right - nav.right, nav.left - h1.left];
      });
      expect(Math.abs(left! - right!), `${width} ${url} 左 ${left} 右 ${right}`).toBeLessThanOrEqual(2);
      expect(Math.abs(foot!), `${width} ${url} 頁尾`).toBeLessThanOrEqual(2);
    }
  }
});

const startAll = async (page: Page, url: string) => {
  await page.goto(`${url}?tab=quiz`);
  await page.getByRole('button', { name: /^開始練習/ }).click();
  await expect(page.locator('article article').first()).toBeVisible();
};

test('附圖表的文章：原文與圖在整份練習裡只出現一次；桌機在題目旁邊，手機每一題都能打開來看', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  for (const width of mobile ? [320, 390] : [1366]) {
    await page.setViewportSize({ width, height: mobile ? 800 : 768 });
    await startAll(page, '/zh/modern/modern-4-dongzhi');
    const questions = page.locator('article article');
    await expect(questions).toHaveCount(6);
    const opening = page.getByText('「冬至的白天最短。」這句話沒有錯。');
    await expect(opening).toHaveCount(1);
    await expect(page.locator('main figure')).toHaveCount(1);
    // 自己另有題文的那一題，題文在它的題目裡。
    await expect(questions.filter({ hasText: '六月到七月間，太陽兩次升到最高點的間隔' })).toHaveCount(1);
    await fits(page, `dongzhi ${width}`);
    const look = page.getByRole('button', { name: '看原文' });
    if (!mobile) {
      await expect(look).toBeHidden();
      await questions.nth(4).scrollIntoViewIfNeeded();
      const pane = page.getByRole('region', { name: '選文' });
      await expect(pane).toBeInViewport();
      const [a, b] = [await pane.boundingBox(), await questions.nth(4).boundingBox()];
      expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x);
      continue;
    }
    // 原本每一題前面都有一次，約 14,600 px。
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(width === 390 ? 7500 : 9500);
    for (let i = 0; i < 6; i += 1) {
      await questions.nth(i).evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await expect(look, `第 ${i + 1} 題`).toBeInViewport({ ratio: 1 });
    }
    const y = await page.evaluate(() => window.scrollY);
    await look.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('「冬至的白天最短。」這句話沒有錯。')).toBeVisible();
    await expect(sheet.locator('figure')).toHaveCount(1);
    await fits(page, `面板 ${width}`);
    const scroller = sheet.locator('figure').locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]');
    await scroller.evaluate((el) => (el.scrollTop = 400));
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(look).toBeFocused();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThanOrEqual(1);
    await look.press('Enter');
    expect(await scroller.evaluate((el) => el.scrollTop), '再打開時停在上次看到的地方').toBe(400);
  }
});

test('新詩：練習與文章頁都看得出分節', async ({ page }) => {
  /** 換節的行距比同一節裡的行距多多少（px）。 */
  const extra = (texts: [string, string, string]) =>
    page.locator('main').evaluate((main, [a, b, c]: [string, string, string]) => {
      const lines = [...main.querySelectorAll('p')].filter((p) => p.checkVisibility());
      const text = (t: string) => {
        const range = document.createRange();
        range.selectNodeContents(lines.find((p) => p.textContent === t)!);
        return range.getBoundingClientRect().top;
      };
      return text(c) - text(b) - (text(b) - text(a));
    }, texts);
  // 第三節最後兩行與第四節第一行。
  const third: [string, string, string] = ['名字那一行', '被後來的一張撕走了', '我把圖釘按回去'];
  await page.goto('/zh/modern/modern-4-gongbulan');
  await expect(page.getByText('好多釘書針留在木板上')).toBeVisible();
  expect(await extra(third)).toBeGreaterThan(20);
  await startAll(page, '/zh/modern/modern-4-gongbulan');
  await expect(page.getByText(third[0], { exact: true })).toHaveCount(1);
  expect(await extra(third)).toBeGreaterThanOrEqual(15);
});

const PAGES = ['/zh', '/zh?q=明月', '/zh/core', '/zh/core/core-chibi?s=s03', '/zh/core/core-chibi?tab=structure', '/zh/core/core-chibi?tab=words', '/zh/extra', '/zh/poems/poem-1-chilege?s=l03', '/zh/modern/modern-1-blue', '/zh/modern/modern-3-library', '/zh/idioms/idiom-lushibushuang', '/zh/forms/form-1-huan', '/zh/words/word-1-yi', '/zh/lore/lore-1-shi-sao-bijiao', '/zh/cards', '/zh/writing/writing-1-apology', '/zh/links', '/zh/mistakes', '/zh/top', '/zh/unit/culture_practical'];
for (const [name, width, scheme] of [['320', 320, 'light'], ['390 深色', 390, 'dark'], ['1280 深色', 1280, 'dark']] as const) {
  test(`${name}：每一種頁面都不水平溢出、沒有錯誤`, async ({ page }, info) => {
    test.skip(info.project.name === 'mobile' && width === 1280, '桌機寬度由桌機專案測');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme: scheme });
    for (const url of PAGES) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await fits(page, url);
      expect.soft(await small(page), `${url} 太矮的點擊目標`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
