import { loadAttempt } from '../exams/attempt';
import { practiceAttemptIdForKey } from './practiceExam';

/**
 * 題組（uid@version）的作答紀錄最後一次作答的時間；沒有紀錄、或只是打開過一題都沒作答，回傳 null。
 * （作答頁的計時器每秒把用時寫進作答紀錄，紀錄存在不代表練過；updatedAt 只在作答、交卷時更新。）
 */
export function attemptActivity(key: string): string | null {
  const state = loadAttempt(practiceAttemptIdForKey(key));
  if (!state) return null;
  return state.submittedAt !== null || Object.keys(state.answers).length > 0 ? state.updatedAt : null;
}
