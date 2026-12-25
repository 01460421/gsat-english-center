/**
 * 設定的唯一讀取點：所有預設值集中在這裡（ARCHITECTURE §11 最後一段；避免 Sekai「wrangler.toml 與程式預設值不一致」）。
 *
 * 路由與業務邏輯一律呼叫 loadConfig(c.env)，不直接讀 c.env 的設定值。
 * 預設值與 wrangler.toml 的 [vars] 相同（§6.3「正式開放」的值）；wrangler.toml 是給站主看的「實際部署值」，
 * 這裡的預設值是 [vars] 漏設時的保險。兩邊一致由 test/skeleton.test.ts 檢查（例外：AI_CUSTOM_ESSAY、AI_ASSISTANT、
 * AI_ASSISTANT_PHOTO、AI_ESSAY_EXEMPLARS、AI_ASSISTANT_SUBJECTS、AI_ASSISTANT_SUBJECTS_PHOTO、AI_ZH_EXEMPLAR、AI_CHAT、AI_TUTOR、
 * TUTOR_SYNC、FOUNDATION_SYNC 這裡固定是 off，
 * 實際開關看 wrangler.toml）。
 *
 * 機密只回「有沒有設」與值本身（給需要的模組用），**絕不放進任何回應**；/api/features、/api/admin/health 只回布林。
 */
import type { Env } from './env';

/** effort 等級（ARCHITECTURE §6.2 第 3 條：每個任務明確設定，不靠模型預設）。 */
export const AI_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

/** 預設值（字串形式與 wrangler.toml 的 [vars] 對照）。 */
export const CONFIG_DEFAULTS = {
  PRIVACY_POLICY_VERSION: '2026-12-23',
  TERMS_VERSION: '2026-12-23',
  AI_CONSENT_VERSION: '2026-12-23',
  AI_MODEL_DEFAULT: 'claude-opus-5-5',
  AI_MODEL_SECOND_RATER: 'claude-opus-5-5',
  AI_EFFORT_GRADE: 'medium',
  AI_EFFORT_OCR: 'low',
  // 學習助手（docs/design/learning-assistant.md §4.14）：解析與報告 medium、追問 low。
  AI_EFFORT_ASSIST: 'medium',
  AI_EFFORT_CHAT: 'low',
  // 自訂作文題目的總開關：程式的預設固定是 off（[vars] 漏設時偏向關，S5）。實際開關是 wrangler.toml 的那一行，
  // 評分對照（docs/design/custom-essay.md §7.8）達標後只改那一行；這裡不跟著改（test/skeleton.test.ts）。
  AI_CUSTOM_ESSAY: 'off',
  // 學習助手與它的拍照問題目的開關：同上，程式的預設固定是 off（fail closed）；開放、緊急關閉都只改 wrangler.toml 那兩行。
  AI_ASSISTANT: 'off',
  AI_ASSISTANT_PHOTO: 'off',
  // 學習助手英文以外的科目（第一版只有國文；docs/design/assistant-subjects.md §7.5）與它們的拍照：同上，程式的預設固定是 off；
  // 開放、緊急關閉都只改 wrangler.toml 那兩行。國文拍照另外要 AI_ASSISTANT_PHOTO 也對這位使用者開放。
  AI_ASSISTANT_SUBJECTS: 'off',
  AI_ASSISTANT_SUBJECTS_PHOTO: 'off',
  // 作文範文（docs/design/model-essays.md §7.5）的開關：同上，程式的預設固定是 off（fail closed）；上線、緊急關閉都只改
  // wrangler.toml 那一行。effort 預設 medium（兩邊一致）。
  AI_ESSAY_EXEMPLARS: 'off',
  AI_EFFORT_EXEMPLARS: 'medium',
  // 學習助手的國寫範文（國寫範文設計 §7）：同上，程式的預設固定是 off（fail closed）；開放、只留給管理員、緊急關閉都只改
  // wrangler.toml 那一行。另外要國文（AI_ASSISTANT_SUBJECTS）也對這位使用者開放。
  AI_ZH_EXEMPLAR: 'off',
  // 國寫範文的 effort（2026-10-31 起自己一個設定，不再沿用解析的 AI_EFFORT_ASSIST）：high，讓模型先構思立意、取材與結構再寫
  // （站主試用後說範文沒有達到最高等級）。兩邊一致（skeleton.test.ts）；成本與點數見 tasks.ts 的 ZH_TASK_SIZES。
  AI_EFFORT_ZH_EXEMPLAR: 'high',
  // 學習聊天（docs/design/chat.md §0 第 6 點）的開關：同上，程式的預設固定是 off（fail closed）；和 AI_ASSISTANT 互不影響。
  // effort 用上面的 AI_EFFORT_CHAT。
  AI_CHAT: 'off',
  // AI 家教（docs/design/tutor.md §8、§9）：同上，程式的預設固定是 off（fail closed）。AI_TUTOR＝聊天讀得到單元題（另外要 AI_CHAT 對這位
  // 使用者開放）；TUTOR_SYNC＝家教進度可以存到帳號（和 AI 無關，只要登入）。
  AI_TUTOR: 'off',
  TUTOR_SYNC: 'off',
  // 基礎能力的進度存到帳號（docs/design/foundation.md §13.3）：同上，程式的預設固定是 off（fail closed）。和 AI 無關，只要登入。
  FOUNDATION_SYNC: 'off',
  AI_POINTS_USER_DAY: 30,
  AI_POINTS_USER_MONTH: 300,
  AI_POINTS_TRIAL_DAY: 10,
  AI_ESSAY_USER_DAY: 3,
  AI_CONCURRENT_USER: 2,
  AI_BUDGET_SITE_USD_DAY: 20,
  AI_BUDGET_SITE_USD_MONTH: 400,
  ANTHROPIC_ONLINE_SPEND_LIMIT_USD: 450,
  ANTHROPIC_PIPELINE_SPEND_LIMIT_USD: 0,
  ANTHROPIC_DEV_SPEND_LIMIT_USD: 50,
  ANTHROPIC_TIER_LIMIT_USD: 500,
} as const;

