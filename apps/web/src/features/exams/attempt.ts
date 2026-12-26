/**
 * 一次作答（attempt）的狀態與本機儲存。
 *
 * 為什麼存在 localStorage：登入與作答紀錄（D1）還沒做，但整份考卷要寫 80–100 分鐘，學生很可能中途關掉分頁或手機被系統回收，
 * 至少要能在同一台裝置「續作」。每份考卷一個鍵，內容只有作答與計時，幾 KB 而已。
 *
 * 為什麼用外部 store（useSyncExternalStore）而不是一個大的 useState：
 *   一份考卷 50–60 題，打字作答（中譯英、作文）每按一個鍵就更新一次。整份卷子放在同一個 state，
 *   每個鍵都會重繪全部題目與選文；外部 store 讓每一題只訂閱自己的答案，只有被改到的那一題重繪。
 *   計時器每秒更新也只動到計時器自己（見 ExamToolbar）。
 *
 * localStorage 在無痕模式、被封鎖的網站資料或某些內嵌瀏覽器裡會丟例外，讀寫一律包 try/catch：
 * 存不進去仍然可以作答，只是重新整理後無法續作。
 *
 * 同一份卷子可能開在兩個分頁：每個分頁各有一份記憶體裡的狀態，直接整筆寫回會蓋掉另一個分頁的作答與交卷。
 * 所以 localStorage 裡的那一筆才是準的：每次修改都先讀最新的一筆，把這次的修改套上去再寫回（AttemptStore.sync）；
 * 別的分頁寫入時（storage 事件）這個分頁的畫面跟著更新。英文、數學、社會、自然、國文都用這一個 store。
 */
import { forgetAttempts } from './redo/history';
import type { AnswerValue } from './scoring';

export type AttemptMode = 'practice' | 'exam';

export interface AttemptResult {
  /** 選擇題得分與滿分（交卷當下計算，列表頁顯示用，不必為了顯示分數再下載整份考卷）。 */
  earned: number;
  autoMax: number;
}

export interface AttemptState {
  /** 儲存格式版本；格式不相容時直接當成沒有紀錄。 */
  v: 1;
  examId: string;
  mode: AttemptMode;
  /** 依題目 label。 */
  answers: Readonly<Record<string, AnswerValue>>;
  /** 練習模式中已經看過答案的題目 label；看過的題目就鎖住，不能改答案。 */
  revealed: readonly string[];
  /** 考試模式的時間限制（秒）；練習模式是 null（不限時，只記錄用時）。 */
  timeLimitSec: number | null;
  /** 已用時間（秒）。只計算頁面開著的時間：關掉分頁再回來會接著算，不會把離開的時間算進去。 */
  elapsedSec: number;
  startedAt: string;
  updatedAt: string;
  submittedAt: string | null;
  submitReason: 'manual' | 'timeout' | null;
  result: AttemptResult | null;
}

const STORAGE_PREFIX = 'gsat-exam-attempt:v1:';

