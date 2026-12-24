/**
 * 考科設定：學測自然與分科測驗物理、化學、生物共用同一組頁面，差別都寫在這裡。
 * 列表頁只列有卷子的考科（看 /data/science/index.json），所以資料還沒進來的考科不會出現。
 */
import { SCIENCE_SUBJECTS, SCIENCE_SUBJECT_LABELS, type ScienceSubject } from '@gsat/shared';

export interface ScienceSubjectConfig {
  /** 卷子的短名稱：「115 自然」「115 物理」。 */
  short: string;
  /** 考科的全名（切換考科、頁面標題）。 */
  name: string;
}

export const SUBJECT_CONFIG: Record<ScienceSubject, ScienceSubjectConfig> = {
  science: { short: SCIENCE_SUBJECT_LABELS.science, name: '學測自然' },
  physics: { short: SCIENCE_SUBJECT_LABELS.physics, name: '分科物理' },
  chemistry: { short: SCIENCE_SUBJECT_LABELS.chemistry, name: '分科化學' },
  biology: { short: SCIENCE_SUBJECT_LABELS.biology, name: '分科生物' },
};

export function parseSubject(value: string | null | undefined): ScienceSubject | null {
  return SCIENCE_SUBJECTS.find((s) => s === value) ?? null;
}

/** 某一考科的卷子列表（學測自然是預設，不加參數）。 */
export function subjectListPath(subject: ScienceSubject): string {
  return subject === 'science' ? '/science' : `/science?subject=${subject}`;
}

export function unitPath(subject: ScienceSubject, unit: string): string {
  return `/science/units/${subject}/${unit}`;
}