/** 官方端點（測試可用 env 覆寫）。 */
export const DEFAULT_ENDPOINTS = {
  googleAuthUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  googleTokenUrl: 'https://oauth2.googleapis.com/token',
  googleUserinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
  anthropicBaseUrl: 'https://api.anthropic.com',
} as const;

/**
 * 每點成本的最壞值（美元）：各任務「估計平均成本 ÷ 點數」的最大值，essay_grade 0.19 ÷ 7（ARCHITECTURE §6.1、§6.6）。
 * 換模型或調 effort 後依實測重算，改這裡。
 */
export const WORST_USD_PER_POINT = 0.19 / 7;

/**
 * 核准名額自動計算（ARCHITECTURE §6.6）：⌊站內月預算 ÷（每人每月點數上限 × 每點最壞美元）⌋。
 * 預設 ⌊400 ÷ (300 × 0.0271…)⌋ ＝ 49。分母為 0 或非正數時回 0（不核准任何人，fail closed）。
 */
export function autoApprovalCap(siteMonthUsd: number, pointsPerUserMonth: number, worstUsdPerPoint = WORST_USD_PER_POINT): number {
  const perUser = pointsPerUserMonth * worstUsdPerPoint;
  if (!(siteMonthUsd > 0) || !(perUser > 0)) return 0;
  return Math.floor(siteMonthUsd / perUser);
}

/**
 * 三態開關的模式（學習助手 docs/design/learning-assistant.md §4.14；作文範文 docs/design/model-essays.md §7.5）：off 關；
 * admin 只有管理員能用（緊急時在正式站查問題，公開的 /api/features 不透露）；on 開放給已核准的學生。
 */
