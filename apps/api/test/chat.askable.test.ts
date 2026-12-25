/** 題目卡放不放「問 AI」（tutorAskable）要和聊天真的讀不讀得到（loadCandidate、送出的 schema）一致。用網站建置好的檔案；還沒建置時跳過。 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { tutorAskable, type TutorItem } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { createSiteData } from '../src/assist/siteData';
import { createThreadTutorSchema } from '../src/chat/schemas';
import { loadCandidate } from '../src/chat/teach/load';
import { isUnitRef, loadUnitItem } from '../src/chat/teach/unit';

const DATA = decodeURIComponent(new URL('../../web/public/data/', import.meta.url).pathname);
const UNITS = `${DATA}units/en`;
const items: TutorItem[] = existsSync(UNITS) ? readdirSync(UNITS).flatMap((u) => (JSON.parse(readFileSync(`${UNITS}/${u}/bank.json`, 'utf8')) as { items: TutorItem[] }).items) : [];
const site = createSiteData({
  origin: 'https://site.test',
  fetchImpl: (async (url: unknown) => {
    const file = DATA + String(url).replace(/^https?:\/\/[^/]+\/data\//, '');
    return existsSync(file) ? new Response(readFileSync(file, 'utf8'), { headers: { 'content-type': 'application/json' } }) : new Response('', { status: 404 });
  }) as never,
  cache: new Map() as never,
});

describe.skipIf(items.length === 0)('英文單元的每一題', () => {
  it('有「問 AI」的都讀得到、送得出去；讀不到的都沒有按鈕', async () => {
    const sections = new Map<string, Set<boolean>>();
    for (const item of items) {
      const ask = tutorAskable(item);
      sections.set(item.section ?? '', (sections.get(item.section ?? '') ?? new Set()).add(ask));
      // 起步短題寫在 data/subjects/en，代號是 unit:，和其他科一樣由單元題庫讀。
      const loads = isUnitRef(item.ref) ? (await loadUnitItem(site, item.ref)) !== null : item.mode === 'single' && (await loadCandidate(site, item.ref)) !== null;
      expect(ask, `${item.ref} ${item.section} ${item.mode}`).toBe(loads);
      if (ask) expect(createThreadTutorSchema.safeParse({ text: '講解', mode: 'explain', subject: 'english', about: { ref: item.ref, choice: item.options[0]?.key ?? null } }).success).toBe(true);
    }
    expect(Object.fromEntries([...sections].map(([k, v]) => [k, [...v]]))).toMatchObject({ vocabulary: [true], cloze: [true], reading: [true], word_bank: [false], structure: [false], mixed: [false] });
  }, 60_000);
});
