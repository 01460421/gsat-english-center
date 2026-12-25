/** 幫我挑（docs/design/tutor.md §4.1）：選一科，5 個常考單元各做一題基礎題，推薦一個單元並寫出理由。 */
import { isTutorSubject, TUTOR_SUBJECTS, type TutorCatalog, type TutorSubject } from '@gsat/shared';
import { FOUNDATION_SUBJECT_LABELS, type FoundationSubject } from '@gsat/shared/foundation';
import { use, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { loadTutorCatalog } from '../../data/units';
import { recordAnswers, resultOf, seenRefs } from './actions';
import { useTutorAi } from './ai';
import { beforeUnits, entriesOf } from './catalog';
import { LoadBoundary } from './components/Boundary';
import { Shell } from './components/Shell';
import { SlotRunner, type Slot } from './components/SlotRunner';
import { TutorText } from './components/TutorText';
import { FOUNDATION_PATH, lessonPath, REVIEW_PATH, startPath, subjectPath } from './paths';
import { pickItem } from './pick';
import { ClosedPage } from '../study/ClosedPage';
import { foundationOpen, lessonOpen } from '../study/open';
import { basicsFirst, probeUnits, recommendFromProbe, recommendFromRecords, type ProbeResult, type Recommendation } from './recommend';
import { useRecords } from './store';

export default function StartPage() {
  if (!lessonOpen()) return <ClosedPage title="幫我挑" to={REVIEW_PATH} label="看全部單元">可以先從近五年考得多的單元開始，每個單元都有 10 分鐘版。</ClosedPage>;
  return (
    <Shell title="幫我挑一個單元" back={{ to: REVIEW_PATH, label: '單元複習' }}>
      <LoadBoundary loading="讀取單元中…" back={{ to: REVIEW_PATH, label: '回到單元清單' }}>
        <Body />
      </LoadBoundary>
    </Shell>
  );
}

function Body() {
  const catalog = use(loadTutorCatalog());
  const [params] = useSearchParams();
  const map = useRecords();
  const raw = params.get('s');
  const subject = isTutorSubject(raw) ? raw : null;
  if (subject) return <Probe key={subject} catalog={catalog} subject={subject} />;
  // 沒有可以自動批改的基礎題的科目（國寫）不列。
  const list = catalog.subjects.filter((s) => probeUnits(entriesOf(catalog, s.subject), map).length > 0);
  return (
    <>
      <p>先選一科。做 5 題基礎題，看你從哪個單元開始最划算。</p>
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.map((s) => (
          <li key={s.subject}>
            <Link to={startPath(s.subject)} className={btn('secondary', 'lg', 'w-full')}>
              {TUTOR_SUBJECTS[s.subject].label}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Probe({ catalog, subject }: { catalog: TutorCatalog; subject: TutorSubject }) {
  const map = useRecords();
  const askAi = useTutorAi();
  const [entries] = useState(() => entriesOf(catalog, subject));
  const [known] = useState(() => recommendFromRecords(entries, map));
  const results = useRef<ProbeResult[]>([]);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [rec, setRec] = useState<Recommendation | 'none' | null>(null);
  const [basics, setBasics] = useState<FoundationSubject | null>(null);
  const label = TUTOR_SUBJECTS[subject].label;
  const units = probeUnits(entries, map);

  const begin = () => {
    results.current = [];
    setRec(null);
    setBasics(null);
    setSlots(
      units.map((e) => ({
        key: `${e.subject}/${e.unit.code}`,
        unit: e.ref,
        note: () => `${label}・${e.unit.name}`,
        pick: (u) => [pickItem(u.items, { tier: 'basic', used: new Set(), seen: seenRefs(map, e.ref), noHarder: true })].filter((i) => i !== null),
        onDone: (items, attempts) => {
          recordAnswers(e.ref, [resultOf(items[0]!, attempts[0]!)]);
          results.current = [...results.current, { entry: e, item: items[0]!, attempt: attempts[0]! }];
        },
      })),
    );
  };
  const finish = () => {
    const best = recommendFromProbe(results.current);
    const weak = basicsFirst(results.current);
    if (foundationOpen()) setBasics(weak);
    // 基礎能力還沒開放：先去這個單元的先備單元。
    const before = weak && best && !foundationOpen() ? beforeUnits(catalog, best.entry)[0] : undefined;
    setRec(best && before ? { entry: before, reason: `〈${best.entry.unit.name}〉會用到這個單元，先把它學起來比較快。`, note: null } : (best ?? 'none'));
  };
  if (slots && !rec) return <SlotRunner slots={slots} mode="check" lastLabel="看建議" askAi={askAi} onFinish={finish} />;
  const shown = rec && rec !== 'none' ? rec : rec === null ? known : null;
  return (
    <div className="space-y-5">
      {basics && (
        <section aria-labelledby="basics" className={calloutCls}>
          <h2 id="basics" className="text-section font-bold">
            先補基本功
          </h2>
          <p className="mt-1">這幾題需要的基本功還不穩，先補比較快。做幾題{FOUNDATION_SUBJECT_LABELS[basics]}的，就知道從哪裡開始。</p>
          <Link to={`${FOUNDATION_PATH}/check/${basics}`} className={btn('primary', 'lg', 'mt-3')}>
            先找基礎的起點
          </Link>
        </section>
      )}
      {shown && (
        <section aria-labelledby="rec" className={basics ? '' : calloutCls}>
          <p className="text-meta text-muted">{basics ? '或是直接從這個單元開始' : '建議先學'}</p>
          <h2 id="rec" className="text-section font-bold">
            {shown.entry.unit.name}
          </h2>
          <p className="mt-1">{shown.reason}</p>
          {shown.note && <TutorText text={shown.note} className="mt-1" />}
          <Link to={lessonPath(shown.entry.subject, shown.entry.unit.code)} className={btn(basics ? 'secondary' : 'primary', 'lg', 'mt-3')}>
            開始這個單元
          </Link>
        </section>
      )}
      {rec === 'none' && <p>這次沒有做到題目，所以沒有建議。可以自己選一個單元。</p>}
      {rec === null && units.length > 0 && (
        <div>
          <p className="mb-3">
            {shown ? '也可以重新做一次：' : ''}從{label}近五年常考的 {units.length} 個單元各出一題基礎題，不會的按「不會」。
          </p>
          <button type="button" onClick={begin} className={btn(shown ? 'secondary' : 'primary', 'lg')}>
            先做 {units.length} 題
          </button>
        </div>
      )}
      {rec === null && units.length === 0 && <p>{label}還沒有可以先試的題目。</p>}
      <Link to={subjectPath(subject)} className={btn('link', 'md')}>
        自己從{label}的單元選
      </Link>
    </div>
  );
}