export const FEATURE_MODES = ['off', 'admin', 'on'] as const;
export type FeatureMode = (typeof FEATURE_MODES)[number];
/** 舊名（學習助手先用這個名字；保留別名，既有的匯入不用改）。 */
export const ASSISTANT_MODES = FEATURE_MODES;
export type AssistantMode = FeatureMode;

/** 用三態開關的設定名稱。 */
export type FeatureModeName = 'AI_ASSISTANT' | 'AI_ASSISTANT_PHOTO' | 'AI_ESSAY_EXEMPLARS' | 'AI_ASSISTANT_SUBJECTS' | 'AI_ASSISTANT_SUBJECTS_PHOTO' | 'AI_ZH_EXEMPLAR' | 'AI_CHAT' | 'AI_TUTOR' | 'TUTOR_SYNC' | 'FOUNDATION_SYNC';

export interface AppConfig {
  urls: {
    /** 前端網址；未設定時為 null（登入流程視為 not_configured）。 */
    appOrigin: string | null;
    /** OAuth 回呼與 cookie 的基準；未設定時同 appOrigin。 */
    publicApiOrigin: string | null;
    /** 學習助手讀公開題目檔的來源（SITE_DATA_ORIGIN）；未設定時同 appOrigin。 */
    siteDataOrigin: string | null;
  };
  auth: {
    /** GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET、SESSION_SECRET、APP_ORIGIN 都有設。 */
    configured: boolean;
    googleClientId: string | null;
    googleClientSecret: string | null;
    sessionSecret: string | null;
    /** 小寫、去空白。 */
    adminEmail: string | null;
    ledgerSalt: string | null;
    endpoints: { googleAuthUrl: string; googleTokenUrl: string; googleUserinfoUrl: string };
  };
  consentVersions: { privacy: string; terms: string; ai: string };
  /** 家教進度存到帳號（TUTOR_SYNC；fail closed；docs/design/tutor.md §8）。關閉時不收新的進度；讀、刪除、匯出照常。和 ai 無關。 */
  tutorSync: FeatureMode;
  /** 基礎能力的進度存到帳號（FOUNDATION_SYNC；fail closed）。關閉時不收新的進度；讀、刪除、匯出照常。和 ai 無關。 */
  foundationSync: FeatureMode;
  ai: {
    /** auth.configured 且 ANTHROPIC_API_KEY、AI_QUEUE 都有。 */
    configured: boolean;
    apiKey: string | null;
    baseUrl: string;
    models: { default: string; secondRater: string };
    /** exemplars：作文範文（AI_EFFORT_EXEMPLARS，docs/design/model-essays.md §3.1）；zhExemplar：學習助手的國寫範文（AI_EFFORT_ZH_EXEMPLAR）。 */
    effort: { grade: AiEffort; ocr: AiEffort; assist: AiEffort; chat: AiEffort; exemplars: AiEffort; zhExemplar: AiEffort };
    /**
     * 英文作文自訂題目的總開關（AI_CUSTOM_ESSAY；fail closed，見 customEssaySwitch）。關閉時新的自訂題建立、修改題目、
     * 送辨識、送批改都回 503；已經排入 Queue 的照常完成，結果頁照常顯示。
     */
    customEssay: boolean;
    /**
     * 學習助手的總開關（AI_ASSISTANT；fail closed，見 assistantSwitch）。對某位使用者開不開由 features.ts 的
     * assistantAccess 判斷（admin 模式只有管理員）。關閉時新的建立、解析、追問、報告回 503；已經排入 Queue 的照常完成。
     */
    assistant: AssistantMode;
    /** 學習助手的拍照問題目（AI_ASSISTANT_PHOTO；規則同上）。另外要學習助手本身對這位使用者開放。 */
    assistantPhoto: AssistantMode;
    /**
     * 學習助手英文以外的科目（AI_ASSISTANT_SUBJECTS；第一版只有國文，docs/design/assistant-subjects.md §7.5）。規則同上
     * （fail closed）；對某位使用者開不開由 features.ts 的 assistantSubjectAccess 判斷，另外要學習助手本身對他開放。
     * 關閉時國文的建立、確認、解析、追問、轉錄回 503；已經排入 Queue 的照常完成；已有的國文案例照常可以看、評分、刪除。
     */
    assistantSubjects: FeatureMode;
    /** 英文以外科目的拍照（AI_ASSISTANT_SUBJECTS_PHOTO；規則同上）。另外要 AI_ASSISTANT_PHOTO 也對這位使用者開放。 */
    assistantSubjectsPhoto: FeatureMode;
    /**
     * 作文範文的總開關（AI_ESSAY_EXEMPLARS；fail closed，見 featureModeSwitch）。對某位使用者開不開由 features.ts 的
     * exemplarsAccess 判斷（admin 模式只有管理員）。關閉時新的產生回 503；已經排入 Queue 的照常完成；讀、評分、刪除照常。
     */
    essayExemplars: FeatureMode;
    /**
     * 學習助手的國寫範文（AI_ZH_EXEMPLAR；fail closed，見 featureModeSwitch；國寫範文設計 §7）。對某位使用者開不開由 features.ts 的
     * zhExemplarAccess 判斷（另外要國文對他開放）。關閉時新的範文回 503；已經排入 Queue 的照常完成；已有的範文照常可以看與刪除。
     */
    zhExemplar: FeatureMode;
    /**
     * 學習聊天（AI_CHAT；fail closed，見 featureModeSwitch；docs/design/chat.md §0）。對某位使用者開不開由 features.ts 的 chatAccess
     * 判斷。關閉時送出回 503；已經排入 Queue 的照常完成；讀與刪除照常。
     */
    chat: FeatureMode;
    /**
     * 聊天讀得到單元題（AI_TUTOR；fail closed；docs/design/tutor.md §9）。對某位使用者開不開由 features.ts 的 tutorAccess 判斷。
     * 關閉時 unit: 代號被拒、其他請求和沒有這個功能時相同；已經排隊的那一輪照送出時的版本處理。
     */
    tutor: FeatureMode;
    limits: {
      pointsUserDay: number;
      pointsUserMonth: number;
      pointsTrialDay: number;
      essayUserDay: number;
      concurrentUser: number;
    };
    budget: {
      siteUsdDay: number;
      siteUsdMonth: number;
      onlineSpendLimitUsd: number;
      pipelineSpendLimitUsd: number;
      devSpendLimitUsd: number;
      tierLimitUsd: number;
    };
    /** AI_APPROVAL_CAP 有設就用它，否則 autoApprovalCap()。 */
    approvalCap: number;
    approvalCapIsAuto: boolean;
  };
}

