import { expect, type Locator } from '@playwright/test';

/** 選一個作答選項（components/ui/OptionRow.tsx）：和學生一樣點看得到的那一列（label），再確認真的選到了。 */
export async function chooseOption(input: Locator): Promise<void> {
  await input.locator('xpath=ancestor::label').click();
  await expect(input).toBeChecked();
}
