/** 混合練習（docs/design/tutor.md §7.2 第 4 點）：3–4 個學過的單元各 1 題，題目上不寫單元名稱，答完才公布。 */
import { scoreAttempt, TUTOR_SUBJECTS, tutorUnitKey } from '@gsat/shared';
import { use, useRef, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { loadTutorCatalog } from '../../data/units';
import { doneTask, recordAnswers, resultOf, seenRefs } from './actions';
import { useTutorAi } from './ai';
import { LoadBoundary } from './components/Boundary';
import { Shell } from './components/Shell';
import { SlotRunner, type Slot } from './components/SlotRunner';
import { REVIEW_PATH } from './paths';
import { pickItem } from './pick';
import { mixedUnits } from './recommend';
import { ClosedPage } from '../study/ClosedPage';
import { lessonOpen } from '../study/open';
import { useRecords } from './store';

const MIN = 3;
const MAX = 4;

export default function MixedPage() {
  if (!lessonOpen()) return <ClosedPage title="混合練習" to={REVIEW_PATH} label="看全部單元">可以先打開一個單元，按「練習」，難度選「混合難度」。</ClosedPage>;
  return (
    <Shell title="混合練習" back={{ to: REVIEW_PATH, label: '單元複習' }}>
      <LoadBoundary loading="讀取中…" back={{ to: REVIEW_PATH, label: '回到單元清單' }}>
        <Body />
      </LoadBoundary>
    </Shell>
  );
}

function Body() {
  const catalog = use(loadTutorCatalog());
  const map = useRecords();
  const askAi = useTutorAi();
  const units = mixedUnits(catalog, map);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [result, setResult] = useState<{ done: number; alone: number } | null>(null);
  const tally = useRef({ done: 0, alone: 0 });

  const begin = () => {
    tally.current = { done: 0, alone: 0 };
    setResult(null);
    setSlots(
      units.slice(0, MAX).map((e, n) => ({
        key: `${tutorUnitKey(e.ref)} ${Date.now()}`,
        unit: e.ref,
        note: (answered) => (answered ? `這題用的是「${e.unit.name}」` : `${TUTOR_SUBJECTS[e.subject].label}・先想這題要用哪個單元`),
        pick: (u) => [pickItem(u.items, { tier: n % 2 === 0 ? 'advanced' : 'basic', used: new Set(), seen: seenRefs(map, e.ref) })].filter((i) => i !== null),
        onDone: (items, attempts) => {
          recordAnswers(e.ref, items.map((it, i) => resultOf(it, attempts[i]!)));
          tally.current = { done: tally.current.done + 1, alone: tally.current.alone + attempts.filter((a) => scoreAttempt(a) === 'pass').length };
        },
      })),
    );
  };
  if (units.length < MIN) {
    return (
      <>
        <p>先上完 {MIN} 個單元，這裡就會把它們混在一起出題，練習自己判斷要用哪一個。</p>
        <Link to={REVIEW_PATH} className={btn('primary', 'lg', 'mt-4')}>
          選一個單元上課
        </Link>
      </>
    );
  }
  if (slots && !result) {
    return (
      <SlotRunner
        key={slots[0]!.key}
        slots={slots}
        askAi={askAi}
        onFinish={() => {
          doneTask('mixed');
          setResult(tally.current);
        }}
      />
    );
  }
  return (
    <div className="space-y-4">
      {result ? (
        <div role="status">
          <h2 className="text-section font-bold">做完了</h2>
          <p>
            做了 {result.done} 題，自己做對 {result.alone} 題。{result.alone < result.done && '沒做對的明天會在複習裡出現。'}
          </p>
        </div>
      ) : (
        <p>從你學過的單元各出一題。題目不寫單元，先想要用哪一個方法，答完再公布。</p>
      )}
      <button type="button" onClick={begin} className={btn(result ? 'secondary' : 'primary', 'lg')}>
        {result ? '再做一輪' : '開始'}
      </button>
    </div>
  );
}