/** 空字串、只有空白都視為沒設（wrangler secret 刪不乾淨或 .dev.vars 留空行時常見）。 */
function str(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/** 解析非負數；格式不對就用預設值並寫 log（不讓一個打錯的變數把整支 Worker 弄壞）。 */
function num(name: string, value: string | undefined, fallback: number): number {
  const v = str(value);
  if (v === null) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) {
    console.warn(`設定 ${name}=${JSON.stringify(v)} 不是非負數，改用預設值 ${fallback}`);
    return fallback;
  }
  return n;
}

function effort(name: string, value: string | undefined, fallback: AiEffort): AiEffort {
  const v = str(value);
  if (v === null) return fallback;
  if ((AI_EFFORTS as readonly string[]).includes(v)) return v as AiEffort;
  console.warn(`設定 ${name}=${JSON.stringify(v)} 不是合法的 effort，改用預設值 ${fallback}`);
  return fallback;
}

/**
 * 自訂作文題目的總開關：沒設定（或只有空白）時用預設值；去掉頭尾空白、轉小寫後**等於 on 才開**，其他任何值
 * （off、false、0、打錯的字）一律當成關，不是 on／off 的另外寫 log。
 * 和 num()／effort()「不合法就用預設值」不同，是刻意的：這是唯一能「只關自訂題」的開關，打錯字時要偏向關
 * （docs/design/custom-essay.md §5.3，安全審查 S5）。
 */
