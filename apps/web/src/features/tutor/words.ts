/** 題目卡的「查單字」（docs/design/tutor.md §5）：哪些題有、列出哪些字。純函式，字典是單字模組的精簡索引。 */
import type { TutorItem } from '@gsat/shared';

/** 考單字的題型：詞彙題、文意選填。 */
const WORD_SECTIONS: ReadonlySet<string> = new Set(['vocabulary', 'word_bank']);
export const hasWordLookup = (item: Pick<TutorItem, 'unit' | 'section'>): boolean => item.unit.subject === 'en' && WORD_SECTIONS.has(item.section ?? '');

/** 一段文字切成可以點的字與其他文字；空格記號與標記不留。 */
export interface WordPiece {
  text: string;
  word: boolean;
}
export function wordPieces(text: string): WordPiece[] {
  const plain = text
    .replace(/<[^>]*>/g, '')
    .replace(/\[\[\w+\]\]/g, '＿＿＿')
    .replace(/\s+/g, ' ')
    .trim();
  return plain
    .split(/([A-Za-z]+(?:['’-][A-Za-z]+)*)/)
    .map((t, i) => ({ text: t, word: i % 2 === 1 }))
    .filter((p) => p.text !== '');
}

/** 要查的句子：題幹是英文就用題幹；文意選填用選文裡有這一格的那一句。 */
export function lookupSentence(item: Pick<TutorItem, 'stem' | 'passage'>): string | null {
  const no = /第 \((\w+)\) 格/.exec(item.stem)?.[1];
  if (no === undefined) return item.stem;
  return item.passage?.split(/(?<=[.!?][”"’']?)\s+|\n/).find((s) => s.includes(`[[${no}]]`)) ?? null;
}
