/**
 * 首頁的下一步用的（nextSteps.ts）：這台裝置上做到一半的東西，依最後更新時間新到舊、最多 4 張。
 *
 *   - 作答中的歷屆試題（features/exams/attempt.ts；標題用 examIdLabel，不必下載考卷索引）；
 *   - 作答中的數學、自然、社會、國綜卷子（各科 attempt.ts；名稱與已答題數和各科列表頁的「上次寫到這裡」相同）；
 *   - 進行中的模擬考，含各科模擬卷（features/mock/storage.ts 的 active 鍵；剩餘時間）；
 *   - 題庫練習目前的題組（practice/history.ts 的 current，而且已經作答過、還沒交卷：只打開過題型頁不算）；
 *   - 單元練習做到一半的（features/review/store.ts 的 halfDone；一個單元一列，名稱存在練習裡）；
 *   - 單元家教上到一半的課（家教打開時；單元名稱在資料檔裡，這裡只寫科目）；
 *   - 寫作草稿（歷屆、本站仿真、自訂題目；有文字、還沒對照，而且送 AI 批改之後又改過——送出之後沒再動的作答不算）。
 * 該複習的單字由 nextSteps.ts 另外加。
 *
 * 全部只讀 localStorage：不打 API、不下載 /data/（tests/overview.spec.ts 斷言首頁沒有 /data/ 請求）。
 * localStorage 不能用時（無痕模式、封鎖網站資料）回傳空陣列，這一區就不顯示。
 */
import { parseTutorUnitKey, TUTOR_STEP_LABELS, TUTOR_SUBJECTS, type TutorLesson } from '@gsat/shared';
import { PRACTICE_SECTION_TYPES, type PracticeSectionType } from '../../data/bank';
import { EXAM_ID_PATTERN } from '../../data/exams';
import { attemptProgress, hasProgress, isEmptyAnswer, loadAttempt, localAttemptPersistence, type AttemptState } from '../exams/attempt';
import { examIdLabel, formatClock } from '../exams/labels';
import { MOCK_PAPERS } from '../mock/papers';
import { loadActiveRecord } from '../mock/storage';
import { mockPaperName, subjectMockPath } from '../mock/subject/names';
import { activeAttempts } from '../mock/subject/store';
import { isExpired, remainingSec } from '../mock/timer';
import { getPracticeHistory } from '../practice/history';
import { PRACTICE_SECTION_LABELS, TIER_LABELS, TIERS, practicePath } from '../practice/labels';
import { practiceAttemptIdForKey } from '../practice/practiceExam';
import { halfDone } from '../review/store';
import { lessonOpen } from '../study/open';
import { lessonPath } from '../tutor/paths';
import { allRecords, readRecord } from '../tutor/store';
import { KIND_LABELS, attemptPathOf, groupLabel } from '../writing/lib/format';
import { examTotal, subjectPaperTotal } from './examTotals';

export type ContinueKind = 'exam' | 'mock' | 'practice' | 'writing' | 'lesson' | 'unit';

export interface ContinueItem {
  key: string;
  kind: ContinueKind;
  /** 標題：「115 學測」「115 學測模擬考」「詞彙題・穩定基礎」「本站仿真 中譯英」。 */
  title: string;
  /** 一行狀態：「已答 12／53 題」「剩 42:10」「寫作草稿」。 */
  detail: string;
  /** 進度條的數字；只有知道總題數的考卷有。 */
  progress?: { answered: number; total: number };
  to: string;
  /** 最後更新時間（毫秒）；排序用。 */
  at: number;
}

export const CONTINUE_LIMIT = 4;

const EXAM_ATTEMPT_PREFIX = 'gsat-exam-attempt:v1:';
const WRITING_DRAFT_PREFIX = 'gsat-writing-draft:v1:';

function storageKeys(prefix: string): string[] {
  const keys: string[] = [];
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
  } catch {
    // localStorage 不能用：沒有做到一半的東西可以顯示
  }
  return keys;
}

function timeOf(iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
}

function examItems(): ContinueItem[] {
  const items: ContinueItem[] = [];
  for (const key of storageKeys(EXAM_ATTEMPT_PREFIX)) {
    const examId = key.slice(EXAM_ATTEMPT_PREFIX.length);
    // 題庫練習的作答紀錄也用同一個前綴（practice:{uid}@{version}），由 practiceItems 處理。
    if (!EXAM_ID_PATTERN.test(examId)) continue;
    const progress = attemptProgress(examId);
    if (progress?.status !== 'in_progress') continue;
    const total = examTotal(examId);
    const { answered } = progress;
    items.push({
      key: `exam:${examId}`,
      kind: 'exam',
      title: examIdLabel(examId),
      detail: `${progress.mode === 'exam' ? '考試模式・' : ''}已答 ${total === null ? answered : `${answered}／${total}`} 題`,
      ...(total === null ? {} : { progress: { answered, total } }),
      to: `/exams/${examId}`,
      at: timeOf(loadAttempt(examId)?.updatedAt),
    });
  }
  return items;
}

