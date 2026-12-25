/** 第一層的家教回答：選單元的按鈕、一題題目卡、單元的簡短說明（docs/design/tutor.md §6）。全部是站內資料。 */
import { TUTOR_SUBJECTS, type ChatAbout, type TutorAttempt } from '@gsat/shared';
import { use } from 'react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { loadTutorCatalog, loadTutorReview } from '../../../data/units';
import { entryOfRef } from '../../tutor/catalog';
import { lessonPath, unitPath } from '../../tutor/paths';
import { LoadBoundary } from '../../tutor/components/Boundary';
import ItemByRef from '../../tutor/components/ItemByRef';
import { KeyPoint } from '../../tutor/components/Notes';
import { Essentials } from '../../tutor/components/TutorCard';
import type { LocalAnswer } from '../local';
import type { TutorButton } from '../local/tutor';

export interface LocalTutorProps {
  answer: Extract<LocalAnswer, { kind: 'item' | 'choose' | 'unit' | 'no_item' }>;
  attempt: TutorAttempt | null;
  onAttempt: (a: TutorAttempt) => void;
  /** 按了等於學生打這一句；null＝不是最後一則，不再接著出題。 */
  onSay: ((text: string) => void) | null;
  /** 開放時才有；帶著題目問 AI。 */
  onAsk: ((about: ChatAbout) => void) | null;
}

function Buttons({ list, onSay }: { list: readonly TutorButton[]; onSay: LocalTutorProps['onSay'] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((b) =>
        b.to ? (
          <Link key={b.label} to={b.to} className={btn('secondary', 'md')}>
            {b.label}
          </Link>
        ) : (
          onSay && (
            <button key={b.label} type="button" onClick={() => onSay(b.say ?? b.label)} className={btn('secondary', 'md')}>
              {b.label}
            </button>
          )
        ),
      )}
    </div>
  );
}

export default function LocalTutor({ answer, attempt, onAttempt, onSay, onAsk }: LocalTutorProps) {
  switch (answer.kind) {
    case 'no_item':
      return <p>這個單元沒有別的題了，換一個單元試試看。</p>;
    case 'choose':
      return (
        <div className="space-y-2">
          <p>{answer.text}</p>
          <Buttons list={answer.buttons} onSay={onSay} />
        </div>
      );
    case 'item':
      return (
        <div className="space-y-2">
          <ItemByRef
            itemRef={answer.ref}
            unit={answer.unit}
            subject={answer.subject}
            answered={attempt}
            onAnswered={onAttempt}
            next={onSay && { label: '再來一題', onClick: () => onSay('再來一題') }}
            askAi={onAsk ?? false}
          />
          {onSay && attempt && <Buttons list={[{ label: '簡單一點' }, { label: '難一點' }]} onSay={onSay} />}
        </div>
      );
    case 'unit':
      return (
        <LoadBoundary loading="說明載入中…">
          <UnitAnswer answer={answer} onSay={onSay} />
        </LoadBoundary>
      );
  }
}

/** 標題講到這個詞的重點，寫在越前面越好；沒有就第一個。 */
export function pointAbout<T extends { title: string }>(points: readonly T[], word: string | undefined): T | undefined {
  const at = (p: T): number => (word ? p.title.indexOf(word) : -1);
  return points.filter((p) => at(p) >= 0).sort((a, b) => at(a) - at(b))[0] ?? points[0];
}

/** 名詞：那一個的意思、公式、適用條件；整個單元或技能：講到那個詞的重點。 */
function UnitAnswer({ answer, onSay }: { answer: Extract<LocalAnswer, { kind: 'unit' }>; onSay: LocalTutorProps['onSay'] }) {
  const review = use(loadTutorReview(answer.unit));
  const entry = entryOfRef(use(loadTutorCatalog()), answer.unit, answer.subject);
  if (!entry) return <p>這個單元現在讀不到。</p>;
  const label = TUTOR_SUBJECTS[entry.subject].label;
  const essentials = answer.term === null ? [] : review.essentials.filter((e) => e.term === answer.term);
  const point = pointAbout(review.key_points, answer.word);
  const items = entry.unit.bank.some((n) => n > 0);
  return (
    <div className="space-y-2">
      <p className="text-meta text-muted">
        {label}・{entry.unit.name}
      </p>
      {essentials.length > 0 ? <Essentials list={essentials} /> : point && <KeyPoint point={point} />}
      <Buttons
        onSay={onSay}
        list={[{ label: '上這一課', to: lessonPath(entry.subject, entry.unit.code) }, ...(items ? [{ label: '出一題給我做', say: `出一題${label}${entry.unit.name}` }] : []), { label: '看全部重點', to: unitPath(entry.subject, entry.unit.code) }]}
      />
    </div>
  );
}
