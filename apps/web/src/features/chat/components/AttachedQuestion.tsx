/** 從檢討畫面帶進來、還沒送出的題目：作答卡、想問什麼的選項（只填進輸入框）、移除。 */
import type { ChatAbout, ChatMode } from '@gsat/shared';
import { X } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { TeachCard } from '../teach/TeachCard';
import type { TeachItemState } from '../teach/useTeachItem';
import { isUnitAbout } from '../lib/attachment';

const ItemByRef = lazy(() => import('../../tutor/components/ItemByRef'));

/** ok：可以問；loading：還在讀題目；no：這一題不能問（下架、授權不含 AI、讀不到）。 */
export type AttachmentStatus = 'ok' | 'loading' | 'no';

export function attachmentStatusOf(state: TeachItemState | null): AttachmentStatus {
  if (state === null || state.status === 'loading') return 'loading';
  return state.status === 'ready' && state.item.aiAllowed ? 'ok' : 'no';
}

/** 學生選錯了；沒作答、答對、題目還沒讀到都是 false。 */
function isWrong(state: TeachItemState | null, choice: string | null): boolean {
  if (state?.status !== 'ready' || choice === null) return false;
  const { options, answer } = state.item.question;
  return Object.hasOwn(options ?? {}, choice) && choice !== answer;
}

const PICKS: ReadonlyArray<{ text: string; mode: ChatMode; wrongOnly?: true }> = [
  { text: '為什麼我錯了？', mode: 'explain', wrongOnly: true },
  { text: '給我提示', mode: 'guide' },
  { text: '講解這題', mode: 'explain' },
];

export function AttachedQuestion({
  about,
  state,
  unitStatus,
  onState,
  onUnitStatus,
  notice,
  canAsk,
  onAnswer,
  onPick,
  onRemove,
}: {
  about: ChatAbout;
  state: TeachItemState | null;
  /** 單元題庫的題讀不讀得到。 */
  unitStatus: AttachmentStatus;
  onUnitStatus: (s: AttachmentStatus) => void;
  /** 還不能用 AI 時的原因與下一步：放在題目上面，不用捲過整題才看到。 */
  notice: ReactNode;
  /** 現在能不能請 AI：不能時不放「給我提示」「講解這題」，按了也沒有用。 */
  canAsk: boolean;
  onState: (state: TeachItemState) => void;
  onAnswer: (choice: string) => void;
  onPick: (text: string, mode: ChatMode) => void;
  onRemove: () => void;
}) {
  const unit = isUnitAbout(about);
  const status = unit ? unitStatus : attachmentStatusOf(state);
  return (
    <section aria-labelledby="chat-attached" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="chat-attached" className="text-section font-bold">
          要問的題目
        </h2>
        <button type="button" onClick={onRemove} className={btn('ghost', 'sm', '-mr-3')}>
          <X aria-hidden="true" className="size-4" />
          移除這一題
        </button>
      </div>
      {notice}
      {unit ? (
        <Suspense fallback={<p className="text-muted">題目載入中…</p>}>
          <ItemByRef itemRef={about.ref} about={about} onStatus={onUnitStatus} fold />
        </Suspense>
      ) : (
        <TeachCard itemRef={about.ref} answered={about.choice} onAnswer={onAnswer} onState={onState} />
      )}
      {status === 'ok' && canAsk && (
        <ul aria-label="想問什麼（按了填進輸入框）" className="flex flex-wrap gap-2 pt-2">
          {PICKS.filter((p) => !p.wrongOnly || (!unit && isWrong(state, about.choice))).map((p) => (
            <li key={p.text}>
              <button type="button" onClick={() => onPick(p.text, p.mode)} className={btn('secondary', 'sm')}>
                {p.text}
              </button>
            </li>
          ))}
        </ul>
      )}
      {status === 'no' && <p className="text-meta text-muted">這一題現在不能用聊天問；移除之後可以問別的問題。</p>}
    </section>
  );
}