const answeredCount = (answers: AttemptState['answers']) => Object.values(answers).filter((v) => !isEmptyAnswer(v)).length;

/**
 * 各科卷子代號的開頭 → 作答紀錄的鍵、列表頁的路徑、卷名。各科的 attempt.ts 會連帶載入批改程式，首頁用不到，
 * 所以鍵與卷名寫在這裡；continueItems.test.ts 會和各科自己的比對。
 */
const SUBJECT_PAPERS: Readonly<Record<string, { subject: 'math' | 'science' | 'social' | 'chinese'; name: string }>> = {
  'gsat-matha': { subject: 'math', name: '數A' },
  'gsat-mathb': { subject: 'math', name: '數B' },
  'gsat-math': { subject: 'math', name: '學測數學' },
  'ast-matha': { subject: 'math', name: '數甲' },
  'ast-mathb': { subject: 'math', name: '數乙' },
  'gsat-nat': { subject: 'science', name: '自然' },
  'ast-phy': { subject: 'science', name: '物理' },
  'ast-chem': { subject: 'science', name: '化學' },
  'ast-bio': { subject: 'science', name: '生物' },
  'gsat-social': { subject: 'social', name: '社會' },
  'gsat-chinese': { subject: 'chinese', name: '國綜' },
};
const SUBJECTS = ['math', 'science', 'social', 'chinese'] as const;

/** 「115 數A」「105 指考數乙」「109 物理補考」（代號結尾的 r 是補考）；不是整份卷子的（依主題挑歷屆題的紀錄）回傳 null。 */
function subjectPaperName(subject: (typeof SUBJECTS)[number], id: string): string | null {
  const [, kind = '', year, makeup] = /^([a-z]+-[a-z]+)-(\d{2,3})(r?)$/.exec(id) ?? [];
  const paper = SUBJECT_PAPERS[kind];
  if (!year || paper?.subject !== subject) return null;
  const old = subject === 'math' && kind.startsWith('ast-') && Number(year) <= 110;
  return `${year} ${old ? '指考' : ''}${paper.name}${makeup ? '補考' : ''}`;
}

/** 數學、自然、社會、國綜的卷子：動過筆（作答或看過答案）、還沒交卷的。 */
function subjectItems(): ContinueItem[] {
  return SUBJECTS.flatMap((subject) => {
    const prefix = `gsat-${subject}-attempt:v1:`;
    const { load } = localAttemptPersistence((id) => `${prefix}${id}`);
    return storageKeys(prefix).flatMap((key): ContinueItem[] => {
      const id = key.slice(prefix.length);
      const title = subjectPaperName(subject, id);
      const state = title === null ? null : load(id);
      if (title === null || !state || state.submittedAt !== null || !hasProgress(state)) return [];
      const total = subjectPaperTotal(id);
      // 國綜打字的非選擇題（鍵是 w-35）不算進已答的選擇題。
      const answered = Object.entries(state.answers).filter(([label, v]) => !label.startsWith('w-') && !isEmptyAnswer(v)).length;
      return [
        {
          key: `exam:${id}`,
          kind: 'exam',
          title,
          detail: `${state.mode === 'exam' ? '考試模式・' : ''}已答 ${total === null ? answered : `${answered}／${total}`} 題`,
          ...(total === null ? {} : { progress: { answered, total } }),
          to: `/${subject}/${id}`,
          at: timeOf(state.updatedAt),
        },
      ];
    });
  });
}

function mockItems(now: number): ContinueItem[] {
  const items: ContinueItem[] = [];
  const english = MOCK_PAPERS.map((p) => ({ id: p.examId, title: `${p.label}模擬考`, to: `/mock/${p.examId}`, record: loadActiveRecord(p.examId) }));
  const others = [...activeAttempts()].map(([id, record]) => ({ id, title: mockPaperName(id), to: subjectMockPath(id), record }));
  for (const { id, title, to, record } of [...english, ...others]) {
    if (!record || record.status !== 'in_progress') continue;
    items.push({
      key: `mock:${id}`,
      kind: 'mock',
      title,
      detail: isExpired(record, now) ? '已超過作答時間，打開後交卷' : `作答中，剩 ${formatClock(remainingSec(record, now))}`,
      to,
      at: Math.max(timeOf(record.attempt.updatedAt), timeOf(record.startedAt)),
    });
  }
  return items;
}