export function customEssaySwitch(value: string | undefined, fallback: string = CONFIG_DEFAULTS.AI_CUSTOM_ESSAY): boolean {
  const v = (str(value) ?? fallback).toLowerCase();
  if (v === 'on') return true;
  if (v !== 'off') console.warn(`設定 AI_CUSTOM_ESSAY=${JSON.stringify(value)} 不是 on 或 off，當成關閉（off）`);
  return false;
}

/**
 * 三態開關（AI_ASSISTANT、AI_ASSISTANT_PHOTO、AI_ESSAY_EXEMPLARS、AI_ASSISTANT_SUBJECTS、AI_ASSISTANT_SUBJECTS_PHOTO、AI_ZH_EXEMPLAR、AI_CHAT、AI_TUTOR、TUTOR_SYNC、FOUNDATION_SYNC）：沒設定（或只有空白）時用預設值；去頭尾空白、轉小寫後只認
 * on、admin，其他任何值（off、true、打錯的字）一律當成關，不是 off 的另外寫 log。同 customEssaySwitch 的 fail closed：
 * 這是緊急關閉這些功能的唯一開關，打錯字時要偏向關。
 */
export function featureModeSwitch(name: FeatureModeName, value: string | undefined, fallback: string = CONFIG_DEFAULTS[name]): FeatureMode {
  const v = (str(value) ?? fallback).toLowerCase();
  if (v === 'on' || v === 'admin') return v;
  if (v !== 'off') console.warn(`設定 ${name}=${JSON.stringify(value)} 不是 on、admin 或 off，當成關閉（off）`);
  return 'off';
}

/** 學習助手的開關（舊名；規則同 featureModeSwitch）。 */
export function assistantSwitch(name: 'AI_ASSISTANT' | 'AI_ASSISTANT_PHOTO', value: string | undefined, fallback: string = CONFIG_DEFAULTS[name]): AssistantMode {
  return featureModeSwitch(name, value, fallback);
}

function origin(value: string | undefined): string | null {
  const v = str(value);
  return v ? v.replace(/\/+$/, '') : null;
}

