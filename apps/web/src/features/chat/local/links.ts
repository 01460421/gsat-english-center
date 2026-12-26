/**
 * 第一層能指路的頁面：AI 能選的那一份，加上單元複習那幾頁與國文專區。後面這幾個不可以加進 CHAT_LINKS：那一份會寫進付費聊天的提示
 * （docs/design/one-study.md §4.6）。還沒開放的頁由 feature.ts 擋。
 */
import { CHAT_LINKS, type ChatLinkCode } from '@gsat/shared';
import { FOUNDATION_PATH, PLAN_PATH, REVIEW_PATH, subjectPath, TODAY_PATH } from '../../tutor/paths';

/** 一科的單元清單：「哪裡可以練物理」除了歷屆題也給這個。 */
export type UnitListCode = `units_${'ma' | 'zh' | 'so' | 'ns' | 'ph' | 'ch' | 'bi'}`;
export type LocalLinkCode = ChatLinkCode | 'review' | 'review_today' | 'study_plan' | 'foundation' | 'zh_library' | UnitListCode;

export const LOCAL_LINKS: Record<LocalLinkCode, { path: string; label: string }> = {
  ...CHAT_LINKS,
  // 頁面改名了；提示裡的名稱不動，只換畫面上的。
  math_units: { ...CHAT_LINKS.math_units, label: '依主題練數學' },
  review: { path: REVIEW_PATH, label: '單元複習' },
  review_today: { path: TODAY_PATH, label: '做今天的複習' },
  study_plan: { path: PLAN_PATH, label: '排讀書計畫' },
  units_ma: { path: subjectPath('ma'), label: '數學單元複習' },
  units_zh: { path: subjectPath('zh'), label: '國文單元複習' },
  units_so: { path: subjectPath('so'), label: '社會單元複習' },
  units_ns: { path: subjectPath('ns'), label: '自然單元複習' },
  units_ph: { path: subjectPath('ph'), label: '物理單元複習' },
  units_ch: { path: subjectPath('ch'), label: '化學單元複習' },
  units_bi: { path: subjectPath('bi'), label: '生物單元複習' },
  foundation: { path: FOUNDATION_PATH, label: '補基礎能力' },
  zh_library: { path: '/zh', label: '國文專區' },
};