export function attemptStorageKey(examId: string): string {
  return `${STORAGE_PREFIX}${examId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * 檢查讀回來的資料。localStorage 是使用者可以改的、也可能是舊版程式寫的，
 * 形狀不對就整筆丟掉（回傳 null），而不是讓畫面在某一題拿到奇怪的值才出錯。
 */
export function parseAttempt(raw: unknown, examId: string): AttemptState | null {
  if (!isRecord(raw) || raw['v'] !== 1 || raw['examId'] !== examId) return null;
  const { mode, answers, revealed, timeLimitSec, elapsedSec, startedAt, updatedAt, submittedAt, submitReason, result } = raw;
  if (mode !== 'practice' && mode !== 'exam') return null;
  if (!isRecord(answers)) return null;
  const cleanAnswers: Record<string, AnswerValue> = {};
  for (const [label, value] of Object.entries(answers)) {
    if (isString(value)) cleanAnswers[label] = value;
    else if (Array.isArray(value) && value.every(isString)) cleanAnswers[label] = value;
    else return null;
  }
  if (!Array.isArray(revealed) || !revealed.every(isString)) return null;
  if (timeLimitSec !== null && !(isFiniteNumber(timeLimitSec) && timeLimitSec > 0)) return null;
  if (!isFiniteNumber(elapsedSec) || elapsedSec < 0) return null;
  if (!isString(startedAt) || !isString(updatedAt)) return null;
  if (submittedAt !== null && !isString(submittedAt)) return null;
  if (submitReason !== null && submitReason !== 'manual' && submitReason !== 'timeout') return null;
  let cleanResult: AttemptResult | null = null;
  if (result !== null) {
    if (!isRecord(result) || !isFiniteNumber(result['earned']) || !isFiniteNumber(result['autoMax'])) return null;
    cleanResult = { earned: result['earned'], autoMax: result['autoMax'] };
  }
  return {
    v: 1,
    examId,
    mode,
    answers: cleanAnswers,
    revealed,
    timeLimitSec,
    elapsedSec,
    startedAt,
    updatedAt,
    submittedAt,
    submitReason,
    result: cleanResult,
  };
}

/**
 * 作答狀態存到哪裡。預設是歷屆試題的 localStorage 鍵（gsat-exam-attempt:v1:{examId}）；
 * 模擬考用自己的鍵（features/mock/），同一份考卷在歷屆試題與模擬考的作答才不會互相覆蓋。
 * save 回傳是否成功（無痕模式、空間滿時 false）。
 * 有 key 與 load 時，AttemptStore 會和其他分頁同步（見檔頭）；模擬考有自己的多分頁規則（mock/session.ts，只有一個分頁能寫），不給。
 */
export interface AttemptPersistence {
  save(state: AttemptState): boolean;
  key?(examId: string): string;
  load?(examId: string): AttemptState | null;
}

/** 存在 localStorage 的一種作答紀錄（英文、數學、社會、自然、國文只有鍵不同）。讀寫失敗不丟例外，理由見檔頭。 */
export function localAttemptPersistence(key: (examId: string) => string): Required<AttemptPersistence> {
  return {
    key,
    load(examId) {
      try {
        const text = window.localStorage.getItem(key(examId));
        return text === null ? null : parseAttempt(JSON.parse(text), examId);
      } catch {
        return null;
      }
    },
    save(state) {
      try {
        window.localStorage.setItem(key(state.examId), JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export const examAttemptPersistence = localAttemptPersistence(attemptStorageKey);

export function loadAttempt(examId: string): AttemptState | null {
  return examAttemptPersistence.load(examId);
}

/** 存檔；存不進去（無痕模式、空間滿）回傳 false，呼叫端可以提示「無法續作」。 */
export function saveAttempt(state: AttemptState): boolean {
  return examAttemptPersistence.save(state);
}

/**
 * 清除一次作答，extra 是跟著清的其他鍵（自評）。shown 是畫面上那一次：
 * 別的分頁已經清除並重新開始時，儲存裡是另一次作答，不能刪，回傳 false；呼叫端接到那一次。
 * 清除的是交過卷的，較早的成績與「只重寫錯的題」也一起清；寫到一半的只清那一次。有沒有交卷看畫面上的（確認時就是這樣寫的），
 * 儲存裡的可能已經被別的分頁拿走。要留著成績的是「再寫一次」（redo/redo.ts）。
 */
export function clearStoredAttempt(persistence: Required<AttemptPersistence>, id: string, shown?: Pick<AttemptState, 'startedAt' | 'submittedAt'>, extra: readonly string[] = []): boolean {
  const stored = persistence.load(id);
  const other = shown !== undefined && stored !== null && stored.startedAt !== shown.startedAt;
  if ((shown && shown.submittedAt !== null) || (!other && stored && stored.submittedAt !== null)) forgetAttempts(id);
  if (other) return false;
  try {
    for (const key of [persistence.key(id), `gsat-attempt-retry:v1:${id}`, ...extra]) window.localStorage.removeItem(key);
  } catch {
    // 刪不掉也無妨：畫面已經回到開始畫面，下次開始作答會整筆覆寫。
  }
  return true;
}

export function clearAttempt(examId: string, shown?: Pick<AttemptState, 'startedAt' | 'submittedAt'>): boolean {
  return clearStoredAttempt(examAttemptPersistence, examId, shown);
}

export function createAttempt(examId: string, mode: AttemptMode, timeLimitSec: number | null, now = new Date()): AttemptState {
  const iso = now.toISOString();
  return {
    v: 1,
    examId,
    mode,
    answers: {},
    revealed: [],
    timeLimitSec: mode === 'exam' ? timeLimitSec : null,
    elapsedSec: 0,
    startedAt: iso,
    updatedAt: iso,
    submittedAt: null,
    submitReason: null,
    result: null,
  };
}

/** 空字串、空陣列（或全空的表格）視為清除，不留在紀錄裡，「已答題數」才會正確。 */
export function isEmptyAnswer(value: AnswerValue): boolean {
  if (typeof value === 'string') return value === '';
  return value.every((v) => v === '');
}

/** 已經動過：有作答、看過答案，或已交卷。 */
export function hasProgress(s: AttemptState): boolean {
  return s.submittedAt !== null || s.revealed.length > 0 || Object.keys(s.answers).length > 0;
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * 換成從儲存讀回來的狀態。內容沒變的部分沿用舊的物件，沒改到的題目才不會重繪；完全相同就回傳原本的狀態。
 * 同一次作答、還沒交卷時，用時取較大的：這裡的計時可能比那邊存的多。
 */
function adopt(prev: AttemptState, stored: AttemptState): AttemptState {
  const ahead = stored.startedAt === prev.startedAt && stored.submittedAt === null && prev.elapsedSec > stored.elapsedSec;
  const next = ahead ? { ...stored, elapsedSec: prev.elapsedSec } : stored;
  if (same(prev, next)) return prev;
  const answers = same(prev.answers, next.answers)
    ? prev.answers
    : Object.fromEntries(Object.entries(next.answers).map(([label, v]) => [label, same(prev.answers[label], v) ? (prev.answers[label] as AnswerValue) : v]));
  return { ...next, answers, revealed: same(prev.revealed, next.revealed) ? prev.revealed : next.revealed, result: same(prev.result, next.result) ? prev.result : next.result };
}

/**
 * 一次作答的 store：讀最新的紀錄 → 改值 → 寫 localStorage → 通知訂閱者，一次做完。
 * 鎖定規則也集中在這裡（交卷後全部鎖、練習模式看過答案的題目鎖），元件不必各自判斷能不能改。
 */
export class AttemptStore {
  private state: AttemptState;
  private readonly listeners = new Set<() => void>();
  private readonly persistence: AttemptPersistence;
  /** 最近一次存檔是否成功；false 時畫面提示「這台裝置無法儲存進度」。 */
  persisted: boolean;
  /** 這筆紀錄曾經在儲存裡。之後讀不到，就是在別的分頁清除了。 */
  private stored: boolean;
  /** 是在這個分頁交卷的（不是別的分頁交卷後同步過來）：交卷後只該做一次的事（記錯題）看這個。 */
  submittedHere = false;
  /**
   * 在這個分頁看了答案（新看的那幾題）或交卷（null）之後呼叫一次；別的分頁同步過來的不叫。
   * 歷屆題記到單元用（features/study/PastPaper.tsx）。
   */
  onGraded: ((seen: readonly string[] | null) => void) | null = null;

  /**
   * 用既有的狀態建立 store（例如從 localStorage 讀回來的紀錄）。建構時不寫入：
   * 續作時元件在 render 裡建立 store，render 不該有副作用；讀得到紀錄也就代表儲存可用。
   */
  constructor(initial: AttemptState, persisted = true, persistence: AttemptPersistence = examAttemptPersistence) {
    this.state = initial;
    this.persisted = persisted;
    this.persistence = persistence;
    this.stored = persisted && (persistence.load?.(initial.examId) ?? null) !== null;
  }

  /**
   * 開始新的一次作答並立刻存檔：還沒作答就重新整理，也能接回原本選的模式與計時。
   * 停在開始畫面時，別的分頁可能已經開始寫同一份：有寫過的就接續那一次，不蓋掉。
   */
  static start(examId: string, mode: AttemptMode, timeLimitSec: number | null, persistence: AttemptPersistence = examAttemptPersistence): AttemptStore {
    const other = persistence.load?.(examId) ?? null;
    if (other && hasProgress(other)) return new AttemptStore(other, true, persistence);
    const state = createAttempt(examId, mode, timeLimitSec);
    return new AttemptStore(state, persistence.save(state), persistence);
  }

  getState = (): AttemptState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    if (this.listeners.size === 0 && this.persistence.load) window.addEventListener('storage', this.onStorage);
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) window.removeEventListener('storage', this.onStorage);
    };
  };

  private readonly onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === this.persistence.key?.(this.state.examId)) this.sync();
  };

  /**
   * 讀儲存裡最新的一筆（別的分頁可能改過），回傳目前的狀態。
   *   存檔失敗過                    不讀：儲存裡的是舊的，這裡的內容才完整。
   *   讀不到                        別的分頁清除了：這裡的畫面留著，不替學生丟掉看得到的答案。
   *   這裡已經交卷、那邊是新的一次  正在看成績：不換掉。
   */
  sync(): AttemptState {
    const latest = this.latest();
    if (latest) {
      this.stored = true;
      const other = latest.startedAt !== this.state.startedAt;
      if (!(other && this.state.submittedAt !== null)) this.set(adopt(this.state, latest));
    }
    return this.state;
  }

  private latest(): AttemptState | null {
    return this.persisted ? (this.persistence.load?.(this.state.examId) ?? null) : null;
  }

  private set(next: AttemptState): void {
    if (next === this.state) return;
    this.state = next;
    this.notify();
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }

  /** 呼叫前要先 sync()，next 從最新的狀態改出來。 */
  private commit(next: AttemptState): void {
    this.state = next;
    this.persisted = this.persistence.save(next);
    if (this.persisted) this.stored = true;
    this.notify();
  }

  isLocked(label: string): boolean {
    const s = this.state;
    return s.submittedAt !== null || (s.mode === 'practice' && s.revealed.includes(label));
  }

  /** 設定一題的答案；null 或空值代表清除。被鎖住的題目直接忽略。 */
  setAnswer(label: string, value: AnswerValue | null): void {
    this.sync();
    if (this.isLocked(label)) return;
    const current = this.state.answers[label];
    if (value === null || isEmptyAnswer(value)) {
      if (current === undefined) return;
      const rest = { ...this.state.answers };
      delete rest[label];
      this.commit({ ...this.state, answers: rest, updatedAt: new Date().toISOString() });
      return;
    }
    if (current === value) return;
    this.commit({ ...this.state, answers: { ...this.state.answers, [label]: value }, updatedAt: new Date().toISOString() });
  }

  /** 練習模式：看答案（同時鎖住這些題目）。考試模式要交卷後才能看，這裡直接忽略。 */
  reveal(labels: readonly string[]): void {
    const s = this.sync();
    if (s.mode !== 'practice' || s.submittedAt !== null) return;
    const fresh = labels.filter((l) => !s.revealed.includes(l));
    if (fresh.length === 0) return;
    this.commit({ ...s, revealed: [...s.revealed, ...fresh], updatedAt: new Date().toISOString() });
    this.onGraded?.(fresh);
  }

  /** 練習模式：重做這幾題，清掉作答與看過答案的紀錄（依主題挑歷屆題）；其他題目不動。 */
  reset(labels: readonly string[]): void {
    const s = this.sync();
    if (s.mode !== 'practice' || s.submittedAt !== null) return;
    const drop = new Set(labels);
    const answers = Object.fromEntries(Object.entries(s.answers).filter(([l]) => !drop.has(l)));
    this.commit({ ...s, answers, revealed: s.revealed.filter((l) => !drop.has(l)), updatedAt: new Date().toISOString() });
  }

  /**
   * 記錄用時（計時器每秒呼叫）。用時只會變多：兩個分頁同時開著時各自計時，取大的，不重複寫。
   * attempt 是開始計時那一次作答的 startedAt：別的分頁已經清除重來時，舊的用時不能算進新的一次。
   */
  setElapsed(sec: number, attempt?: string): void {
    const s = this.sync();
    const next = Math.max(0, Math.floor(sec));
    if ((attempt !== undefined && s.startedAt !== attempt) || s.submittedAt !== null || next <= s.elapsedSec) return;
    // 紀錄已經清除：只更新畫面上的用時，不把清掉的作答寫回去。
    if (this.stored && this.persisted && this.persistence.load?.(s.examId) === null) this.set({ ...s, elapsedSec: next });
    else this.commit({ ...s, elapsedSec: next });
  }

  /** 交卷。計分要用接上另一個分頁之後的作答，所以歷屆試題傳函式進來算；只有一個分頁能寫的模擬考直接給分數。 */
  submit(reason: 'manual' | 'timeout', grade: AttemptResult | ((answers: AttemptState['answers']) => AttemptResult)): void {
    const s = this.sync();
    if (s.submittedAt !== null) return;
    const iso = new Date().toISOString();
    this.submittedHere = true;
    this.commit({ ...s, submittedAt: iso, submitReason: reason, result: typeof grade === 'function' ? grade(s.answers) : grade, updatedAt: iso });
    this.onGraded?.(null);
  }
}

/** 列表頁顯示的進度：作答中（已答幾題）或已交卷（得分）。 */
export type AttemptProgress =
  | { status: 'in_progress'; mode: AttemptMode; answered: number }
  | { status: 'submitted'; mode: AttemptMode; result: AttemptResult | null };

export function attemptProgress(examId: string): AttemptProgress | null {
  const state = loadAttempt(examId);
  if (!state) return null;
  if (state.submittedAt !== null) return { status: 'submitted', mode: state.mode, result: state.result };
  const answered = Object.values(state.answers).filter((v) => !isEmptyAnswer(v)).length;
  return { status: 'in_progress', mode: state.mode, answered };
}
