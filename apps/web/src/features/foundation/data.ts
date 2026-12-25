/**
 * 基礎能力的靜態資料（docs/design/foundation.md §15；scripts/lib/foundation-data.mjs 產生）。
 * 產生器用到才下載：數學、物理、化學一個能力一包，其他科小，一科一包。載過的留在記憶體裡，所以「先載好這一輪」之後斷網也做得完。
 */
import type { FoundationSubject, SkillId, TableFile, GeneratorSpec } from '@gsat/shared/foundation';
import { FOUNDATION_SUBJECT_LABELS, parseSkillId } from '@gsat/shared/foundation';
import { asLesson, type BridgeFile, type FoundationIndex, type IndexSkill, type PlanSkill, type SkillFile, type SkillPack } from '@gsat/shared/foundation/engine';
import { DATA_BASE_URL, DataLoadError, fetchDataFile, isRecord, memoizeAsync } from '../../data/client';
import { loadKatex } from '../math/katex';
import { loadImages } from '../tutor/figures';

const isIndex = (v: unknown): v is FoundationIndex => isRecord(v) && v.schema === 'gsat-foundation-index/v1' && Array.isArray(v.subjects) && isRecord(v.unit_links);
const isSkill = (v: unknown): v is SkillFile => isRecord(v) && typeof v.id === 'string' && Array.isArray(v.items) && Array.isArray(v.blocks);
const isTable = (v: unknown): v is TableFile => isRecord(v) && typeof v.id === 'string' && Array.isArray(v.rows);
const isBridge = (v: unknown): v is BridgeFile => isRecord(v) && isRecord(v.skills) && isRecord(v.items);

const index = memoizeAsync((_: 'index') => fetchDataFile('foundation/index.json', isIndex));
const bridge = memoizeAsync((_: 'bridge') => fetchDataFile('foundation/bridge.json', isBridge));
export const loadIndex = (): Promise<FoundationIndex> => index('index');
export const loadBridge = (): Promise<BridgeFile> => bridge('bridge');
const table = memoizeAsync((key: string) => fetchDataFile(`foundation/tables/${key}.json`, isTable));
const skillFile = memoizeAsync((id: string) => fetchDataFile(`foundation/s/${id}.json`, isSkill));

type GenModule = { GENERATORS: readonly GeneratorSpec[] };
/** Vite 會把每一份切成自己的檔案；沒有產生器的學科不在這裡。 */
const GEN = import.meta.glob<GenModule>(['../../../../../packages/shared/src/foundation/gen/*/index.ts', '!../../../../../packages/shared/src/foundation/gen/{math,phy,chem}/index.ts']);
/** 這三科整包很大（數學壓縮後 142 KB）：一個能力的產生器都在同名的檔案裡，只載那一份。 */
const GEN_ONE = import.meta.glob<Record<string, readonly GeneratorSpec[]>>(['../../../../../packages/shared/src/foundation/gen/{math,phy,chem}/*.ts', '!**/index.ts', '!**/kit*.ts']);
const generators = memoizeAsync(async (path: string): Promise<readonly GeneratorSpec[]> => {
  const at = `../../../../../packages/shared/src/foundation/gen/${path}.ts`;
  try {
    const one = GEN_ONE[at];
    if (one) return Object.values(await one()).flat();
    return (await GEN[at.replace(/[^/]+$/, 'index.ts')]?.())?.GENERATORS ?? [];
  } catch {
    throw new DataLoadError('network', `gen/${path}`, null);
  }
});

export interface LoadedSkill {
  file: SkillFile;
  pack: SkillPack;
}
/** 圖檔的網址；圖跟著內容一起抓，離線也看得到。 */
export const figureUrl = (subject: FoundationSubject, src: string): string => `${DATA_BASE_URL}foundation/${src.replace(/^figures\//, `figures/${subject}/`)}`;
const figuresIn = (file: SkillFile): string[] => [...new Set(JSON.stringify(file).match(/figures\/[a-z0-9/_-]+\.svg/g) ?? [])].map((m) => figureUrl(file.subject, m));
function warmFigures(file: SkillFile): void {
  if (typeof Image === 'undefined') return;
  for (const url of figuresIn(file)) new Image().src = url;
}
/** 這幾個能力要用的都載好了嗎，圖也算：今天的複習說「可以離線做完」之前要確定。 */
export async function loadSkillsFully(ids: readonly SkillId[]): Promise<boolean> {
  const list = await Promise.all([...new Set(ids)].map((id) => loadSkill(id)));
  return loadImages(list.flatMap((s) => figuresIn(s.file)));
}
let fontsAsked = false;
/** 公式的字型平常畫到才下載；先要一次，斷網後的公式才不會變成別的字。 */
function warmMathFonts(): void {
  if (fontsAsked || typeof document === 'undefined' || !document.fonts?.load) return;
  fontsAsked = true;
  for (const f of ['1em KaTeX_Main', 'bold 1em KaTeX_Main', 'italic 1em KaTeX_Math', '1em KaTeX_Size1', '1em KaTeX_Size2']) document.fonts.load(f).catch(() => undefined);
}

/** 一個能力要用的全部東西：短課、固定題、資料表、產生器，有算式的連公式程式一起。 */
export const loadSkill = memoizeAsync(async (id: string): Promise<LoadedSkill> => {
  const file = await skillFile(id);
  const text = JSON.stringify(file);
  const math = text.includes('$') || text.includes('"lhs"') || ['math', 'phy', 'chem'].includes(file.subject);
  const [specs, tables] = await Promise.all([
    file.families.length > 0 ? generators(['math', 'phy', 'chem'].includes(file.subject) ? `${file.subject}/${parseSkillId(file.id)!.slug}` : `${file.subject}/index`) : [],
    Promise.all(file.table_ids.map((t) => table(`${file.subject}.${t}`))),
    math ? loadKatex().then(warmMathFonts) : null,
  ]);
  warmFigures(file);
  return { file, pack: { id: file.id, lesson: asLesson(file), specs: specs.filter((s) => s.skill === file.id), tables: Object.fromEntries(tables.map((t) => [t.id, t])) } };
});

// ───────────────────────── 能力表的查詢 ─────────────────────────

export interface SkillMap {
  index: FoundationIndex;
  skills: ReadonlyMap<SkillId, IndexSkill & { subject: FoundationSubject }>;
  /** 排今天的複習用的。 */
  plan: PlanSkill[];
}
export function skillMap(ix: FoundationIndex): SkillMap {
  const skills = new Map<SkillId, IndexSkill & { subject: FoundationSubject }>();
  for (const s of ix.subjects) for (const g of s.groups) for (const k of g.skills) skills.set(k.id, { ...k, subject: s.subject });
  return { index: ix, skills, plan: [...skills.values()] };
}
export const loadMap = memoizeAsync((_: 'map') => loadIndex().then(skillMap));

export const skillPath = (id: SkillId): string => {
  const p = parseSkillId(id)!;
  return `/foundation/${p.subject}/${p.slug}`;
};
export const subjectName = (s: FoundationSubject): string => FOUNDATION_SUBJECT_LABELS[s];