/** 讀取設定。純函式、成本很低，每個請求呼叫一次即可（不做跨請求快取，env 在測試中會換）。 */
export function loadConfig(env: Env): AppConfig {
  const D = CONFIG_DEFAULTS;
  const appOrigin = origin(env.APP_ORIGIN);
  const publicApiOrigin = origin(env.PUBLIC_API_ORIGIN) ?? appOrigin;
  const siteDataOrigin = origin(env.SITE_DATA_ORIGIN) ?? appOrigin;
  const googleClientId = str(env.GOOGLE_CLIENT_ID);
  const googleClientSecret = str(env.GOOGLE_CLIENT_SECRET);
  const sessionSecret = str(env.SESSION_SECRET);
  const authConfigured = Boolean(googleClientId && googleClientSecret && sessionSecret && appOrigin);
  const apiKey = str(env.ANTHROPIC_API_KEY);

  const pointsUserMonth = num('AI_POINTS_USER_MONTH', env.AI_POINTS_USER_MONTH, D.AI_POINTS_USER_MONTH);
  const siteUsdMonth = num('AI_BUDGET_SITE_USD_MONTH', env.AI_BUDGET_SITE_USD_MONTH, D.AI_BUDGET_SITE_USD_MONTH);
  const capOverride = str(env.AI_APPROVAL_CAP);
  const approvalCap = capOverride === null ? autoApprovalCap(siteUsdMonth, pointsUserMonth) : Math.floor(num('AI_APPROVAL_CAP', capOverride, 0));

  return {
    urls: { appOrigin, publicApiOrigin, siteDataOrigin },
    auth: {
      configured: authConfigured,
      googleClientId,
      googleClientSecret,
      sessionSecret,
      adminEmail: str(env.ADMIN_EMAIL)?.toLowerCase() ?? null,
      ledgerSalt: str(env.LEDGER_SALT),
      endpoints: {
        googleAuthUrl: str(env.GOOGLE_OAUTH_AUTH_URL) ?? DEFAULT_ENDPOINTS.googleAuthUrl,
        googleTokenUrl: str(env.GOOGLE_TOKEN_URL) ?? DEFAULT_ENDPOINTS.googleTokenUrl,
        googleUserinfoUrl: str(env.GOOGLE_USERINFO_URL) ?? DEFAULT_ENDPOINTS.googleUserinfoUrl,
      },
    },
    consentVersions: {
      privacy: str(env.PRIVACY_POLICY_VERSION) ?? D.PRIVACY_POLICY_VERSION,
      terms: str(env.TERMS_VERSION) ?? D.TERMS_VERSION,
      ai: str(env.AI_CONSENT_VERSION) ?? D.AI_CONSENT_VERSION,
    },
    tutorSync: featureModeSwitch('TUTOR_SYNC', env.TUTOR_SYNC),
    foundationSync: featureModeSwitch('FOUNDATION_SYNC', env.FOUNDATION_SYNC),
    ai: {
      configured: authConfigured && apiKey !== null && env.AI_QUEUE !== undefined,
      apiKey,
      baseUrl: str(env.ANTHROPIC_BASE_URL) ?? DEFAULT_ENDPOINTS.anthropicBaseUrl,
      models: {
        default: str(env.AI_MODEL_DEFAULT) ?? D.AI_MODEL_DEFAULT,
        secondRater: str(env.AI_MODEL_SECOND_RATER) ?? D.AI_MODEL_SECOND_RATER,
      },
      effort: {
        grade: effort('AI_EFFORT_GRADE', env.AI_EFFORT_GRADE, D.AI_EFFORT_GRADE),
        ocr: effort('AI_EFFORT_OCR', env.AI_EFFORT_OCR, D.AI_EFFORT_OCR),
        assist: effort('AI_EFFORT_ASSIST', env.AI_EFFORT_ASSIST, D.AI_EFFORT_ASSIST),
        chat: effort('AI_EFFORT_CHAT', env.AI_EFFORT_CHAT, D.AI_EFFORT_CHAT),
        exemplars: effort('AI_EFFORT_EXEMPLARS', env.AI_EFFORT_EXEMPLARS, D.AI_EFFORT_EXEMPLARS),
        zhExemplar: effort('AI_EFFORT_ZH_EXEMPLAR', env.AI_EFFORT_ZH_EXEMPLAR, D.AI_EFFORT_ZH_EXEMPLAR),
      },
      customEssay: customEssaySwitch(env.AI_CUSTOM_ESSAY),
      assistant: featureModeSwitch('AI_ASSISTANT', env.AI_ASSISTANT),
      assistantPhoto: featureModeSwitch('AI_ASSISTANT_PHOTO', env.AI_ASSISTANT_PHOTO),
      assistantSubjects: featureModeSwitch('AI_ASSISTANT_SUBJECTS', env.AI_ASSISTANT_SUBJECTS),
      assistantSubjectsPhoto: featureModeSwitch('AI_ASSISTANT_SUBJECTS_PHOTO', env.AI_ASSISTANT_SUBJECTS_PHOTO),
      essayExemplars: featureModeSwitch('AI_ESSAY_EXEMPLARS', env.AI_ESSAY_EXEMPLARS),
      zhExemplar: featureModeSwitch('AI_ZH_EXEMPLAR', env.AI_ZH_EXEMPLAR),
      chat: featureModeSwitch('AI_CHAT', env.AI_CHAT),
      tutor: featureModeSwitch('AI_TUTOR', env.AI_TUTOR),
      limits: {
        pointsUserDay: num('AI_POINTS_USER_DAY', env.AI_POINTS_USER_DAY, D.AI_POINTS_USER_DAY),
        pointsUserMonth,
        pointsTrialDay: num('AI_POINTS_TRIAL_DAY', env.AI_POINTS_TRIAL_DAY, D.AI_POINTS_TRIAL_DAY),
        essayUserDay: num('AI_ESSAY_USER_DAY', env.AI_ESSAY_USER_DAY, D.AI_ESSAY_USER_DAY),
        concurrentUser: num('AI_CONCURRENT_USER', env.AI_CONCURRENT_USER, D.AI_CONCURRENT_USER),
      },
      budget: {
        siteUsdDay: num('AI_BUDGET_SITE_USD_DAY', env.AI_BUDGET_SITE_USD_DAY, D.AI_BUDGET_SITE_USD_DAY),
        siteUsdMonth,
        onlineSpendLimitUsd: num('ANTHROPIC_ONLINE_SPEND_LIMIT_USD', env.ANTHROPIC_ONLINE_SPEND_LIMIT_USD, D.ANTHROPIC_ONLINE_SPEND_LIMIT_USD),
        pipelineSpendLimitUsd: num('ANTHROPIC_PIPELINE_SPEND_LIMIT_USD', env.ANTHROPIC_PIPELINE_SPEND_LIMIT_USD, D.ANTHROPIC_PIPELINE_SPEND_LIMIT_USD),
        devSpendLimitUsd: num('ANTHROPIC_DEV_SPEND_LIMIT_USD', env.ANTHROPIC_DEV_SPEND_LIMIT_USD, D.ANTHROPIC_DEV_SPEND_LIMIT_USD),
        tierLimitUsd: num('ANTHROPIC_TIER_LIMIT_USD', env.ANTHROPIC_TIER_LIMIT_USD, D.ANTHROPIC_TIER_LIMIT_USD),
      },
      approvalCap,
      approvalCapIsAuto: capOverride === null,
    },
  };
}

