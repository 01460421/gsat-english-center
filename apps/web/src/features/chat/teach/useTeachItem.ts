/**
 * 依題目代號載入一題：歷屆試題用 data/exams.ts、題庫用 data/bank.ts 的載入函式（同一份檔案只下載一次），
 * 出版社題組再查來源登記（data/sources.ts）。結果是「可以顯示」「不能顯示」（下架、授權結束）或「載入失敗」（可以再試）。
 */
import { DEFAULT_SOURCE_REGISTRY, TIER_LABELS, type TeachRef, type TeachSection, type Tier } from '@gsat/shared';
import { useCallback, useEffect, useState } from 'react';
import { loadPracticeGroup, type ExplanationItem, type PracticeGroupFile } from '../../../data/bank';
import { DataLoadError, dataErrorMessage, forgetFailedLoads } from '../../../data/client';
import { SECTION_TYPE_LABELS, examShortName, loadExam, type ChoiceQuestion, type QuestionGroup } from '../../../data/exams';
import { groupSourceStatus, loadSourceRegistry } from '../../../data/sources';
import { groupErratum, questionErratum } from '../../exams/labels';
import { PUBLISHER_SOURCE_ENDED } from '../../practice/labels';
import { findBankQuestion, findExamQuestion, parseTeachRef } from './teachRefs';

export interface TeachItem {
  ref: TeachRef;
  section: TeachSection;
  /** 「115 學測・詞彙題・第 3 題」「本站題庫・綜合測驗（進階）・第 2 題」。 */
  origin: string;
  group: QuestionGroup;
  question: ChoiceQuestion;
  /** 題庫的難度；歷屆是 null。 */
  tier: Tier | null;
  /** 題庫的題組檔（出處、AI 聲明用）；歷屆是 null。 */
  file: PracticeGroupFile | null;
  /** 本站的解析（題庫才有）。 */
  explanation: ExplanationItem | null;
  /** 全國答對率（0–1）；只有歷屆試題有。 */
  nationalRate: number | null;
  /** 原卷勘誤（題目或選文）。 */
  errata: string[];
  /** 授權允不允許把這一題送給 AI（出版社題組看 ai_assist）。 */
  aiAllowed: boolean;
}

export type TeachItemState =
  | { status: 'loading' }
  | { status: 'ready'; item: TeachItem }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string };

export const TEACH_GONE_TEXT = '這一題已經下架或找不到了，不影響對話內容。';
/** 來源登記檔讀不到：不能確認授權就不顯示題目；登記檔的預設值會留在快取，要重新整理才會再抓。 */
export const TEACH_LICENSE_UNKNOWN_TEXT = '目前無法確認這一題的授權狀態，請重新整理頁面。';

const GONE: TeachItemState = { status: 'unavailable', message: TEACH_GONE_TEXT };

async function load(ref: TeachRef): Promise<TeachItemState> {
  const parsed = parseTeachRef(ref);
  if (!parsed) return GONE;
  if (parsed.kind === 'exam') {
    const exam = await loadExam(parsed.examId);
    const found = findExamQuestion(exam, parsed.no);
    if (!found) return GONE;
    const { section, group, question } = found;
    return {
      status: 'ready',
      item: {
        ref,
        ...found,
        origin: `${examShortName(exam)}・${SECTION_TYPE_LABELS[section]}・第 ${question.label} 題`,
        tier: null,
        file: null,
        explanation: null,
        nationalRate: question.stats?.correct_rate ?? null,
        errata: [questionErratum(exam.id, question.label), groupErratum(exam.id, group.id)].filter((t): t is string => t !== null),
        aiAllowed: true,
      },
    };
  }
  const file = await loadPracticeGroup(parsed.uid, parsed.version);
  let aiAllowed = true;
  if (file.source) {
    const registry = await loadSourceRegistry();
    if (registry === DEFAULT_SOURCE_REGISTRY) return { status: 'unavailable', message: TEACH_LICENSE_UNKNOWN_TEXT };
    if (groupSourceStatus(registry, file) !== 'ok') return { status: 'unavailable', message: PUBLISHER_SOURCE_ENDED };
    aiAllowed = groupSourceStatus(registry, file, ['web', 'ai_assist']) === 'ok';
  }
  const found = findBankQuestion(file, parsed.no);
  if (!found) return GONE;
  // 書名在下一行的出處句裡，這裡只放短名。
  const name = file.source ? file.source.label_zh : '本站題庫';
  return {
    status: 'ready',
    item: {
      ref,
      ...found,
      origin: `${name}・${SECTION_TYPE_LABELS[found.section]}（${TIER_LABELS[file.tier]}）・第 ${found.question.label} 題`,
      tier: file.tier,
      file,
      explanation: file.annotations.explanations.items[found.question.label] ?? null,
      nationalRate: null,
      errata: [],
      aiAllowed,
    },
  };
}

const LOADING: TeachItemState = { status: 'loading' };

/** enabled 是 false（還沒捲到附近）、或沒有題目時不下載。 */
export function useTeachItem(ref: TeachRef | null, enabled: boolean): { state: TeachItemState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ ref: TeachRef; attempt: number; state: TeachItemState } | null>(null);
  useEffect(() => {
    if (!enabled || ref === null) return;
    let alive = true;
    void load(ref)
      .catch((error: unknown): TeachItemState =>
        error instanceof DataLoadError && error.kind === 'not_found' ? GONE : { status: 'error', message: dataErrorMessage(error) },
      )
      .then((state) => {
        if (alive) setResult({ ref, attempt, state });
      });
    return () => {
      alive = false;
    };
  }, [ref, enabled, attempt]);
  const retry = useCallback(() => {
    forgetFailedLoads();
    setAttempt((n) => n + 1);
  }, []);
  return { state: result && result.ref === ref && result.attempt === attempt ? result.state : LOADING, retry };
}
