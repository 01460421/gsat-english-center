/**
 * 依題目代號顯示一張題目卡（聊天用；docs/design/tutor.md §6、§9）：單元檔自己載，讀不到就說明，不影響對話。
 * 作答照樣放進複習：學生在哪裡做的都一樣。
 * fold：對話裡已經看過的題只留第一行，要看再展開；AI 的回答才不會被整題推到畫面外。
 */
import { gradeTutorItem, parseTutorRef, TUTOR_SUBJECTS, type ChatAbout, type TutorAnswer, type TutorAttempt, type TutorItem, type TutorSubject, type TutorUnitRef } from '@gsat/shared';
import { use, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { Disclosure } from '../../../components/ui/Disclosure';
import { loadTutorCatalog, loadTutorUnit } from '../../../data/units';
import { recordAnswers, resultOf } from '../actions';
import { entryOfRef } from '../catalog';
import { unitPath } from '../paths';
import { findItem } from '../pick';
import { LoadBoundary } from './Boundary';
import { TutorCard, type TutorCardProps } from './TutorCard';
import { InlineText } from './TutorText';

export type RefStatus = 'loading' | 'ok' | 'no';
export interface ItemByRefProps {
  /** unit: 代號可以不給單元；英文題庫的題要給。 */
  itemRef: string;
  unit?: TutorUnitRef;
  /** 顯示用的科目（數B 的共用單元）。 */
  subject?: TutorSubject;
  title?: string;
  answered?: TutorAttempt | null;
  /** 帶去聊天的作答：畫成已經對過答案的樣子。 */
  about?: ChatAbout;
  onAnswered?: (a: TutorAttempt) => void;
  next?: TutorCardProps['next'];
  askAi?: TutorCardProps['askAi'];
  /** 收成一行。 */
  fold?: boolean;
  /** 題目讀得到嗎（聊天決定能不能送出）；要穩定的函式。 */
  onStatus?: (s: RefStatus) => void;
}

const unitOf = (ref: string): TutorUnitRef | null => {
  const p = parseTutorRef(ref);
  return p?.unit ? { subject: p.subject, unit: p.unit } : null;
};
const GONE = <p className="text-muted">這一題已經換掉或找不到了，不影響對話內容。</p>;

export default function ItemByRef(props: ItemByRefProps) {
  const unit = props.unit ?? unitOf(props.itemRef);
  if (!unit) return GONE;
  return (
    <LoadBoundary>
      <Card {...props} unit={unit} />
    </LoadBoundary>
  );
}

/** about 只有代號，沒有當時的作答過程：用現在的題目重新批改。 */
function attemptOf(item: TutorItem, about: ChatAbout): TutorAttempt | null {
  const answer: TutorAnswer | null = about.answer ?? about.choice;
  if (answer === null) return null;
  return { ref: item.ref, rev: item.rev, step: 'practice', answer, result: gradeTutorItem(item, answer), tries: 1, hints: 0, guess: false, secs: 0, mistake: null };
}

function Card({ itemRef, unit, subject, title, answered = null, about, onAnswered, next, askAi, fold = false, onStatus }: ItemByRefProps & { unit: TutorUnitRef }) {
  const data = use(loadTutorUnit(unit));
  const catalog = use(loadTutorCatalog());
  const found = findItem(data.items, itemRef);
  // 題目改過了：學生的選擇對的是舊的那一版，不拿來對新的答案。
  const item = found && (about?.rev === undefined || about.rev === found.rev) ? found : null;
  const status: RefStatus = item ? 'ok' : 'no';
  useEffect(() => {
    onStatus?.(status);
  }, [onStatus, status]);
  const [before] = useState(() => answered ?? (item && about ? attemptOf(item, about) : null));
  if (!item) return GONE;
  const entry = entryOfRef(catalog, unit, subject);
  const card = (
    <div className="border-t-3 border-fg pt-3">
      <TutorCard
        item={item}
        mode="practice"
        level={3}
        title={title ?? '這一題'}
        note={entry ? `${TUTOR_SUBJECTS[entry.subject].label}・${entry.unit.name}` : null}
        answered={before}
        review={data.review}
        askAi={askAi}
        onDone={(a) => {
          recordAnswers(unit, [resultOf(item, a)]);
          onAnswered?.(a);
        }}
        next={next}
      />
      {entry && (
        <Link to={unitPath(entry.subject, entry.unit.code)} className={btn('link', 'md', 'mt-1')}>
          上「{entry.unit.name}」這一課
        </Link>
      )}
    </div>
  );
  if (!fold) return card;
  return (
    <Disclosure
      className="border-y border-line"
      summary={
        <span className="min-w-0 flex-1 truncate font-normal">
          <span className="font-semibold">題目：</span>
          <InlineText text={firstLine(item)} />
        </span>
      }
    >
      <div className="pb-3">{card}</div>
    </Disclosure>
  );
}
/** 收起來時看得出是哪一題：題幹的第一行，不放圖表的記號。 */
const firstLine = (item: TutorItem): string =>
  item.stem
    .replace(/\[\[(?:FIG|TABLE):\d+\]\]/g, '')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .find((l) => l.trim() !== '') ?? '展開看這一題';
