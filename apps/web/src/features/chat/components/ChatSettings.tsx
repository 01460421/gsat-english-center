/**
 * 聊天的設定（docs/design/highlighter-redesign.md §4）：輸入框上面只有一行（「英文・引導・不參考錯題」），按了開面板。
 * 面板裡才有完整的說明：參考我的錯題、接著問這一題各會送出什麼。那一行寫的就是下一則會用的設定，不打開也看得到。
 */
import { CHAT_MODES, CHAT_SUBJECTS, CHAT_SUBJECT_LABELS, type ChatMode, type ChatSubject, type ChatWeakSpot } from '@gsat/shared';
import { SlidersHorizontal } from 'lucide-react';
import { btn } from '../../../components/ui/buttons';
import { Check, choiceListCls } from '../../../components/ui/Check';
import { Sheet } from '../../../components/ui/Sheet';
import { ChoiceChip } from '../../../components/ui/Tabs';
import { FOLLOW_UP_TEXT } from './FollowUpToggle';
import { WeakToggle } from './WeakToggle';

const MODE_LABELS: Record<ChatMode, string> = { guide: '引導', explain: '直接講解' };
const MODE_HINTS: Record<ChatMode, string> = { guide: '先給方向與提示，讓你自己想出答案。', explain: '直接說明答案與理由。' };

/** mode：null＝AI 沒有開放；weak：null＝這個科目用不到，或還不能請 AI。 */
export function settingsText(subject: ChatSubject, mode: ChatMode | null, weak: boolean | null): string {
  return [CHAT_SUBJECT_LABELS[subject], ...(mode === null ? [] : [MODE_LABELS[mode]]), ...(weak === null ? [] : [weak ? '參考錯題' : '不參考錯題'])].join('・');
}

/** compact：旁邊有「接著問這一題」時，手機只留圖示；開著「參考我的錯題」時一定看得到字，送出前才知道會附上什麼。 */
export function SettingsButton({ text, compact, weak, onOpen }: { text: string; compact: boolean; weak: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`聊天設定：${text}`}
      className={`inline-flex min-h-11 items-center gap-2 rounded-nav text-meta text-muted transition-colors duration-150 hover:text-fg motion-reduce:transition-none ${compact ? 'min-w-11 shrink-0 justify-center lg:px-2' : '-ml-1 min-w-0 px-1'}`}
    >
      <SlidersHorizontal aria-hidden="true" className="size-4.5 shrink-0" />
      {compact && weak && <span className="whitespace-nowrap lg:hidden">參考錯題</span>}
      <span className={compact ? 'hidden lg:inline' : 'truncate'}>{text}</span>
    </button>
  );
}

const headingCls = 'mb-2 text-card font-bold';

export function SettingsSheet({
  subject,
  onSubject,
  mode,
  onMode,
  weak,
  onClose,
}: {
  subject: ChatSubject;
  /** null＝已經開始的對話，或帶著題目：科目不能換。 */
  onSubject: ((subject: ChatSubject) => void) | null;
  mode: ChatMode | null;
  onMode: (mode: ChatMode) => void;
  weak: { on: boolean; spots: readonly ChatWeakSpot[]; onChange: (on: boolean) => void } | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      title="聊天設定"
      onClose={onClose}
      bodyClassName="space-y-6 px-5 py-4"
      actions={
        <button type="button" onClick={onClose} className={btn('primary', 'md')}>
          完成
        </button>
      }
    >
      <section>
        <h3 id="chat-subject-label" className={headingCls}>
          科目
        </h3>
        {onSubject ? (
          <div role="radiogroup" aria-labelledby="chat-subject-label" className="flex flex-wrap gap-2">
            {CHAT_SUBJECTS.map((s) => (
              <ChoiceChip key={s} name="chat-subject" value={s} checked={subject === s} onChange={() => onSubject(s)}>
                {CHAT_SUBJECT_LABELS[s]}
              </ChoiceChip>
            ))}
          </div>
        ) : (
          <p className="text-muted">這段對話問的是{CHAT_SUBJECT_LABELS[subject]}；要換科目請開新對話。</p>
        )}
      </section>
      {mode !== null && (
        <>
          <section>
            <h3 id="chat-mode-label" className={headingCls}>
              回答方式
            </h3>
            <div role="radiogroup" aria-labelledby="chat-mode-label" className={choiceListCls}>
              {CHAT_MODES.map((m) => (
                <Check key={m} type="radio" card name="chat-mode" value={m} checked={mode === m} onChange={() => onMode(m)} label={<span className="font-semibold">{MODE_LABELS[m]}</span>} description={MODE_HINTS[m]} />
              ))}
            </div>
          </section>
          <section>
            <h3 className={headingCls}>請 AI 講解時會附上什麼</h3>
            {weak && <WeakToggle on={weak.on} spots={weak.spots} onChange={weak.onChange} />}
            <p className={`text-meta text-muted${weak ? ' mt-2' : ''}`}>{FOLLOW_UP_TEXT}</p>
          </section>
        </>
      )}
    </Sheet>
  );
}