function practiceItems(): ContinueItem[] {
  const items: ContinueItem[] = [];
  for (const [cell, groupKey] of Object.entries(getPracticeHistory().current)) {
    const [section, tier] = cell.split('/');
    if (!(PRACTICE_SECTION_TYPES as readonly string[]).includes(section ?? '') || !(TIERS as readonly string[]).includes(tier ?? '')) continue;
    const state = loadAttempt(practiceAttemptIdForKey(groupKey));
    if (!state || state.submittedAt !== null) continue;
    const answered = answeredCount(state.answers);
    if (answered === 0) continue;
    const s = section as PracticeSectionType;
    const t = tier as (typeof TIERS)[number];
    items.push({
      key: `practice:${cell}`,
      kind: 'practice',
      title: `${PRACTICE_SECTION_LABELS[s]}・${TIER_LABELS[t]}`,
      detail: `已答 ${answered} 題`,
      to: practicePath(s, t),
      at: timeOf(state.updatedAt),
    });
  }
  return items;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasText = (v: unknown) => typeof v === 'string' && v.trim() !== '';
const timeOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * 送出 AI 批改的時間之後多久內的更新還算「同一次送出」：送出時草稿的 updatedAt 也會跟著寫（同一個 Date.now() 前後），
 * 之後學生再打字、清除重寫，updatedAt 才會明顯晚於 aiSubmittedAt。
 */
export const SUBMIT_GRACE_MS = 1000;

/**
 * 這份草稿是不是做到一半：有文字；本站仿真題還沒對照（對照後作答鎖定，「重新作答」會把 revealedAt 清掉）；
 * 送過 AI 批改（aiSubmittedAt）的，要送出之後又改過才算（新的一篇）。aiSubmittedAt 不會因為「清除重寫」「重新作答」消失
 * （本站仿真列表靠它標「已完成」），所以比的是時間，不是有沒有這個欄位。
 */
export function isUnfinishedWritingDraft(draft: Record<string, unknown>): boolean {
  const written = Array.isArray(draft['texts']) ? draft['texts'].some(hasText) : hasText(draft['text']);
  if (!written || draft['revealedAt'] != null) return false;
  const submittedAt = timeOrNull(draft['aiSubmittedAt']);
  if (submittedAt === null) return true;
  return (timeOrNull(draft['updatedAt']) ?? 0) - submittedAt >= SUBMIT_GRACE_MS;
}

function writingItems(): ContinueItem[] {
  const items: ContinueItem[] = [];
  for (const key of storageKeys(WRITING_DRAFT_PREFIX)) {
    const rest = key.slice(WRITING_DRAFT_PREFIX.length);
    const colon = rest.indexOf(':');
    const kind = rest.slice(0, colon);
    const groupId = rest.slice(colon + 1);
    // 結果頁修改自訂題目的暫存（custom-prompt-edit:…）不是作答草稿。
    if (colon < 0 || (kind !== 'translation' && kind !== 'essay')) continue;
    let draft: unknown = null;
    try {
      draft = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    } catch {
      continue;
    }
    if (!isRecord(draft) || !isUnfinishedWritingDraft(draft)) continue;
    const to = attemptPathOf(kind, groupId);
    if (!to) continue;
    items.push({
      key: `writing:${kind}:${groupId}`,
      kind: 'writing',
      title: `${groupLabel(groupId)} ${KIND_LABELS[kind]}`,
      detail: '寫作草稿',
      to,
      at: timeOrNull(draft['updatedAt']) ?? 0,
    });
  }
  return items;
}

function lessonItems(): ContinueItem[] {
  if (!lessonOpen()) return [];
  const track = readRecord('prefs', 'me')?.math_track;
  const last = allRecords()
    .filter((r) => r.kind === 'lesson' && r.data !== null && (r.data as TutorLesson).step !== 'done')
    .sort((a, b) => b.at - a.at)[0];
  const ref = last && parseTutorUnitKey(last.key);
  if (!last || !ref) return [];
  // 數A、數B 共用的單元存在 ma 底下：選數B 的不寫「數學A」。
  const label = ref.subject === 'ma' && track === 'mb' ? '數學' : TUTOR_SUBJECTS[ref.subject].label;
  return [{ key: `lesson:${last.key}`, kind: 'lesson', title: `${label}的單元課`, detail: `上次停在「${TUTOR_STEP_LABELS[(last.data as TutorLesson).step]}」`, to: lessonPath(ref.subject, ref.unit), at: last.at }];
}

const unitItems = (): ContinueItem[] => halfDone().map((h) => ({ key: `unit:${h.unitRef}`, kind: 'unit', title: h.name, detail: h.detail, to: h.to, at: h.at }));

/** 依最後更新時間新到舊，最多 limit 張。 */
export function collectContinueItems(now: number, limit = CONTINUE_LIMIT): ContinueItem[] {
  return [...examItems(), ...subjectItems(), ...mockItems(now), ...practiceItems(), ...writingItems(), ...lessonItems(), ...unitItems()].sort((a, b) => b.at - a.at || a.key.localeCompare(b.key)).slice(0, limit);
}
