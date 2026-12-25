/**
 * /writing/essay/:examId：英文作文作答。負責：前端寫作 W2。
 *
 * 題目＋兩種作答方式：
 *   (a) 打字：即時字數（英文單詞）與段數；少於 120 提醒；超過 600 單詞或 4,000 字元不能送 AI。
 *       AI 批改：POST /api/submissions（或 PUT 沿用草稿）→（自評）→ POST /api/ai/essay-grade → /writing/submissions/:id。
 *   (b) 拍照（AI 已核准且 features.ocr）：最多 2 張，前端縮圖後預覽 → 逐張 POST /api/submissions/{id}/photos?ord=1|2
 *       → POST /api/ai/essay-ocr → 導到 /writing/submissions/:id（輪詢、確認辨識文字、送批改都在那一頁，離開再回來可以接續）。
 * 草稿（文字、自評、檢核清單）自動存在這台裝置；照片不存。送出前可以先自評（不用 AI）。
 * 作文範文（docs/design/model-essays.md §1.4）：題目下方「看這題的三個層級範文」（次要樣式、一直出現、只建議先寫；開關關著時不出現）。
 */
import { type EssayBody, type SelfAssessment } from '@gsat/shared';
import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { dataErrorMessage } from '../../data/client';
import { useIsDesktop } from '../../lib/media';
import { APP_NAME } from '../../modules';
import { AiAccessNotice, QuotaSummary, taskPoints } from './components/AiAccessPanel';
import { EssayPromptView } from './components/EssayPromptView';
import { EssaySelfAssess } from './components/EssaySelfAssess';
import { PhotoPicker, type PickedPhoto } from './components/PhotoPicker';
import { PromptNotFound, SourceNote } from './components/SourceNote';
import { SubmitConfirm, essaySubmitWarnings, useSubmitGuard } from './components/SubmitGuard';
import { AiNotice, BackLink, ConfirmButton, DataError, ErrorMessage, Loading, Notice, englishInputProps, primaryButton, secondaryButton, textInput } from './components/ui';
import { findEssayPrompt, groupIdOf, loadEssayIndex, type EssayPrompt } from './data';
import { useAiAccess } from './lib/access';
import { clearDraft, completeEssayScores, draftKey, isEssayDraft, loadDraft, saveDraft, type EssayDraft } from './lib/drafts';
import { isQuotaError, type ErrorView } from './lib/errors';
import { examRefLabel } from './lib/format';
import { useAutosave, useQuota, useRevealOnOpen, useStaticData } from './lib/hooks';
import { listOriginBack } from './lib/listOrigin';
import { photoQualityIssue } from './lib/photo';
import { AlreadySubmittedError, saveSelfAssessment, startTask, upsertSubmission } from './lib/submit';
import { checkEssayLength } from './lib/text';
import { useErrorView } from './lib/useErrorView';
import { HandoffApplied, HandoffOffer } from '../assistant/components/MockWritingHandoff';
import { useWritingHandoff } from '../assistant/lib/handoff';
import { deletePhotos, uploadPhoto } from './lib/writingApi';
import { ExemplarsButton } from './exemplars/components/ExemplarsButton';
import { segmentCls, segmentedTrackCls } from '../../components/ui/Tabs';
import { Badge } from '../../components/ui/Badge';
import { btn } from '../../components/ui/buttons';
import { PhotoPrivacy } from './components/PhotoPrivacy';

export default function EssayAttemptPage() {
  const { examId = '' } = useParams();
  const data = useStaticData(loadEssayIndex);
  const prompt = data.status === 'ready' ? findEssayPrompt(data.value, examId) : undefined;
  // 從英文作文題型頁（/composition）的列表點進來的，返回那一頁。
  const back = listOriginBack(useLocation().state, { to: '/writing/essay', label: '英文作文題目' });
  return (
    <article className="max-w-4xl lg:max-w-none">
      <BackLink to={back.to}>{back.label}</BackLink>
      {data.status === 'loading' && (
        <>
          <title>{`英文作文作答｜${APP_NAME}`}</title>
          <h1 className="sr-only">英文作文作答</h1>
          <div className="min-h-dvh"><Loading>題目載入中…</Loading></div>
        </>
      )}
      {data.status === 'error' && (
        <>
          <title>{`英文作文作答｜${APP_NAME}`}</title>
          <h1 className="mb-4 text-title">英文作文作答</h1>
          <DataError message={dataErrorMessage(data.error)} onRetry={data.retry} />
        </>
      )}
      {data.status === 'ready' && !prompt && (
        <>
          <title>{`找不到這個題目｜${APP_NAME}`}</title>
          <PromptNotFound backTo={back.to} backLabel={`回到${back.label}`} />
        </>
      )}
      {prompt && <EssayAttempt key={prompt.exam_id} prompt={prompt} />}
    </article>
  );
}

