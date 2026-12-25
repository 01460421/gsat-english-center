/**
 * 哪幾塊已經開放（docs/design/one-study.md §6.9、§8）。沒開的不放入口；直接打網址會看到「還沒開放」與回到單元的連結（ClosedPage.tsx）。
 * 單元頁、練習、今天的複習、考前重點沒有開關。
 *
 * 上線前自己看：在主控台執行 localStorage.setItem('gsat-tutor-preview', '1') 後重新整理，三塊在這台瀏覽器都打開（基礎能力已經開放）。
 */
import { foundationReady } from '../foundation/ready';

/** 上課、幫我挑、混合練習、聊天出題。 */
export const LESSON_OPEN: boolean = false;
/** 讀書計畫。 */
export const PLAN_OPEN: boolean = false;
/** 基礎能力。真的有發布的短課（features/foundation/ready.ts，建置時決定）才算開。 */
export const FOUNDATION_OPEN: boolean = true;

export const STUDY_PREVIEW_KEY = 'gsat-tutor-preview';
function previewing(): boolean {
  try {
    return localStorage.getItem(STUDY_PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
}
export const lessonOpen = (): boolean => LESSON_OPEN || previewing();
export const planOpen = (): boolean => PLAN_OPEN || previewing();
export const foundationOpen = (): boolean => (FOUNDATION_OPEN && foundationReady()) || previewing();
