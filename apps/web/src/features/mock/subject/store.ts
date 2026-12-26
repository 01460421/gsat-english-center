/**
 * 各科模擬卷存在這台裝置的東西（docs/design/subject-mocks.md §7），不上傳：
 *   gsat-subject-mock:v1:attempt:{作答}、active:sm-{卷}、claim:{作答}   和英文模擬考同一套讀寫（../storage.ts），代號以 sm- 開頭
 *   gsat-subject-mock:v1:meta:{作答}      卷子的雜湊、開考時看過哪幾題、自評與改判、有沒有記到單元
 *   gsat-subject-mock:v1:history          交卷紀錄，最多 20 筆；擠掉的連同完整作答一起刪
 *   gsat-subject-mock:v1:opened           開考過的卷名：放棄沒交的也算看過題目
 */
import { useEffect, useState } from 'react';
import { createAttempt } from '../../exams/attempt';
import { clearActiveId, loadActiveRecord, newId, removeRecord, saveRecord, setActiveId, SUBJECT_MOCK_PREFIX, type MockAttemptRecord } from '../storage';
import type { LoadedPaper } from './data';
import { isMockPaperId } from './names';
import type { Judged, SelfMark } from './score';

export const SUBJECT_HISTORY_KEY = `${SUBJECT_MOCK_PREFIX}history`;
export const SUBJECT_HISTORY_LIMIT = 20;
/** 紀錄裡的卷名：ph-1 ↔ sm-ph-1。 */
export const recordPaperId = (paper: string): string => `sm-${paper}`;
export const paperOf = (record: Pick<MockAttemptRecord, 'paperId'>): string => record.paperId.slice(3);
const metaKey = (attempt: string): string => `${SUBJECT_MOCK_PREFIX}meta:${attempt}`;

export interface SubjectMeta extends Judged {
  v: 1;
  paper_sha: string;
  edition: number;
  /** 開考時這台裝置看過的題號。 */
  seen: string[];
  /** 題庫的題已經記到單元複習。 */
  recorded: boolean;
  accepted: string[];
  self: Record<string, SelfMark>;
}
export interface SubjectHistoryEntry {
  id: string;
  paper: string;
  version: number;
  submittedAt: string;
  auto: number;
  autoMax: number;
  self: number;
  selfMax: number;
  /** 非選擇題都評好了。 */
  selfDone: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function drop(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 刪不掉也沒有人會讀到它。
  }
}

export function parseMeta(v: unknown): SubjectMeta | null {
  if (!isRecord(v) || v.v !== 1 || typeof v.paper_sha !== 'string' || !num(v.edition) || !strings(v.seen) || !strings(v.accepted) || typeof v.recorded !== 'boolean' || !isRecord(v.self)) return null;
  const self: Record<string, SelfMark> = {};
  for (const [label, mark] of Object.entries(v.self)) {
    if (!isRecord(mark) || typeof mark.done !== 'boolean' || !Array.isArray(mark.on) || !mark.on.every((i) => num(i) && Number.isInteger(i))) return null;
    self[label] = { on: [...new Set(mark.on as number[])], done: mark.done };
  }
  return { v: 1, paper_sha: v.paper_sha, edition: v.edition, seen: v.seen, accepted: v.accepted, recorded: v.recorded, self };
}
export const loadMeta = (attempt: string): SubjectMeta | null => parseMeta(read(metaKey(attempt)));
export const saveMeta = (attempt: string, meta: SubjectMeta): boolean => write(metaKey(attempt), meta);

function parseEntry(v: unknown): SubjectHistoryEntry[] {
  if (!isRecord(v) || typeof v.id !== 'string' || typeof v.paper !== 'string' || !isMockPaperId(v.paper) || typeof v.submittedAt !== 'string' || Number.isNaN(Date.parse(v.submittedAt))) return [];
  const { id, paper, submittedAt, version, auto, autoMax, self, selfMax, selfDone } = v;
  if (!num(version) || !num(auto) || !num(autoMax) || !num(self) || !num(selfMax) || typeof selfDone !== 'boolean') return [];
  return [{ id, paper, version, submittedAt, auto, autoMax, self, selfMax, selfDone }];
}
/** 新的在前。 */
export function loadSubjectHistory(): SubjectHistoryEntry[] {
  const raw = read(SUBJECT_HISTORY_KEY);
  return Array.isArray(raw) ? raw.flatMap(parseEntry).sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt)) : [];
}
export function upsertSubjectHistory(entry: SubjectHistoryEntry): boolean {
  const all = [entry, ...loadSubjectHistory().filter((e) => e.id !== entry.id)].sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  for (const old of all.slice(SUBJECT_HISTORY_LIMIT)) removeAttempt(old.id);
  return write(SUBJECT_HISTORY_KEY, all.slice(0, SUBJECT_HISTORY_LIMIT));
}
export function removeAttempt(attempt: string): void {
  removeRecord(attempt);
  drop(metaKey(attempt));
}