function emptyDraft(): EssayDraft {
  return { text: '', mode: 'typed', submissionId: null, selfScores: null, checked: [], updatedAt: 0 };
}

function EssayAttempt({ prompt }: { prompt: EssayPrompt }) {
  const navigate = useNavigate();
  const groupId = groupIdOf(prompt);
  const key = draftKey('essay', groupId);
  const [draft, setDraft] = useState<EssayDraft>(() => loadDraft(key, isEssayDraft) ?? emptyDraft());
  const { ok: saved, discard } = useAutosave(key, draft);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  // 模考的作文帶過來（學習助手，docs/design/learning-assistant.md §1.4.1）：沒有草稿就直接填入，有不同的草稿時問要不要換。
  const handoff = useWritingHandoff({ kind: 'essay', exam_id: prompt.exam_id }, [draft.text], (texts) =>
    setDraft((d) => ({ ...d, text: texts[0] ?? '', mode: 'typed', updatedAt: Date.now() })),
  );
  /**
   * 送出 AI 批改（打字或拍照辨識）之後：草稿保留文字；記下送出時間（首頁的「繼續學習」不再把它當成寫到一半，
   * 之後又改過才算）。打字送出另外清掉 submissionId（下次要建立新的提交；拍照模式本來就不用它）。
   * 立刻寫進這台裝置：接著就換頁，等 600ms 的自動儲存來不及。
   */
  const markSubmitted = (patch: Partial<EssayDraft> = {}) => {
    const now = Date.now();
    const next = { ...draftRef.current, ...patch, aiSubmittedAt: now, updatedAt: now };
    draftRef.current = next;
    discard();
    saveDraft(key, next);
    setDraft(next);
  };
  const access = useAiAccess();
  const isDesktop = useIsDesktop();
  const errorView = useErrorView();
  const { quota, refresh: refreshQuota } = useQuota(access.state === 'ready');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [photoSubmissionId, setPhotoSubmissionId] = useState<string | null>(null);
  /** 照片可能太小或太窄時，學生確認「仍要送出辨識」（避免白扣辨識點數）。 */
  const [photoRiskAccepted, setPhotoRiskAccepted] = useState(false);
  const [selfOpen, setSelfOpen] = useState(false);
  const selfPanel = useRevealOnOpen(selfOpen);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ErrorView | null>(null);
  const title = `${examRefLabel(prompt)} 英文作文`;
  const length = checkEssayLength(draft.text, prompt.paragraphs);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  // 離開頁面時釋放預覽圖的記憶體。
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl)), []);

  const update = (patch: Partial<EssayDraft>) => setDraft((d) => ({ ...d, ...patch, updatedAt: Date.now() }));
  const completeSelf = completeEssayScores(draft.selfScores);
  const selfAssess: SelfAssessment | null = completeSelf ? { kind: 'essay', scores: completeSelf } : null;

  const fail = async (err: unknown) => {
    if (err instanceof AlreadySubmittedError) {
      // 上一次其實已經送出（回應遺失）：直接看那一份的進度，不再送一次、不再扣點。
      markSubmitted({ submissionId: null });
      setPhotoSubmissionId(null);
      navigate(`/writing/submissions/${encodeURIComponent(err.submission.id)}`);
      return;
    }
    const q = isQuotaError(err) ? await refreshQuota() : quota;
    setError(await errorView(err, { quota: q, submitting: true }));
    setBusy(null);
  };

  const submitTyped = async () => {
    setBusy('送出中…');
    setError(null);
    try {
      const body: EssayBody = { text: draft.text.trim() };
      const submission = await upsertSubmission(draft.submissionId, { kind: 'essay', group_id: groupId, input_mode: 'typed', body }, { body });
      setDraft((d) => ({ ...d, submissionId: submission.id }));
      await saveSelfAssessment(submission.id, selfAssess).catch(() => undefined);
      await startTask('essay-grade', submission.id);
      markSubmitted({ submissionId: null });
      navigate(`/writing/submissions/${encodeURIComponent(submission.id)}`);
    } catch (err) {
      await fail(err);
    }
  };

  const submitPhotos = async () => {
    if (photos.length === 0) return;
    setBusy('建立作答…');
    setError(null);
    try {
      const body: EssayBody = { text: '' };
      // 照片模式不沿用打字的草稿 id（input_mode 不同）；上傳中途失敗重送時沿用這次建立的那一份。
      const submission = await upsertSubmission(photoSubmissionId, { kind: 'essay', group_id: groupId, input_mode: 'photo', body }, { body });
      setPhotoSubmissionId(submission.id);
      if (submission.photos.length > photos.length) await deletePhotos(submission.id);
      for (const [i, photo] of photos.entries()) {
        setBusy(`上傳第 ${i + 1}／${photos.length} 張照片…`);
        await uploadPhoto(submission.id, i + 1, photo.blob);
      }
      setBusy('送出辨識…');
      await startTask('essay-ocr', submission.id);
      markSubmitted();
      navigate(`/writing/submissions/${encodeURIComponent(submission.id)}`);
    } catch (err) {
      await fail(err);
    }
  };

  const clearAll = () => {
    clearDraft(key);
    setDraft((d) => ({ ...emptyDraft(), mode: d.mode }));
    setError(null);
  };

  const photoAvailable = access.state === 'ready' && access.ocr;
  const photoRisky = photos.some((p) => photoQualityIssue(p) !== null);
  const ocrPoints = taskPoints(quota, 'essay_ocr');
  const gradePoints = taskPoints(quota, 'essay_grade');
  // 桌機：字數或段數有提醒時，送出前先確認（components/SubmitGuard.tsx）。
  const warnings = essaySubmitWarnings(length);
  const guard = useSubmitGuard({ warnings, onSubmit: () => void submitTyped(), returnFocusId: 'essay-text' });

  return (
    <div className="space-y-6">
      <header>
        <title>{`${title}｜寫作練習｜${APP_NAME}`}</title>
        <h1 className="text-title lg:text-title-lg">{title}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-meta text-muted">
          <span>{prompt.title}</span>
          {prompt.session === 'makeup' && <Badge>補考</Badge>}
        </p>
      </header>

      <HandoffOffer offer={handoff.offer} onAccept={handoff.accept} onDismiss={handoff.dismiss} />
      <HandoffApplied applied={handoff.applied} />

      {/* 桌機左右對照：左邊題目（自己捲動），右邊作答；手機由上往下。 */}
      <div className="space-y-6 lg:@ws/main:grid lg:@ws/main:grid-cols-2 lg:@ws/main:gap-12 lg:@ws/main:space-y-0">
      <div tabIndex={isDesktop ? 0 : undefined} role={isDesktop ? 'region' : undefined} aria-label={isDesktop ? '題目與提示' : undefined} className="scroll-hint min-w-0 space-y-6 lg:@ws/main:sticky lg:@ws/main:top-4 lg:@ws/main:max-h-[calc(100dvh-2rem)] lg:@ws/main:self-start lg:@ws/main:overflow-y-auto lg:@ws/main:pr-2">
      <EssayPromptView prompt={prompt} />
      <ExemplarsButton target={title} group={groupId} hint />

      </div>
      <div className="min-w-0 space-y-6">
      {/* 切換按鈕（aria-pressed），和辨識確認的「逐行／整篇」同一種做法；不用 tab 角色（沒有方向鍵操作的分頁會誤導讀屏）。 */}
      <div role="group" aria-label="作答方式" className={segmentedTrackCls}>
        {(['typed', 'photo'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={draft.mode === m}
            onClick={() => update({ mode: m })}
            className={segmentCls(draft.mode === m)}
          >
            {m === 'typed' ? '打字作答' : '拍照上傳手寫稿'}
          </button>
        ))}
      </div>

      {draft.mode === 'typed' ? (
        <section aria-label="打字作答" className="space-y-3">
          <label htmlFor="essay-text" className="block text-meta text-muted">
            你的作文（段落之間換行）
          </label>
          <textarea
            id="essay-text"
            rows={16}
            value={draft.text}
            onChange={(e) => update({ text: e.currentTarget.value })}
            aria-describedby="essay-count"
            className={textInput}
            {...englishInputProps}
          />
          <p id="essay-count" className="text-meta tabular-nums text-muted" aria-live="polite">
            <span className={length.belowHint || length.overWords ? 'font-semibold text-bad' : ''}>{length.words} 個單詞</span>・
            <span className={length.paragraphDeduction ? 'font-semibold text-bad' : ''}>{length.paragraphs} 段</span>
            {length.chars > 3000 && <span className={length.overChars ? 'font-semibold text-bad' : ''}>・{length.chars.toLocaleString('zh-TW')}／4,000 字元</span>}
          </p>
          {length.belowHint && (
            <Notice tone="warn">
              <p>
                題目要求至少 120 個單詞，目前只有 {length.words} 個{length.veryShort ? '；少於 100 個單詞會扣總分 1 分' : ''}。
              </p>
            </Notice>
          )}
          {length.paragraphDeduction && prompt.paragraphs ? (
            // 和 Worker 計分同一條規則：題目要求 ≥2 段、而只有 1 段才扣「未分段」1 分。
            <Notice tone="warn">
              <p>題目要求文分 {prompt.paragraphs} 段，目前只有 {length.paragraphs} 段（未分段會扣 1 分）。段落之間換行就算分段。</p>
            </Notice>
          ) : (
            length.paragraphMismatch &&
            prompt.paragraphs && (
              <p className="text-meta text-muted">
                題目要求文分 {prompt.paragraphs} 段，目前是 {length.paragraphs} 段。
              </p>
            )
          )}
          {length.tooLong && (
            <Notice tone="error">
              <p>超過上限（600 個單詞或 4,000 字元），不能送 AI 批改，請刪減。</p>
            </Notice>
          )}
          <p className="flex items-start gap-1.5 text-meta text-muted">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            作文裡不要寫真實姓名、學校、地址或電話。
          </p>
          <p className="text-meta text-muted" role="status">
            {saved ? '草稿會自動存在這台裝置。' : '這個瀏覽器無法儲存草稿（可能是無痕模式），離開頁面後內容會遺失。'}
          </p>

          {guard.confirming ? (
            <SubmitConfirm guard={guard} warnings={warnings} points={gradePoints} quota={quota} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {access.state === 'ready' && (
                <button type="button" className={primaryButton} disabled={busy !== null || length.empty || length.tooLong} onClick={guard.request}>
                  {busy ?? `送出 AI 批改（${gradePoints} 點）`}
                </button>
              )}
              <button type="button" className={access.state === 'ready' ? secondaryButton : primaryButton} aria-expanded={selfOpen} aria-controls="essay-self" onClick={() => setSelfOpen((v) => !v)}>
                {selfOpen ? '收起自我檢核' : '自我檢核與自評（不用 AI）'}
              </button>
            </div>
          )}
          {access.state === 'ready' ? (
            <>
              <QuotaSummary quota={quota} />
              <AiNotice />
            </>
          ) : (
            <AiAccessNotice access={access} compact />
          )}
          {error && <ErrorMessage view={error} />}
          <div className="flex justify-end lg:-ml-[0.9375rem] lg:justify-start">
            <ConfirmButton
              triggerClassName={btn('danger-ghost', 'sm')}
              label="清除重寫"
              question="確定要清除這篇作文的草稿與自評嗎？"
              confirmLabel="確定清除"
              onConfirm={clearAll}
              disabled={busy !== null}
              doneMessage="已清除這篇作文的草稿與自評。"
            />
          </div>
        </section>
      ) : (
        <section aria-label="拍照上傳手寫稿" className="space-y-4">
          {photoAvailable ? (
            <>
              <AiNotice />
              <PhotoPicker
                photos={photos}
                onChange={(next) => {
                  setPhotos(next);
                  setPhotoRiskAccepted(false);
                }}
                disabled={busy !== null}
              />
              <PhotoPrivacy ocrPoints={ocrPoints} gradePoints={gradePoints} />
              <QuotaSummary quota={quota} />
              {photoRisky && (
                <label className="flex cursor-pointer items-start gap-2 text-meta">
                  <input
                    type="checkbox"
                    checked={photoRiskAccepted}
                    onChange={(e) => setPhotoRiskAccepted(e.currentTarget.checked)}
                    className="mt-0.5 size-5 shrink-0 accent-primary"
                  />
                  <span>照片可能看不清楚（見上方提醒）。我了解辨識不出來仍會扣 {ocrPoints} 點，仍要送出辨識。</span>
                </label>
              )}
              <button
                type="button"
                className={primaryButton}
                disabled={busy !== null || photos.length === 0 || (photoRisky && !photoRiskAccepted)}
                onClick={submitPhotos}
              >
                {busy ?? `上傳並辨識（${ocrPoints} 點）`}
              </button>
              {error && <ErrorMessage view={error} />}
            </>
          ) : access.state === 'ready' ? (
            <Notice>
              <p>
                <strong>拍照上傳即將開放。</strong>現在可以先用打字作答。
              </p>
            </Notice>
          ) : (
            <>
              <p className="text-base">拍照上傳手寫稿需要 AI 批改的權限：AI 先辨識你的字跡，你確認文字後再批改。</p>
              <AiAccessNotice access={access} compact />
            </>
          )}
        </section>
      )}

      {draft.mode === 'typed' && selfOpen && (
        // 打開後捲到面板並把焦點移到標題（手機上面板常常落在底部導覽列後面）。
        <div id="essay-self" ref={selfPanel} tabIndex={-1} className="scroll-mt-20 focus:outline-none">
          <EssaySelfAssess
            scores={draft.selfScores}
            checked={draft.checked}
            onScores={(selfScores) => update({ selfScores })}
            onToggle={(id) => update({ checked: draft.checked.includes(id) ? draft.checked.filter((x) => x !== id) : [...draft.checked, id] })}
          />
        </div>
      )}

      </div>
      </div>

      <SourceNote exam={prompt} extra="，圖片改以文字描述" />
    </div>
  );
}
