/** 單元複習底下每一頁的網址（docs/design/one-study.md §1.2）。全站的單元連結只從這裡來，不自己拼字串。 */
export const FOUNDATION_PATH = '/foundation';
export const REVIEW_PATH = '/review';
export const TODAY_PATH = '/review/today';
export const LAST_PATH = '/review/last';
export const PLAN_PATH = '/review/plan';
export const START_PATH = '/review/start';
export const MIXED_PATH = '/review/mixed';

/** 清單裡某一科。 */
export const subjectPath = (subject: string): string => `${REVIEW_PATH}?s=${subject}`;
/** 單元的家。subject 是學生看到的科目：數B 的共用單元寫 mb，紀錄仍然在 ma 底下。 */
export const unitPath = (subject: string, code: string): string => `${REVIEW_PATH}/${subject}/${code}`;
/** 上課；hard：只做難題。 */
export const lessonPath = (subject: string, code: string, mode?: 'hard'): string => `${unitPath(subject, code)}/lesson${mode ? `?mode=${mode}` : ''}`;
/** 練習、小測、重做錯題、寫一寫。query 不含問號。 */
export const practicePath = (subject: string, code: string, query = ''): string => `${unitPath(subject, code)}/practice${query && `?${query}`}`;
/** 只確認一個單元。ref 是紀錄的單元鍵（`ma/exp_log`）。 */
export const checkPath = (ref: string): string => `${TODAY_PATH}?unit=${ref}`;
export const startPath = (subject: string): string => `${START_PATH}?s=${subject}`;
