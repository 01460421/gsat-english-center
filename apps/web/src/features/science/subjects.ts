/**
 * 考科設定：學測自然與分科測驗物理、化學、生物共用同一組頁面，差別都寫在這裡。
 * 列表頁只列有卷子的考科（看 /data/science/index.json），所以資料還沒進來的考科不會出現。
 */
import { SCIENCE_SUBJECTS, SCIENCE_SUBJECT_LABELS, type ScienceSubject } from '@gsat/shared';
import type { SciencePaperSummary } from './data';

export interface ScienceSubjectConfig {
  /** 卷子的短名稱：「115 自然」「115 物理」。 */
  short: string;
  /** 考科的全名（切換考科、頁面標題）。 */
  name: string;
  /** 頁面標題。 */
  title: string;
  /** 有沒有全國答對率：官方逐題統計只有學測自然有，分科測驗不寫任何全國數字。 */
  rates: boolean;
}

export const SUBJECT_CONFIG: Record<ScienceSubject, ScienceSubjectConfig> = {
  science: { short: SCIENCE_SUBJECT_LABELS.science, name: '學測自然', title: '自然歷屆試題', rates: true },
  physics: { short: SCIENCE_SUBJECT_LABELS.physics, name: '分科物理', title: '分科物理歷屆試題', rates: false },
  chemistry: { short: SCIENCE_SUBJECT_LABELS.chemistry, name: '分科化學', title: '分科化學歷屆試題', rates: false },
  biology: { short: SCIENCE_SUBJECT_LABELS.biology, name: '分科生物', title: '分科生物歷屆試題', rates: false },
};

type PaperIdentity = Pick<SciencePaperSummary, 'subject' | 'year' | 'session' | 'curriculum'>;

/** 101–110 學年度的指定科目考試（舊課程）。 */
export const isOldPaper = (p: Pick<PaperIdentity, 'curriculum'>): boolean => p.curriculum === 'pre108';

/** 考試與考科：「學測自然」「分科物理」；110 學年度以前是「指考物理」。 */
export function examName(subject: ScienceSubject, old: boolean): string {
  return old ? `指考${SUBJECT_CONFIG[subject].short}` : SUBJECT_CONFIG[subject].name;
}

/** 「115 物理」「109 物理補考」。 */
export function paperName(p: PaperIdentity): string {
  return `${p.year} ${SUBJECT_CONFIG[p.subject].short}${p.session === 'makeup' ? '補考' : ''}`;
}

/**
 * 依主題挑題一次列一段年度，不會一口氣下載十幾份卷子；每一段各有自己的作答紀錄。第一段（現行課程）的鍵沒有加註，和以前存的相同。
 */
export const YEAR_RANGES = [
  { key: '111-115', from: 111, to: 999, old: false },
  { key: '106-110', from: 106, to: 110, old: true },
  { key: '101-105', from: 0, to: 105, old: true },
] as const;
export type YearRange = (typeof YEAR_RANGES)[number];

export const inRange = (range: YearRange, p: Pick<PaperIdentity, 'year'>): boolean => p.year >= range.from && p.year <= range.to;

export function parseSubject(value: string | null | undefined): ScienceSubject | null {
  return SCIENCE_SUBJECTS.find((s) => s === value) ?? null;
}

/** 某一考科的卷子列表（學測自然是預設，不加參數）。old：舊課程那一區是開著的。 */
export function subjectListPath(subject: ScienceSubject, old = false): string {
  return subject === 'science' ? '/science' : `/science?subject=${subject}${old ? '&old=1' : ''}`;
}

/** 不給 range 就到最新的一段。 */
export function unitPath(subject: ScienceSubject, unit: string, range?: YearRange): string {
  return `/science/units/${subject}/${unit}${range?.old ? `?years=${range.key}` : ''}`;
}