/** §6.3 啟動檢查的一條（型別與 @gsat/shared 的 StartupCheck 相同）。 */
export interface StartupCheckResult {
  id: 'site_vs_online' | 'workspaces_vs_tier' | 'daily_vs_monthly';
  ok: boolean;
  detail: string;
  severity: 'error' | 'warn';
}

/**
 * ARCHITECTURE §6.3 的三層大小關係（/api/admin/health 每次呼叫時算；error 級不成立時拒絕新的 AI 核准）：
 *   1. 站內月預算＋日預算 ≤ online workspace 上限（台灣月與 UTC 月的時差多一天日預算）
 *   2. online＋pipeline＋dev workspace 上限 ≤ 用量級距上限
 *   3. 日預算 × 31 ≥ 月預算 × 0.5（只是提醒）
 */
export function startupChecks(config: AppConfig): StartupCheckResult[] {
  const b = config.ai.budget;
  const c1 = b.siteUsdMonth + b.siteUsdDay;
  const c2 = b.onlineSpendLimitUsd + b.pipelineSpendLimitUsd + b.devSpendLimitUsd;
  return [
    {
      id: 'site_vs_online',
      ok: c1 <= b.onlineSpendLimitUsd,
      detail: `站內月預算 ${b.siteUsdMonth}＋日預算 ${b.siteUsdDay}＝${c1} ≤ online 上限 ${b.onlineSpendLimitUsd}`,
      severity: 'error',
    },
    {
      id: 'workspaces_vs_tier',
      ok: c2 <= b.tierLimitUsd,
      detail: `online ${b.onlineSpendLimitUsd}＋pipeline ${b.pipelineSpendLimitUsd}＋dev ${b.devSpendLimitUsd}＝${c2} ≤ 級距上限 ${b.tierLimitUsd}`,
      severity: 'error',
    },
    {
      id: 'daily_vs_monthly',
      ok: b.siteUsdDay * 31 >= b.siteUsdMonth * 0.5,
      detail: `日預算 ${b.siteUsdDay} × 31 ≥ 月預算 ${b.siteUsdMonth} × 0.5`,
      severity: 'warn',
    },
  ];
}
