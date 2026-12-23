/**
 * 題型頁的難度切換：桌機是直接看得到的三個方塊，手機收在頁首的按鈕後面（面板）。
 * 手機先打開面板再回傳導覽；點了難度面板會自己關，下次要用再呼叫一次。
 */
import { expect, type Locator, type Page } from '@playwright/test';

export async function openTierNav(page: Page, title: string): Promise<Locator> {
  const nav = page.getByRole('navigation', { name: `${title}的難度` });
  const button = page.getByRole('button', { name: /^難度：/ });
  await expect(nav.or(button).first()).toBeVisible();
  if (!(await nav.isVisible())) await button.click();
  await expect(nav).toBeVisible();
  return nav;
}

/** 手機的面板關掉（桌機沒有面板，不動作）。 */
export async function closeTierNav(page: Page): Promise<void> {
  const sheet = page.getByRole('dialog', { name: '選難度' });
  if (await sheet.isVisible()) await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
}
