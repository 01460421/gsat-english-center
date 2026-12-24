/**
 * /writing/submissions/:id：一份寫作提交的進度與結果。負責：前端寫作 W2。
 *
 * 輪詢 GET /api/submissions/{id}（每 2 秒、最多 3 分鐘；之後每 15 秒並提示「可以先離開，完成後回來看」，lib/polling.ts），
 * 依狀態顯示：
 *   draft        還沒送出（照片已上傳就可以在這裡送出辨識）
 *   ocr_queued   AI 辨識中
 *   ocr_ready    逐行確認辨識文字（OcrConfirm）→ PUT /api/submissions/{id}/confirm
 *   confirmed    自評（不用 AI）→ POST /api/ai/essay-grade
 *   queued／grading  批改中
 *   graded       結果（TranslationResult／EssayResult），扣了幾點與剩餘點數
 *   failed       失敗原因（點數已全額退還）與重送
 * 所有 AI 產生的內容都標「AI 批改，僅供參考」。後端未開放（features.auth 為 false）時不打 API，只顯示說明；
 * 登入了但還沒完成首次同意（或條款改版）時先導到 /account/welcome，同意後回到這一頁。
 *
 * 本站仿真題（group_id 'ai.tr.xxxxxx@v'；docs/design/bank-writing.md §2.6）：標題是「本站仿真 中譯英」加主題，頂端放 AI 出題標示；
 * 題目先看 index.json 的版本：和提交相同才讀 prompts 檔（中文題目、段數要求），graded 後另有「本站參考」收合區（展開才讀 answers 檔）；
 * 新版已上架或已下架時不請求舊版的檔案（已經不存在），顯示說明，批改結果照常顯示。
 *
 * 自訂作文題目（group_id 'custom:essay@1'；docs/design/custom-essay.md §6.8）：標題「自訂題目 英文作文」，<title> 不含題目文字；
 * 題目來自 API 的 custom_prompt（不下載任何靜態檔），收在「你提供的題目」，可修改的狀態（draft／ocr_ready／confirmed／failed）
 * 可以就地修改題目（PUT { custom_prompt }）；AI 標示用不提考試機構名稱的版本；送批改前先用 essayGradableProblem 檢查作文；
 * 已批改時提醒題目由學生提供、離題時指向「修改題目後重新批改這篇」、參考改寫因長度上限被拿掉時說明。
 * 就地修改題目時：表單開著（還沒儲存）不能送批改；存檔失敗的原因顯示在「儲存題目」下方；還沒儲存的題目暫存在這台裝置
 * （切到別的 App、分頁被回收回來還在）。題目在顯示時被隱藏（D8 重查命中）的可修改提交：送批改停用，改提供「重新輸入題目」
 * （空白表單，PUT 整份取代；審查 correctness-2、ux-1、ux-9、ux-10、ux-13）。自訂題目批改關著（features.customEssay 不是 true）時，
 * 送批改、送辨識與修改題目都停用並說明「目前沒有開放」（按了也只會得到 503）。
 */