const OPENED_KEY = `${SUBJECT_MOCK_PREFIX}opened`;
/** 開考過的卷子（交了或放棄都算）。 */
export function openedPapers(): Set<string> {
  const raw = read(OPENED_KEY);
  return new Set(strings(raw) ? raw.filter(isMockPaperId) : []);
}

/** 開一份新的作答並存檔。存不進去時 persisted 是 false，照樣可以作答。 */
export function startAttempt(paper: LoadedPaper, seen: string[], now = new Date()): { record: MockAttemptRecord; meta: SubjectMeta; persisted: boolean } {
  const { file } = paper;
  const paperId = recordPaperId(file.id);
  const durationSec = file.time_minutes * 60;
  const record: MockAttemptRecord = {
    v: 1, id: `${paperId}-${newId()}`, paperId, strict: false, predictedScore: null,
    startedAt: now.toISOString(), deadlineAt: new Date(now.getTime() + durationSec * 1000).toISOString(), durationSec,
    status: 'in_progress', submittedAt: null, submitReason: null, activeSectionId: file.sections[0]?.id ?? '', sectionTimeSec: {}, awaySec: 0,
    marked: [], selfScores: {}, selfDetail: {}, scaleYear: 0, attempt: createAttempt(paperId, 'exam', durationSec, now),
  };
  const meta: SubjectMeta = { v: 1, paper_sha: file.paper_sha, edition: file.edition, seen, recorded: false, accepted: [], self: {} };
  const persisted = saveMeta(record.id, meta) && saveRecord(record);
  if (persisted) setActiveId(paperId, record.id);
  write(OPENED_KEY, [...openedPapers().add(file.id)]);
  return { record, meta, persisted };
}
/** 這份卷作答中的紀錄；meta 不見了就不知道是哪一版，當作內容改過。 */
export function activeAttempt(paper: string): { record: MockAttemptRecord; meta: SubjectMeta | null } | null {
  const record = loadActiveRecord(recordPaperId(paper));
  return record && { record, meta: loadMeta(record.id) };
}
export function dropActive(record: MockAttemptRecord): void {
  clearActiveId(record.paperId, record.id);
  removeAttempt(record.id);
}

export interface SubjectSnapshot {
  /** 卷名 → 作答中的紀錄。 */
  active: Map<string, MockAttemptRecord>;
  history: SubjectHistoryEntry[];
  opened: Set<string>;
}
/** 作答中的全部卷子：從 active 鍵找，首頁用，不必先下載清單。 */
export function activeAttempts(): Map<string, MockAttemptRecord> {
  const out = new Map<string, MockAttemptRecord>();
  const prefix = `${SUBJECT_MOCK_PREFIX}active:sm-`;
  try {
    for (const key of Object.keys(window.localStorage)) {
      const paper = key.startsWith(prefix) ? key.slice(prefix.length) : '';
      const record = isMockPaperId(paper) ? loadActiveRecord(recordPaperId(paper)) : null;
      if (record) out.set(paper, record);
    }
  } catch {
    // localStorage 不能用：沒有作答中的卷子可以顯示。
  }
  return out;
}
const snapshot = (): SubjectSnapshot => ({ active: activeAttempts(), history: loadSubjectHistory(), opened: openedPapers() });
/** 清單頁用；別的分頁有動作時跟著更新。 */
export function useSubjectSnapshot(): SubjectSnapshot {
  const [state, setState] = useState(snapshot);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith(SUBJECT_MOCK_PREFIX)) setState(snapshot());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return state;
}
