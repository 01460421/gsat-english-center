/**
 * 各科模擬卷的資料（scripts/lib/mocks-data.mjs 產生）：
 *   /data/mocks/index.json    清單；/data/mocks/{卷}.json  一整份卷；/data/mocks/pdf/{卷}-{q|a}.pdf
 * 題目就是單元題庫的 TutorItem，這裡換成單元練習用的 UnitItem，作答與解析共用同一套元件。
 */
import type { TutorItem } from '@gsat/shared';
import { DATA_BASE_URL, fetchDataFile, isRecord, memoizeAsync } from '../../../data/client';
import { toUnitBank, withFormulas, type UnitGroup, type UnitItem } from '../../../data/units';
import type { PaperIndex } from '../paperIndex';
import { isMockPaperId, type MockSubject } from './names';

interface Head {
  /** ph-1。 */
  id: string;
  subject: MockSubject;
  no: number;
  title: string;
  /** 卷子的版次；內容有沒有變看 paper_sha。 */
  edition: number;
  paper_sha: string;
  time_minutes: number;
  full_score: number;
  items: number;
}
export interface MockListEntry extends Head {
  sections: { title: string; points: number; items: number }[];
  /** 從單元題庫來的題（算看過幾題）。 */
  refs: string[];
  /** 兩份 PDF 的大小；還沒產生是 null。 */
  pdf: { q: number; a: number } | null;
}
export interface MockIndex {
  version: string;
  count: number;
  papers: MockListEntry[];
}
export interface MockFileGroup {
  /** 專為這份卷寫的，不在單元題庫裡。 */
  fresh?: true;
  points: number[];
  /** 小題 → 每個自評項目的分數。 */
  self_points?: Record<string, number[]>;
  items: TutorItem[];
}
export interface MockFile extends Head {
  version: string;
  print_sha: string;
  /** 'elements' 是元素週期表；陣列是參考公式。 */
  reference: 'elements' | string[] | null;
  notes: string[];
  sections: { id: string; title: string; instructions: string; points_total: number; groups: MockFileGroup[] }[];
}

/** 卷子裡的一題。 */
export interface MockQuestion {
  /** 全卷連續的題號，也是作答紀錄的鍵。 */
  label: string;
  n: number;
  ref: string;
  item: UnitItem;
  group: UnitGroup;
  /** 單元鍵 `ph/energy`。 */
  unit: string;
  points: number;
  /** 非選擇題每個自評項目的分數。 */
  selfPoints: number[] | null;
  fresh: boolean;
}
export interface MockPart {
  group: UnitGroup;
  questions: MockQuestion[];
}
export interface LoadedPaper {
  file: MockFile;
  sections: { id: string; title: string; instructions: string; points: number; parts: MockPart[] }[];
  questions: MockQuestion[];
  index: PaperIndex;
}

export function toLoadedPaper(file: MockFile): LoadedPaper {
  let n = 0;
  const sections = file.sections.map((s) => ({
    id: s.id, title: s.title, instructions: s.instructions, points: s.points_total,
    parts: s.groups.map((g): MockPart => {
      const group = toUnitBank(g.items).groups[0]!;
      return {
        group,
        questions: g.items.map((it, i) => {
          n += 1;
          const item = group.items[i]!;
          return {
            label: String(n), n, ref: it.ref, item, group, unit: `${it.unit.subject}/${it.unit.unit}`, points: g.points[i] ?? 0,
            selfPoints: item.type === 'constructed' ? (g.self_points?.[String(item.no)] ?? []) : null, fresh: g.fresh === true,
          };
        }),
      };
    }),
  }));
  const entries = sections.map((s) => ({
    id: s.id, type: 'mixed' as const, title: s.title, label: s.title.replace(/^(?:第[壹貳參肆]部分)?[、\s]*(?:[一二三四五六]、)?/, '') || s.title, labels: s.parts.flatMap((p) => p.questions.map((q) => q.label)),
  }));
  return {
    file, sections, questions: sections.flatMap((s) => s.parts.flatMap((p) => p.questions)),
    index: { sections: entries, sectionOf: new Map(entries.flatMap((s) => s.labels.map((l) => [l, s.id] as const))), labels: entries.flatMap((s) => s.labels) },
  };
}

const indexFile = memoizeAsync((_: 'index') => fetchDataFile<MockIndex>('mocks/index.json', (v: unknown): v is MockIndex => isRecord(v) && Array.isArray(v.papers)));
export const loadMockIndex = (): Promise<MockIndex> => indexFile('index');

const paperFile = memoizeAsync(async (id: string) => toLoadedPaper(await withFormulas(fetchDataFile<MockFile>(`mocks/${id}.json`, (v: unknown): v is MockFile => isRecord(v) && Array.isArray(v.sections) && typeof v.paper_sha === 'string'))));
/** 網址裡的代號先檢查過才拿去組路徑。 */
export const loadSubjectPaper = (id: string): Promise<LoadedPaper> => (isMockPaperId(id) ? paperFile(id) : Promise.reject(new Error('沒有這份模擬卷')));

/** 卷子與清單一起載。清單裡沒有這一份（還沒開放）時 paper 是 null；清單讀不到就直接試卷子。 */
export async function loadPaperPage(id: string): Promise<{ paper: LoadedPaper | null; list: MockIndex | null }> {
  const list = await loadMockIndex().catch(() => null);
  return { paper: list && !list.papers.some((p) => p.id === id) ? null : await loadSubjectPaper(id), list };
}

export const pdfUrl = (paper: string, part: 'q' | 'a'): string => `${DATA_BASE_URL}mocks/pdf/${paper}-${part}.pdf`;
export const pdfSize = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
