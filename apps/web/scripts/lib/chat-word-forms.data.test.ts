// @vitest-environment node
/**
 * 聊天查單字的詞形（features/chat/local/word.ts）：單字資料列出的不規則變化，每一個都要查得到。
 * 用 build:data 的輸出；沒有先跑時略過（同 vocab-handout.data.test.ts）。
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import type { VocabIndexEntry, VocabLevelFile } from '../../src/data/vocab';
import { lookupWord } from '../../src/features/chat/local/word';
import { regularInflections } from '../../src/features/vocab/lib/forms';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data', 'vocab');
const read = <T>(name: string) => JSON.parse(readFileSync(path.join(DATA, `${name}.json`), 'utf8')) as T;

it.skipIf(!existsSync(path.join(DATA, 'L6.json')))('單字資料裡的不規則變化都查得到', { timeout: 60_000 }, () => {
  const index = read<{ entries: VocabIndexEntry[] }>('index').entries;
  const irregular = [1, 2, 3, 4, 5, 6].flatMap((l) =>
    read<VocabLevelFile>(`L${l}`).entries.flatMap((e) => {
      const regular = new Set(Object.values(regularInflections(e.word, e.pos)).flat());
      return Object.values(e.forms).flat().filter((form) => /^[a-z]+$/.test(form) && !regular.has(form));
    }),
  );
  expect(irregular.length).toBeGreaterThan(200);
  expect([...new Set(irregular)].filter((form) => lookupWord(form, index).length === 0)).toEqual([]);
});