import {
  CUSTOM_ESSAY_NOT_CONFIGURED_MESSAGE,
  CUSTOM_PROMPT_UNAVAILABLE_TEXT,
  checkCustomPrompt,
  essayGradableProblem,
  isCustomEssayGroupId,
  parseBankGroupId,
  type CustomEssayPrompt,
  type EssayBody,
  type SubmissionDetail,
  type SubmissionStatus,
  type TranslationBody,
} from '@gsat/shared';
import { CirclePause, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { DataLoadError } from '../../data/client';
import { loginHref, needsOnboarding, useFeatures, useMe } from '../../lib/api';
import { welcomeHref } from '../account/ui';
import { APP_NAME } from '../../modules';
import { AiGroupBadge } from '../practice/components/AiGroupBadge';
import { displayTopic } from '../practice/labels';
import { BankAnswersPanel } from './bank/components/BankAnswersPanel';
import { CustomPromptForm, PROMPT_FIELD_INPUT } from './custom/CustomPromptForm';
import { CustomPromptView } from './custom/CustomPromptView';
import {
  customTaskText,
  emptyCustomPromptDraft,
  forgetCustomSubmission,
  promptDraftFrom,
  toCustomPromptDraft,
  toCustomPromptInput,
  type CustomPromptDraft,
} from './custom/drafts';
import { customErrorView, gradableMessage, isCustomTaskConflict, withSnapshot, type PromptFieldError } from './custom/errors';
import { bankVersionStatus, findBankEntry, loadBankPrompt, loadWritingBankIndex, type BankPromptFile, type WritingBankEntry } from './bank/data';
import { AiAccessNotice, QuotaSummary, taskPoints } from './components/AiAccessPanel';
import { EssayResult } from './components/EssayResult';
import { EssaySelfAssess } from './components/EssaySelfAssess';
import { OcrConfirm } from './components/OcrConfirm';
import { TranslationResult } from './components/TranslationResult';
import { AiNotice, BackLink, ConfirmButton, ErrorMessage, Loading, Notice, ReportAiContent, card, primaryButton, secondaryButton } from './components/ui';
import { AskAssistantButton } from '../assistant/components/AskAssistantButton';
import { findEssayPrompt, findTranslationSet, loadEssayIndex, loadTranslationIndex, parseGroupId, type EssayPrompt, type TranslationSet } from './data';
import { useAiAccess } from './lib/access';
import { clearDraft, completeEssayScores, isSelfDraft, loadDraft, ocrDraftKey, promptEditDraftKey, selfDraftKey, type SelfDraft } from './lib/drafts';
import { describeError, isQuotaError, refundReasonMessage, type ErrorView } from './lib/errors';
import { KIND_LABELS, STATUS_LABELS, attemptPathOf, formatUnixTime, groupLabel } from './lib/format';
import { useAutosave, useQuota, useSubmissionPoller } from './lib/hooks';
import { isPendingStatus } from './lib/polling';
import { saveSelfAssessment, startTask } from './lib/submit';
import { countEnglishWords, countParagraphs } from './lib/text';
import { useDescribeContext, useErrorView, useRefreshMeOnConsentError } from './lib/useErrorView';
import { deleteSubmission, getAiOp, updateSubmission, type AiTaskPath } from './lib/writingApi';
import { ExemplarsButton } from './exemplars/components/ExemplarsButton';
import { DisclosureChevron, disclosureSummaryCls, Disclosure } from '../../components/ui/Disclosure';
import { calloutCls } from '../../components/ui/Card';
import { btn } from '../../components/ui/buttons';

export default function SubmissionResultPage() {
  const { id = '' } = useParams();
  const features = useFeatures();
  const { me, loading } = useMe();
  const location = useLocation();
  return (
    <article className="max-w-4xl lg:max-w-none">
      <title>{`批改結果｜${APP_NAME}`}</title>
      <BackLink to="/writing">寫作練習</BackLink>
      {loading ? (
        <>
          <h1 className="sr-only">批改結果</h1>
          <Loading />
        </>
      ) : !features.auth ? (
        <>
          <h1 className="text-title lg:text-title-lg">批改結果</h1>
          <div className="mt-4">
            <AiAccessNotice access={{ state: 'off' }} />
          </div>
        </>
      ) : !me.user ? (
        <>
          <h1 className="text-title lg:text-title-lg">批改結果</h1>
          <div className="mt-4">
            <Notice>
              <p>
                批改紀錄只有本人看得到，請先
                <a href={loginHref(location.pathname)} className="mx-1 font-medium text-primary underline">
                  用 Google 登入
                </a>
                。
              </p>
            </Notice>
          </div>
        </>
      ) : needsOnboarding(me) ? (
        // 還沒同意（或條款改版）：後端會回 403 consent_required，先去同意，完成後回到這一頁。
        <Navigate to={welcomeHref(location.pathname)} replace />
      ) : (
        <SubmissionView key={id} id={id} />
      )}
    </article>
  );
}

function isTranslationBody(body: SubmissionDetail['body']): body is TranslationBody {
  return body !== null && 'items' in body && Array.isArray(body.items);
}

function isEssayBody(body: SubmissionDetail['body']): body is EssayBody {
  return body !== null && 'text' in body && typeof body.text === 'string';
}

/**
 * 本站仿真題的題目狀態：current＝版本是最新的（有 prompts 檔）；outdated＝新版已上架（或檔案剛好不存在：網站在這幾秒內更新）；
 * removed＝已下架；unavailable＝其他載入錯誤（不顯示題目，照常顯示結果）。
 */
type BankPromptState =
  | { status: 'loading' }
  | { status: 'current'; prompt: BankPromptFile; entry: WritingBankEntry }
  | { status: 'outdated'; entry: WritingBankEntry | null }
  | { status: 'removed' }
  | { status: 'unavailable' };

/** 本站仿真題：先讀 index 確認版本，版本相同才讀 prompts 檔（新版上架後舊版的檔案已不存在，請求只會得到 404）。 */
function useBankPromptFor(groupId: string | null): BankPromptState | null {
  const bank = groupId ? parseBankGroupId(groupId) : null;
  const key = bank ? `${bank.uid}@${bank.version}` : null;
  const [state, setState] = useState<{ key: string; value: BankPromptState } | null>(null);
  useEffect(() => {
    if (!key || !bank) return;
    let disposed = false;
    const done = (value: BankPromptState) => {
      if (!disposed) setState({ key, value });
    };
    const fail = (err: unknown, entry: WritingBankEntry | null) =>
      done(err instanceof DataLoadError && err.kind === 'not_found' ? { status: 'outdated', entry } : { status: 'unavailable' });
    loadWritingBankIndex().then((index) => {
      const status = bankVersionStatus(index, bank.uid, bank.version);
      const entry = findBankEntry(index, bank.uid);
      if (status === 'removed') return done({ status: 'removed' });
      if (status === 'outdated' || !entry) return done({ status: 'outdated', entry });
      return loadBankPrompt(bank.uid, bank.version).then(
        (prompt) => done({ status: 'current', prompt, entry }),
        (err: unknown) => fail(err, entry),
      );
    }, (err: unknown) => fail(err, null));
    return () => {
      disposed = true;
    };
    // bank 由 key 決定（同一個 key 就是同一個 uid＠version），所以只依 key 重跑。
  }, [key]);
  if (!key) return null;
  return state && state.key === key ? state.value : { status: 'loading' };
}

/** 依提交的題組載入題目（顯示中文題目用；失敗就不顯示，不影響結果）。 */
function usePromptFor(detail: SubmissionDetail | null): { translation: TranslationSet | null; essay: EssayPrompt | null } {
  const [state, setState] = useState<{ key: string; translation: TranslationSet | null; essay: EssayPrompt | null } | null>(null);
  const kind = detail?.kind ?? null;
  const examId = detail ? (parseGroupId(detail.group_id)?.examId ?? null) : null;
  const key = kind && examId ? `${kind}:${examId}` : null;
  useEffect(() => {
    if (!key || !kind || !examId) return;
    let disposed = false;
    const done = (translation: TranslationSet | null, essay: EssayPrompt | null) => {
      if (!disposed) setState({ key, translation, essay });
    };
    if (kind === 'translation') {
      loadTranslationIndex().then(
        (idx) => done(findTranslationSet(idx, examId) ?? null, null),
        () => done(null, null),
      );
    } else {
      loadEssayIndex().then(
        (idx) => done(null, findEssayPrompt(idx, examId) ?? null),
        () => done(null, null),
      );
    }
    return () => {
      disposed = true;
    };
  }, [key, kind, examId]);
  return state && state.key === key ? state : { translation: null, essay: null };
}

/** 結算後實扣的點數（GET /api/ai/ops/{op_id}）。 */
function useChargedPoints(opId: string | null, settled: boolean): number | null {
  const [points, setPoints] = useState<{ opId: string; value: number } | null>(null);
  useEffect(() => {
    if (!opId || !settled) return;
    const controller = new AbortController();
    getAiOp(opId, controller.signal).then(
      (op) => setPoints({ opId, value: op.points_charged ?? op.points_reserved }),
      () => {
        // 只是資訊，拿不到就不顯示
      },
    );
    return () => controller.abort();
  }, [opId, settled]);
  return points && points.opId === opId ? points.value : null;
}

/**
 * 辨識中／批改中。stopped：輪詢因為錯誤停下來了（登入過期、找不到…），不能再說「會自動更新」，
 * 錯誤訊息與「再試一次」顯示在上方。
 */
function Pending({ label, slow, stopped }: { label: string; slow: boolean; stopped: boolean }) {
  if (stopped) {
    return (
      <section className={`space-y-2 ${card}`}>
        <p className="flex items-center gap-2 text-section font-bold">
          <CirclePause aria-hidden="true" className="size-5 text-muted" />
          {label}
        </p>
        <p className="text-meta text-muted">自動更新已停止（原因見上方）。按「再試一次」或重新整理頁面，就能看到最新進度。</p>
      </section>
    );
  }
  return (
    <section className={calloutCls} aria-live="polite">
      <p className="flex items-center gap-2 text-section font-bold">
        <Loader2 aria-hidden="true" className="size-5 animate-spin text-primary motion-reduce:animate-none" />
        {label}
      </p>
      <p className="text-meta text-muted">通常 20–60 秒完成，這一頁會自動更新。</p>
      {slow && (
        <Notice>
          <p>
            <strong>比平常久一些，可以先離開，完成後回來看。</strong>這一頁改成每 15 秒更新一次；之後從「寫作練習」的「我的寫作紀錄」也能打開這份結果。
          </p>
        </Notice>
      )}
    </section>
  );
}

/** 自訂題目可以修改題目的狀態（和 Worker 的 EDITABLE 相同；已批改的另建一份）。 */
const CUSTOM_EDITABLE: readonly SubmissionStatus[] = ['draft', 'ocr_ready', 'confirmed', 'failed'];

export const CUSTOM_RESULT_NOTICE = '這是你提供的題目：AI 依你貼的題目判斷內容與切題，題目不完整時可能判斷不準。';
export const CUSTOM_OFF_TOPIC_NOTICE = '如果題目貼得不完整，AI 可能誤判離題。可以按「修改題目後重新批改這篇」補上完整題目再送一次';
export const CUSTOM_REWRITE_OMITTED = '這次的參考改寫超過長度上限，依本站規則不顯示。';
export const CUSTOM_REWRITE_TOO_DIFFERENT = '這次的參考改寫和你的作文差太多（比較像另寫一篇，不是修改），依本站規則不顯示。';
export const CUSTOM_PROMPT_MISSING = '找不到這份作答的題目。';
/** 題目表單開著（還沒儲存）時送批改按鈕停用的原因（審查 ux-1）。 */
export const CUSTOM_EDITING_BLOCKS_GRADE = '請先按「儲存題目」或「取消修改」再送出。';
/** 題目被隱藏（D8 重查命中）時送批改停用的原因（審查 correctness-2、ux-10）。 */
export const CUSTOM_HIDDEN_BLOCKS_GRADE = '這份作答的題目含有和官方評分說明相同的文字，已隱藏，不能用它批改。請在上方「你提供的題目」按「重新輸入題目」，儲存後再送出。';
/** 指紋檔暫時壞掉、題目暫時無法顯示時。 */
export const CUSTOM_UNAVAILABLE_BLOCKS_GRADE = '題目暫時無法顯示，請稍後重新整理頁面再送出。';

/**
 * 「你提供的題目」：唯讀顯示，可修改的狀態另有「修改題目」（就地修改，不離開結果頁、不丟辨識文字）。
 * 題目讀不到（舊版 Worker、資料異常）時說明，批改結果照常顯示。
 */
function CustomPromptSection({
  prompt,
  open,
  onToggle,
  editing,
  canEdit,
  canReenter,
  draft,
  onDraft,
  serverError,
  saveError,
  saving,
  onEdit,
  onSave,
  onCancel,
}: {
  prompt: CustomEssayPrompt | null | undefined;
  open: boolean;
  onToggle: (open: boolean) => void;
  editing: boolean;
  canEdit: boolean;
  /** 題目被隱藏（D8 重查命中）的可修改提交：可以重新輸入整份題目。 */
  canReenter: boolean;
  draft: CustomPromptDraft;
  onDraft: (d: CustomPromptDraft) => void;
  serverError: PromptFieldError | null;
  /** 存檔失敗（網路、409、503…）：顯示在「儲存題目」下方，不放到頁面最底下（審查 ux-9）。 */
  saveError: ErrorView | null;
  saving: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const check = useMemo(() => checkCustomPrompt(toCustomPromptInput(draft)), [draft]);
  if (!prompt) {
    return (
      <Notice>
        <p>{CUSTOM_PROMPT_MISSING}</p>
      </Notice>
    );
  }
  return (
    <details className="group border-t border-line pt-2" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary className={disclosureSummaryCls}>
        你提供的題目
        <DisclosureChevron />
      </summary>
      <div className="space-y-3 pt-1 pb-2">
        {editing ? (
          <CustomPromptForm value={draft} onChange={onDraft} check={check} serverError={serverError} confirmed={null} idPrefix="custom">
            {prompt.hidden && <p className="text-meta text-muted">原本的題目已隱藏，請重新輸入整份題目（只貼題目本身）。</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryButton} disabled={saving || !check.ok} onClick={onSave}>
                {saving ? '儲存中…' : '儲存題目'}
              </button>
              <button type="button" className={secondaryButton} disabled={saving} onClick={onCancel}>
                取消修改
              </button>
            </div>
            {saveError && <ErrorMessage view={saveError} />}
          </CustomPromptForm>
        ) : (
          <>
            <CustomPromptView prompt={prompt} />
            {canEdit && !prompt.hidden && (
              <button type="button" className={secondaryButton} onClick={onEdit}>
                修改題目
              </button>
            )}
            {canReenter && (
              <button type="button" className={secondaryButton} onClick={onEdit}>
                重新輸入題目
              </button>
            )}
          </>
        )}
      </div>
    </details>
  );
}

function SubmissionView({ id }: { id: string }) {
  const navigate = useNavigate();
  const { snapshot, restart, accept } = useSubmissionPoller(id);
  const { detail, phase, speed, error } = snapshot;
  const features = useFeatures();
  const access = useAiAccess();
  const { quota, refresh: refreshQuota } = useQuota(access.state === 'ready');
  const prompt = usePromptFor(detail);
  const bankPrompt = useBankPromptFor(detail?.group_id ?? null);
  const charged = useChargedPoints(detail?.op_id ?? null, detail?.status === 'graded');
  const errorContext = useDescribeContext();
  const errorView = useErrorView();
  const [actionError, setActionError] = useState<ErrorView | null>(null);
  const [busy, setBusy] = useState(false);
  // 手寫作文「已確認」那一步的自評：存在這台裝置，切到別的 App 或重新整理回來還在；送出批改後清掉。
  const selfKey = selfDraftKey(id);
  const [self, setSelf] = useState<SelfDraft>(() => loadDraft(selfKey, isSelfDraft) ?? { scores: null, checked: [] });
  const { discard: discardSelf } = useAutosave(selfKey, self);
  // 輪詢拿到 consent_required：重新讀 /api/me（需要同意時這一頁會自己導到歡迎頁）。
  useRefreshMeOnConsentError(error);
  // 自訂題目：「你提供的題目」收合區、就地修改題目的表單與伺服器回的題目錯誤（§6.8）。
  const location = useLocation();
  const [promptOpen, setPromptOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [promptDraft, setPromptDraft] = useState<CustomPromptDraft>(emptyCustomPromptDraft);
  const [promptError, setPromptError] = useState<PromptFieldError | null>(null);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [saveError, setSaveError] = useState<ErrorView | null>(null);
  const [promptNote, setPromptNote] = useState<string | null>(null);
  // 就地修改題目、還沒儲存的草稿：存在這台裝置（照表單的「拍照小技巧」切到相機 App、分頁被回收回來還在；審查 ux-13）。
  // 只在表單開著時存；儲存成功、取消、送出批改、刪除時清掉。
  const promptKey = promptEditDraftKey(id);
  const [restoredPrompt] = useState(() => toCustomPromptDraft(loadDraft(promptKey, (v: unknown): v is unknown => v !== null)));
  const { discard: discardPromptDraft } = useAutosave(promptKey, promptDraft, editingPrompt);
  const forgetPromptDraft = () => {
    discardPromptDraft();
    clearDraft(promptKey);
  };
  const restoreHandled = useRef(false);
  useEffect(() => {
    if (restoreHandled.current || !detail) return;
    restoreHandled.current = true;
    if (!restoredPrompt) return;
    const cp = isCustomEssayGroupId(detail.group_id) ? detail.custom_prompt : null;
    // 已經不能改（送出批改、已批改）或題目暫時無法顯示：這份暫存用不到了。
    if (!cp || (cp.hidden && cp.text === CUSTOM_PROMPT_UNAVAILABLE_TEXT) || !CUSTOM_EDITABLE.includes(detail.status)) {
      clearDraft(promptKey);
      return;
    }
    setPromptDraft(restoredPrompt);
    setEditingPrompt(true);
    setPromptOpen(true);
    // 只在第一次拿到這份提交時決定一次。
  }, [detail]);
  /** 展開「修改題目」後把焦點移到出問題的欄位（等表單畫出來）。 */
  const [promptFocus, setPromptFocus] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (!promptFocus) return;
    const el = document.getElementById(promptFocus.id);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
  }, [promptFocus]);

  // 剛批改完：更新剩餘點數。
  const status = detail?.status;
  useEffect(() => {
    if (status === 'graded' || status === 'failed') void refreshQuota();
  }, [status, refreshQuota]);

  if (phase === 'loading' || (!detail && phase !== 'error')) return <Loading>讀取中…</Loading>;
  if (!detail) {
    return (
      <>
        <h1 className="text-title lg:text-title-lg">批改結果</h1>
        <div className="mt-4 space-y-3">
          <ErrorMessage view={describeError(error, errorContext)} />
          <button type="button" className={secondaryButton} onClick={() => restart()}>
            再試一次
          </button>
        </div>
      </>
    );
  }

  const runTask = async (task: AiTaskPath, before?: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    setActionError(null);
    try {
      if (before) await before();
      // 自訂題目：題目剛被改過（rev 不符）或讀不到的 409 是「沒有送出」，交給 customErrorView 說明（審查 correctness-3）。
      await startTask(task, detail.id, isCustom ? { isFailure: isCustomTaskConflict } : {});
      after?.();
      if (isCustom) {
        setEditingPrompt(false);
        forgetPromptDraft();
      }
      restart();
    } catch (err) {
      const custom = isCustom ? customErrorView(err, { place: 'result', reloadHref: location.pathname }) : null;
      if (custom?.kind === 'prompt') {
        // 題目被擋下（規則或 D8 指紋更新過）：說明＋自動展開「修改題目」並標出位置（手寫稿不用重拍，P5）。
        openPromptEditor(custom.prompt);
        setActionError({ message: `${custom.view.message}請在上方「你提供的題目」修改後再送出。` });
      } else if (custom?.kind === 'essay') {
        setActionError(
          attemptPath
            ? { message: custom.view.message, action: { label: '回到作答頁修改作文', to: detail.input_mode === 'photo' ? `${attemptPath}&reuse=essay` : attemptPath } }
            : custom.view,
        );
      } else if (custom) {
        setActionError(custom.view);
      } else {
        const q = isQuotaError(err) ? await refreshQuota() : quota;
        setActionError(await errorView(err, { quota: q }));
      }
    } finally {
      setBusy(false);
    }
  };

  /** 確認文字後送批改：自評四項都評了才附上（失敗不擋批改）；送出成功後清掉這台裝置上的自評暫存。 */
  const submitEssayGrade = () => {
    const scores = completeEssayScores(self.scores);
    void runTask(
      'essay-grade',
      () => saveSelfAssessment(detail.id, scores ? { kind: 'essay', scores } : null).catch(() => undefined),
      () => {
        discardSelf();
        clearDraft(selfKey);
      },
    );
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteSubmission(detail.id);
      discardSelf();
      clearDraft(selfKey);
      clearDraft(ocrDraftKey(detail.id));
      forgetPromptDraft();
      // 自訂題目：這台裝置的作答頁草稿若是這一份（或題目就是這一份的題目），連題目一起清掉（安全審查 S15）；
      // 草稿已經換成別的題目時不動那個題目（審查 ux-2）。
      if (isCustom) forgetCustomSubmission(detail.id, detail.custom_prompt);
      navigate('/writing', { replace: true });
    } catch (err) {
      setActionError(await errorView(err));
      setBusy(false);
    }
  };

  const essayText = isEssayBody(detail.body) ? detail.body.text : '';
  const isBank = bankPrompt !== null;
  const isCustom = isCustomEssayGroupId(detail.group_id);
  // 已下架的本站題沒有作答頁可以回去。自訂題目帶 ?from={id}（作答頁從這一份帶回題目）。
  const attemptPath = bankPrompt?.status === 'removed' ? null : attemptPathOf(detail.kind, detail.group_id, detail.id);
  const customPrompt = isCustom ? detail.custom_prompt : null;
  // 自訂題目批改關著（評分對照達標之前，或只關自訂題，SETUP-KEYS §8.1）：送批改、送辨識、修改題目都會回 503，
  // 先停用並說明；結果與紀錄照常顯示（§5.3）。
  const customClosed = isCustom && features.customEssay !== true;
  const promptEditable =
    isCustom && !customClosed && CUSTOM_EDITABLE.includes(detail.status) && access.state === 'ready' && customPrompt !== null && customPrompt !== undefined;
  // 題目被隱藏：D8 重查命中（官方文字）或指紋檔暫時壞掉（暫時無法顯示）。前者可以重新輸入題目，後者只能稍後再試。
  const promptUnavailable = customPrompt?.hidden === true && customPrompt.text === CUSTOM_PROMPT_UNAVAILABLE_TEXT;
  const promptHiddenOfficial = customPrompt?.hidden === true && !promptUnavailable;
  const canEditPrompt = promptEditable && customPrompt?.hidden !== true;
  const canReenterPrompt = promptEditable && promptHiddenOfficial;
  /** 送批改（與送辨識）停用的原因：自訂題目批改關著、題目表單開著、題目被隱藏或暫時無法顯示。 */
  const promptBlocksGrade = !isCustom
    ? null
    : customClosed
      ? CUSTOM_ESSAY_NOT_CONFIGURED_MESSAGE
      : editingPrompt
      ? CUSTOM_EDITING_BLOCKS_GRADE
      : promptHiddenOfficial
        ? CUSTOM_HIDDEN_BLOCKS_GRADE
        : promptUnavailable
          ? CUSTOM_UNAVAILABLE_BLOCKS_GRADE
          : null;
  // 自訂題目的作文規則（送批改前先檢查；Worker 也會再查一次）。
  const customTask = customPrompt && !customPrompt.hidden ? customTaskText(customPrompt.text, customPrompt.figure_text) : '';
  const gradableHint = (text: string): string | null => {
    const reason = essayGradableProblem(text, customTask);
    return reason ? gradableMessage(reason, countEnglishWords(text)) : null;
  };
  const confirmedProblem = isCustom && detail.status === 'confirmed' ? gradableHint(essayText) : null;

  /**
   * 打開題目表單：一般是帶入目前的題目；題目被隱藏（D8 重查命中）時是空白表單，存檔時整份取代（伺服器照樣重查規則與 D8）。
   * 伺服器回的錯誤記下表單當時那一欄的內容（那一欄改了才不顯示）。
   */
  const openPromptEditor = (serverError: PromptFieldError | null = null) => {
    if (!customPrompt || promptUnavailable) return;
    const draft = editingPrompt ? promptDraft : customPrompt.hidden ? emptyCustomPromptDraft() : promptDraftFrom(customPrompt);
    if (!editingPrompt) setPromptDraft(draft);
    // 隱藏的題目看不到原文，標位置沒有意義：只說明原因。
    setPromptError(serverError && !customPrompt.hidden ? withSnapshot(serverError, draft) : null);
    setSaveError(null);
    setPromptNote(null);
    setEditingPrompt(true);
    setPromptOpen(true);
    const id = PROMPT_FIELD_INPUT[serverError?.field ?? 'text'];
    setPromptFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
  };

  const savePrompt = async () => {
    setSavingPrompt(true);
    setSaveError(null);
    try {
      const updated = await updateSubmission(detail.id, { custom_prompt: toCustomPromptInput(promptDraft) });
      accept(updated);
      setEditingPrompt(false);
      forgetPromptDraft();
      setPromptError(null);
      setPromptNote('已更新題目，可以再送出批改。');
    } catch (err) {
      // 規則不符：在那一欄下方說明並標出位置；其他原因（網路、409、503…）顯示在「儲存題目」下方（審查 ux-9）。
      const custom = customErrorView(err, { place: 'result', reloadHref: location.pathname });
      if (custom?.kind === 'prompt') setPromptError(withSnapshot(custom.prompt, promptDraft));
      else setSaveError(custom?.view ?? (await errorView(err)));
    } finally {
      setSavingPrompt(false);
    }
  };
  const bankCurrent = bankPrompt?.status === 'current' ? bankPrompt.prompt : null;
  const bankTopic = displayTopic(bankPrompt?.status === 'current' || bankPrompt?.status === 'outdated' ? (bankPrompt.entry?.topic ?? null) : null);
  const heading = `${groupLabel(detail.group_id)} ${KIND_LABELS[detail.kind]}${bankTopic ? `：${bankTopic}` : ''}`;
  // 中文題目：歷屆題用寫作索引，本站題用 prompts 檔（版本是最新的才有）。
  const translationStems = prompt.translation ?? (bankCurrent?.section_type === 'translation' ? bankCurrent : null);
  const essayStem = prompt.essay?.stem ?? (bankCurrent?.section_type === 'composition' ? bankCurrent.stem : null);
  const requiredParagraphs = isCustom
    ? (customPrompt?.paragraphs ?? null)
    : (prompt.essay?.paragraphs ?? (bankCurrent?.section_type === 'composition' ? bankCurrent.paragraphs : null));
  const isAiPage = detail.status !== 'draft' && detail.status !== 'self_graded';
  const stopped = phase === 'error';
  // 辨識或批改進行中不能刪（後端回 409）；看提交本身的狀態，不看輪詢有沒有在跑（輪詢可能因錯誤停了）。
  const canDelete = !isPendingStatus(detail.status);
  const gradeTask: AiTaskPath = detail.kind === 'translation' ? 'translation-grade' : 'essay-grade';
  const gradePoints = taskPoints(quota, detail.kind === 'translation' ? 'translation_grade' : 'essay_grade');
  const ocrFailed = detail.status === 'failed' && detail.kind === 'essay' && detail.input_mode === 'photo' && essayText.trim() === '';

  // 批改完成：先看分數，題目收在結果後面；其他狀態題目放在上面（修改題目的說明寫「請在上方…」）。
  const graded = detail.status === 'graded' && detail.grading !== null;
  const promptSections = (
    <>
      {isCustom && (
        <CustomPromptSection
          prompt={customPrompt}
          open={promptOpen}
          onToggle={setPromptOpen}
          editing={editingPrompt}
          canEdit={canEditPrompt}
          canReenter={canReenterPrompt}
          draft={promptDraft}
          onDraft={setPromptDraft}
          serverError={promptError}
          saveError={saveError}
          saving={savingPrompt}
          onEdit={() => openPromptEditor()}
          onSave={() => void savePrompt()}
          onCancel={() => {
            setEditingPrompt(false);
            setPromptError(null);
            setSaveError(null);
            forgetPromptDraft();
          }}
        />
      )}
      {essayStem && (
        <Disclosure summary="題目" className="border-t border-line pt-2">
          <p className="max-w-3xl pt-1 pb-2 whitespace-pre-line">{essayStem}</p>
        </Disclosure>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      <header>
        <title>{`${heading}｜批改結果｜${APP_NAME}`}</title>
        <h1 className="text-title lg:text-title-lg">{heading}</h1>
        <p className="mt-1 text-meta text-muted">
          {formatUnixTime(detail.created_at)}・{detail.input_mode === 'photo' ? '手寫拍照' : '打字'}・{STATUS_LABELS[detail.status]}
        </p>
        {isBank && <AiGroupBadge />}
      </header>

      {/* 批改完成後，這一行放在總分底下（同一塊只有一行 AI 標示）。 */}
      {isAiPage && !graded && <AiNotice generic={isCustom} />}
      {bankPrompt?.status === 'outdated' && (
        <Notice>
          <p>這題已更新成新版本，參考內容改看新版。</p>
          {attemptPath && (
            <Link to={attemptPath} className="mt-1 inline-flex min-h-11 items-center font-medium text-primary underline">
              看新版題目
            </Link>
          )}
        </Notice>
      )}
      {bankPrompt?.status === 'removed' && (
        <Notice>
          <p>這題已下架，本站參考內容不再提供。</p>
        </Notice>
      )}
      {!graded && promptSections}
      {promptNote && (
        <Notice role="status">
          <p>{promptNote}</p>
        </Notice>
      )}
      {error !== null && phase === 'polling' && (
        <Notice tone="warn" role="status">
          <p>連線不穩，正在重試…</p>
        </Notice>
      )}
      {stopped && (
        // 輪詢停了（登入過期、找不到這份作答、後端回「尚未開放」…）：畫面上的內容可能不是最新的，要說出來並給下一步。
        <div className="space-y-2">
          <ErrorMessage view={describeError(error, errorContext)} />
          <button type="button" className={secondaryButton} onClick={() => restart()}>
            再試一次
          </button>
        </div>
      )}

      {detail.status === 'draft' && (
        <section className={`space-y-3 ${card}`}>
          <p>這份作答還沒有送出批改。</p>
          {detail.input_mode === 'photo' && detail.photos.length > 0 && access.state === 'ready' ? (
            <>
              <button type="button" className={primaryButton} disabled={busy || promptBlocksGrade !== null} onClick={() => void runTask('essay-ocr')}>
                送出辨識（{taskPoints(quota, 'essay_ocr')} 點）
              </button>
              {promptBlocksGrade && <p className="text-meta text-muted">{promptBlocksGrade}</p>}
            </>
          ) : (
            attemptPath && (
              <Link to={attemptPath} className={primaryButton}>
                回到作答頁
              </Link>
            )
          )}
        </section>
      )}

      {detail.status === 'ocr_queued' && <Pending label="AI 正在辨識你的手寫字…" slow={speed === 'slow'} stopped={stopped} />}
      {(detail.status === 'queued' || detail.status === 'grading') && (
        <Pending label={detail.status === 'queued' ? '排隊等待批改…' : 'AI 批改中…'} slow={speed === 'slow'} stopped={stopped} />
      )}

      {detail.status === 'ocr_ready' && detail.ocr && (
        <OcrConfirm
          submission={detail}
          ocr={detail.ocr}
          onConfirmed={accept}
          requiredParagraphs={requiredParagraphs}
          errorContext={errorContext}
          {...(isCustom ? { gradableHint } : {})}
        />
      )}
      {detail.status === 'ocr_ready' && !detail.ocr && (
        <Notice tone="warn">
          <p>辨識結果讀取不到，請重新整理頁面。</p>
        </Notice>
      )}

      {detail.status === 'confirmed' && (
        <>
          <section aria-labelledby="confirmed-h" className={`space-y-2 ${card}`}>
            <h2 id="confirmed-h" className="text-section font-bold">
              已確認的作文
            </h2>
            <p lang="en" className="max-w-3xl font-exam text-lg leading-8 whitespace-pre-wrap break-words">
              {essayText}
            </p>
            <p className="text-meta tabular-nums text-muted">
              {detail.word_count ?? countEnglishWords(essayText)} 個單詞・{detail.paragraphs ?? countParagraphs(essayText, detail.input_mode === 'photo')} 段
            </p>
          </section>
          <EssaySelfAssess
            scores={self.scores}
            checked={self.checked}
            onScores={(scores) => setSelf((s) => ({ ...s, scores }))}
            onToggle={(cid) => setSelf((s) => ({ ...s, checked: s.checked.includes(cid) ? s.checked.filter((x) => x !== cid) : [...s.checked, cid] }))}
          />
          <section className={`space-y-3 ${card}`}>
            {access.state === 'ready' ? (
              <>
                <button
                  type="button"
                  className={primaryButton}
                  disabled={busy || confirmedProblem !== null || promptBlocksGrade !== null}
                  onClick={submitEssayGrade}
                >
                  {busy ? '送出中…' : `送出 AI 批改（${gradePoints} 點）`}
                </button>
                {promptBlocksGrade && <p className="text-meta text-muted">{promptBlocksGrade}</p>}
                {confirmedProblem && <p className="text-meta text-muted">{confirmedProblem}</p>}
                <QuotaSummary quota={quota} />
              </>
            ) : (
              <AiAccessNotice access={access} compact />
            )}
          </section>
        </>
      )}

      {detail.status === 'failed' && (
        <section className={`space-y-3 ${card}`}>
          <p className="font-semibold text-bad">
            {ocrFailed ? '辨識沒有完成' : '批改沒有完成'}：{refundReasonMessage(detail.failure)}。點數已全額退還。
          </p>
          {ocrFailed ? (
            <>
              <p className="text-meta text-muted">照片已刪除，請回到作答頁重新拍照上傳（光線充足、字跡清楚會比較好辨識）。</p>
              {attemptPath && (
                <Link to={attemptPath} className={primaryButton}>
                  回到作答頁
                </Link>
              )}
            </>
          ) : access.state === 'ready' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primaryButton} disabled={busy || promptBlocksGrade !== null} onClick={() => void runTask(gradeTask)}>
                  {busy ? '送出中…' : `重新送出批改（${gradePoints} 點）`}
                </button>
                {canEditPrompt && !editingPrompt && (
                  <button type="button" className={secondaryButton} disabled={busy} onClick={() => openPromptEditor()}>
                    修改題目
                  </button>
                )}
                {canReenterPrompt && !editingPrompt && (
                  <button type="button" className={secondaryButton} disabled={busy} onClick={() => openPromptEditor()}>
                    重新輸入題目
                  </button>
                )}
                {isCustom && attemptPath && (
                  <Link to={attemptPath} className={secondaryButton}>
                    回到作答頁
                  </Link>
                )}
              </div>
              {promptBlocksGrade && <p className="text-meta text-muted">{promptBlocksGrade}</p>}
            </div>
          ) : (
            <AiAccessNotice access={access} compact />
          )}
        </section>
      )}

      {detail.status === 'graded' && detail.grading && (
        <>
          {detail.grading.kind === 'translation' ? (
            <TranslationResult
              grading={detail.grading}
              body={isTranslationBody(detail.body) ? detail.body : null}
              set={translationStems}
              selfAssess={detail.self_assess}
            />
          ) : (
            <>
              {isCustom && detail.grading.off_topic && (
                <Notice tone="warn">
                  <p>
                    {CUSTOM_OFF_TOPIC_NOTICE}（{gradePoints} 點）。
                  </p>
                  {attemptPath && (
                    <Link to={`${attemptPath}&reuse=essay`} className="mt-1 inline-flex min-h-11 items-center font-medium text-primary underline">
                      修改題目後重新批改這篇
                    </Link>
                  )}
                </Notice>
              )}
              <EssayResult grading={detail.grading} text={essayText} selfAssess={detail.self_assess} generic={isCustom} />
              {isCustom && <p className="max-w-3xl text-meta text-muted">{CUSTOM_RESULT_NOTICE}</p>}
              {isCustom && detail.grading.rewrite_omitted && (
                <Notice>
                  <p>{detail.grading.rewrite_omitted === 'too_different' ? CUSTOM_REWRITE_TOO_DIFFERENT : CUSTOM_REWRITE_OMITTED}</p>
                </Notice>
              )}
            </>
          )}
          <div className="flex flex-wrap items-start gap-3 border-t border-line pt-6">
            {/* 學習助手（開關關著時 render null；docs/design/learning-assistant.md §1.4）：錯誤依類別歸納、逐句拆解、下次怎麼寫。 */}
            <AskAssistantButton ask={{ src: 'writing', sub: detail.id }} variant="primary" label="請學習助手解析這份批改" className="self-start" />
            {/* 作文範文（docs/design/model-essays.md §1.4）：次要樣式（主要按鈕是上面的學習助手）；帶 ?sub= 給「你的作文」欄。
                網站題目帶題組 id；自訂題的題目經 sessionStorage 交接（題目被隱藏時不出現）。開關關著時 render null。 */}
            {detail.kind === 'essay' &&
              (isCustom ? (
                customPrompt && !customPrompt.hidden ? <ExemplarsButton target={heading} customPrompt={customPrompt} sub={detail.id} /> : null
              ) : (
                <ExemplarsButton target={heading} group={detail.group_id} sub={detail.id} />
              ))}
            {attemptPath && (
              <Link to={attemptPath} className={btn('secondary', 'sm')}>
                {isCustom ? '用同一個題目再寫一次' : '回到題目再練一次'}
              </Link>
            )}
            {isCustom && attemptPath && (
              <Link to={`${attemptPath}&reuse=essay`} className={btn('secondary', 'sm')}>
                修改題目後重新批改這篇（{gradePoints} 點）
              </Link>
            )}
          </div>
          {bankCurrent && <BankAnswersPanel uid={bankCurrent.uid} version={bankCurrent.version} kind={detail.kind} />}
          {promptSections}
          <section aria-label="這次扣的點數" className="space-y-1 border-t border-line pt-4 text-muted">
            <p className="text-meta">
              {charged !== null ? (
                <>
                  這次批改扣 <strong className="text-fg tabular-nums">{charged}</strong> 點
                  {detail.input_mode === 'photo' ? `（照片辨識另計 ${taskPoints(quota, 'essay_ocr')} 點）` : ''}。
                </>
              ) : (
                <>這次批改依點數規則扣點（中譯英 {taskPoints(quota, 'translation_grade')} 點、作文 {taskPoints(quota, 'essay_grade')} 點）。</>
              )}
            </p>
            <QuotaSummary quota={quota} />
          </section>
          <ReportAiContent />
        </>
      )}

      {detail.status === 'graded' && !detail.grading && (
        <Notice tone="warn">
          <p>批改結果讀取不到，請重新整理頁面。</p>
        </Notice>
      )}

      {detail.status === 'self_graded' && (
        <section>
          <p>這份作答是自評，沒有使用 AI 批改。</p>
        </section>
      )}

      {actionError && <ErrorMessage view={actionError} />}

      {canDelete && (
        <div className="flex justify-end lg:-ml-[0.9375rem] lg:justify-start">
          <ConfirmButton triggerClassName={btn('danger-ghost', 'sm')} label="刪除這份紀錄" question="確定要刪除這份作答與批改結果嗎？刪除後無法復原。" confirmLabel="確定刪除" onConfirm={() => void remove()} disabled={busy} />
        </div>
      )}
    </div>
  );
}
