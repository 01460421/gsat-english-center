// @vitest-environment node
/**
 * 聊天教學的候選索引（真實資料；web 的 data 專案，`npm run test:data`）：檢查 build-data 實際輸出的 teach/english.json。
 * 建置腳本是 .mjs，不能匯入 shared 的封閉清單，所以代號、大題、技能由這裡把關，並逐題和題目檔對照。
 * 還沒跑過 build:data 時略過（check:data 會檢查有沒有這個檔）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEACH_SECTIONS, TIERS, isAssistSkillCode, isTeachRef, sourceStatus, type SourceRegistry, type TeachIndexEntry, type TeachIndexFile } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import type { PracticeGroupFile } from '../../src/data/bank';
import type { Exam } from '../../src/data/exams';
import { teachRefOfBank, teachRefOfExam } from '../../src/features/chat/teach/teachRefs';
import { TEACH_INDEX_MAX_BYTES, TEACH_INDEX_PATH } from './teach-index.mjs';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data');
const FILE = path.join(DATA, TEACH_INDEX_PATH);
const read = <T>(rel: string): T => JSON.parse(readFileSync(path.join(DATA, rel), 'utf8')) as T;

interface Question {
  no: number;
  mode: string;
  options: Record<string, string> | null;
  answer: unknown;
  accepted_answers?: unknown;
  scoring_exception?: unknown;
}
interface Figure {
  question_no?: number | null;
  description?: string | null;
  rows?: unknown[] | null;
}
interface Group {
  figures?: Figure[];
  questions: Question[];
}

describe.skipIf(!existsSync(FILE))('teach/english.json（真實資料）', () => {
  const index = existsSync(FILE) ? read<TeachIndexFile>(TEACH_INDEX_PATH) : { version: '', count: 0, entries: [] };
  const byRef = new Map<string, TeachIndexEntry>(index.entries.map((e) => [e.r, e]));

  it('大小、代號、大題、技能都在限制內；代號不重複', () => {
    expect(statSync(FILE).size).toBeLessThan(TEACH_INDEX_MAX_BYTES);
    expect(index.count).toBe(index.entries.length);
    expect(byRef.size).toBe(index.entries.length);
    expect(index.version).toBe(read<{ version: string }>('meta.json').version);
    for (const e of index.entries) {
      expect(isTeachRef(e.r), e.r).toBe(true);
      expect((TEACH_SECTIONS as readonly string[]).includes(e.s), e.r).toBe(true);
      expect(e.t === null || TIERS.includes(e.t), e.r).toBe(true);
      expect(e.k.every(isAssistSkillCode), `${e.r}: ${e.k.join(',')}`).toBe(true);
      expect(e.w.every((w) => w === w.toLowerCase().trim() && w !== ''), `${e.r}: ${e.w.join(',')}`).toBe(true);
      if (e.p !== null) expect(e.p >= 0 && e.p <= 100, e.r).toBe(true);
      expect(e.r.startsWith('exam:') ? e.t === null && e.y !== null : e.t !== null && e.y === null, e.r).toBe(true);
    }
  });

  it('大部分的題目有技能；詞彙與綜合測驗幾乎都有考的字', () => {
    const share = (list: TeachIndexEntry[], ok: (e: TeachIndexEntry) => boolean) => list.filter(ok).length / list.length;
    expect(share(index.entries, (e) => e.k.length > 0)).toBeGreaterThan(0.95);
    expect(share(index.entries.filter((e) => e.s !== 'reading'), (e) => e.w.length > 0)).toBeGreaterThan(0.95);
  });

  it('和題目檔逐題對照：該收的都收、不該收的都沒收', () => {
    const expected = new Set<string>();
    const scan = (prefix: string, section: string, groups: Group[]) => {
      if (!(TEACH_SECTIONS as readonly string[]).includes(section)) return;
      for (const g of groups) {
        for (const q of g.questions) {
          const options = Object.values(q.options ?? {});
          const blind = (g.figures ?? []).some((f) => (f.question_no == null || f.question_no === q.no) && !f.description?.trim() && !f.rows?.length);
          const ok = q.mode === 'single_choice' && typeof q.answer === 'string' && q.answer in (q.options ?? {}) && !q.scoring_exception && !(q.accepted_answers as unknown[] | null)?.length && !blind && !options.includes('［圖］');
          if (ok) expected.add(`${prefix}#${q.no}`);
        }
      }
    };
    for (const { id } of read<{ exams: Array<{ id: string }> }>('exams/index.json').exams) {
      for (const s of read<{ sections: Array<{ type: string; groups: Group[] }> }>(`exams/${id}.json`).sections) scan(`exam:${id}`, s.type, s.groups);
    }
    const registry = read<SourceRegistry>('bank/sources.json');
    const today = new Date().toISOString().slice(0, 10);
    for (const name of readdirSync(path.join(DATA, 'bank', 'groups'))) {
      const g = read<{ uid: string; version: number; section_type: string; group: Group; source?: { id: string } }>(`bank/groups/${name}`);
      if (g.source && sourceStatus(registry, g.source.id, today, ['ai_assist']) !== 'ok') continue;
      scan(`bank:${g.uid}@${g.version}`, g.section_type, [g.group]);
      for (const q of g.group.questions) {
        const e = byRef.get(`bank:${g.uid}@${g.version}#${q.no}`);
        if (e) expect(e.src, e.r).toBe(g.source?.id);
      }
    }
    expect([...expected].filter((r) => !byRef.has(r))).toEqual([]);
    expect(index.entries.map((e) => e.r).filter((r) => !expected.has(r))).toEqual([]);
    // 網站給的代號（作答卡、用聊天問這題）和索引完全一致：Worker 一定讀得到學生問的那一題。
    const web = new Set<string>();
    for (const { id } of read<{ exams: Array<{ id: string }> }>('exams/index.json').exams) {
      for (const s of read<Exam>(`exams/${id}.json`).sections) for (const g of s.groups) for (const q of g.questions) web.add(teachRefOfExam(id, s, g, q) ?? '');
    }
    for (const name of readdirSync(path.join(DATA, 'bank', 'groups'))) {
      const g = read<PracticeGroupFile>(`bank/groups/${name}`);
      if (g.source && sourceStatus(registry, g.source.id, today, ['ai_assist']) !== 'ok') continue;
      for (const q of g.group.questions) web.add(teachRefOfBank(g, q) ?? '');
    }
    web.delete('');
    expect([...web].filter((r) => !byRef.has(r))).toEqual([]);
    expect([...byRef.keys()].filter((r) => !web.has(r))).toEqual([]);
    console.log(`候選索引：${index.count} 題，${statSync(FILE).size} bytes`);
  });
});
