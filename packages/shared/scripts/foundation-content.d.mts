import type { LessonFile, SkillMapFile, TableFile, UnitLinksFile } from '../src/foundation/types';
import type { RenderMath } from '../src/foundation/validate';

export declare const ROOT: string;
export interface SubjectContent {
  subject: string;
  map: SkillMapFile;
  lessons: Array<{ file: string; lesson: LessonFile }>;
  tables: Record<string, TableFile>;
  hasFigure: (src: string) => boolean;
  /** 現在的內容指紋（foundation-sha.mjs）。 */
  lessonSha: (lesson: LessonFile) => string;
  tableSha: (table: TableFile) => string;
}
export declare function readFoundation(): { links: UnitLinksFile; lock: Record<string, { version: number; table_rev: number | null; hash: string }>; subjects: SubjectContent[] };
export declare function mathRenderer(): RenderMath;
export declare function readUnitLists(): Record<string, string[]> | null;
