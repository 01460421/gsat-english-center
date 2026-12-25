/**
 * 上課（docs/design/tutor.md §4、docs/design/one-study.md §1.4）：/review/:subject/:unit/lesson，是單元的一頁。
 * 重點只在單元頁，這裡的「看重點」連回去；要自己寫的題在練習頁（?write=1）。?mode=hard 把「只做難題」排成主要的開始方式。
 */
import { isTutorSubject, isTutorUnitRef, parseTutorUnitKey, TUTOR_LESSON_MODES, TUTOR_MODE_LABELS, TUTOR_SUBJECTS, TUTOR_UNIT_STATUS_LABELS, tutorUnitKey, type TutorLessonMode, type TutorUnitRef, type TutorUnitReview } from '@gsat/shared';
import { use, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { loadTutorCatalog, loadUnitItems, loadTutorReview, type TutorUnitData } from '../../data/units';
import NotFoundPage from '../../pages/NotFoundPage';
import { closeReview, rememberSeen, saveLesson, seenRefs } from './actions';
import { useTutorAi } from './ai';
import { beforeUnits, entriesOf, findEntry, papersPath, statusIn, type UnitEntry } from './catalog';
import { LoadBoundary } from './components/Boundary';
import { Lesson } from './components/Lesson';
import type { UnitLink } from './components/Notes';
import { Shell } from './components/Shell';
import { SlotRunner } from './components/SlotRunner';
import { preloadTex } from './components/TutorText';
import { ClosedPage } from '../study/ClosedPage';
import { lessonOpen } from '../study/open';
import { taiwanDay } from './day';
import { isShortUnit, lessonMinutes, startLesson } from './lesson';
import { lessonPath, practicePath, REVIEW_PATH, subjectPath, unitPath } from './paths';
import { dueEntries, itemForReview, type DueEntry } from './review';
import { getOf, prefsOf, useRecords, writePrefs } from './store';

export default function UnitPage() {
  const { subject, unit } = useParams();
  // 目錄還沒回來就先下載公式排版與題庫，不等一層才等下一層。數B 的共用單元要看目錄才知道放在哪一科，不先猜。
  useEffect(() => {
    if (!lessonOpen() || !isTutorSubject(subject)) return;
    if (['math', 'science'].includes(TUTOR_SUBJECTS[subject].family)) preloadTex();
    if (subject !== 'mb' && isTutorUnitRef({ subject, unit })) loadUnitItems({ subject, unit: unit! }).catch(() => undefined);
  }, [subject, unit]);
  return (
    <LoadBoundary key={`${subject}/${unit}`} loading="單元載入中…" back={{ to: REVIEW_PATH, label: '回到單元清單' }}>
      <Resolve subject={subject} code={unit} />
    </LoadBoundary>
  );
}

function Resolve({ subject, code }: { subject: string | undefined; code: string | undefined }) {
  const catalog = use(loadTutorCatalog());
  const entry = isTutorSubject(subject) ? findEntry(catalog, subject, code ?? '') : null;
  if (!entry) return <NotFoundPage />;
  const home = unitPath(entry.subject, entry.unit.code);
  const back = { to: subjectPath(entry.subject), label: `${TUTOR_SUBJECTS[entry.subject].label}的單元` };
  if (!lessonOpen()) return <ClosedPage title="上課" to={home} label={`看「${entry.unit.name}」的重點與練習`}>這個單元的重點、例題和練習現在就能用。</ClosedPage>;
  if (!entry.unit.ready) return <NotReady entry={entry} back={back} />;
  return (
    <Shell
      title={entry.unit.name}
      back={back}
      aside={
        <Link to={home} className={btn('secondary', 'sm')}>
          看重點
        </Link>
      }
    >
      <LoadBoundary back={{ to: REVIEW_PATH, label: '回到單元清單' }}>
        <Body entry={entry} siblings={entriesOf(catalog, entry.subject)} before={beforeUnits(catalog, entry).map((e) => ({ to: lessonPath(e.subject, e.unit.code), name: e.unit.name }))} />
      </LoadBoundary>
    </Shell>
  );
}

/** 還沒寫好的單元：照實說，有歷屆試題就給連結；沒有就只寫前半句（§3.3）。 */
function NotReady({ entry, back }: { entry: UnitEntry; back: { to: string; label: string } }) {
  const papers = entry.unit.exam_count > 0 ? papersPath(entry.subject) : null;
  return (
    <Shell title={entry.unit.name} back={back}>
      <p>{papers ? '重點還沒寫好，先做這個單元的歷屆試題。' : '重點還沒寫好。'}</p>
      {papers && (
        <Link to={papers} className={btn('primary', 'lg', 'mt-4')}>
          看{TUTOR_SUBJECTS[entry.subject].label}歷屆試題
        </Link>
      )}
    </Shell>
  );
}

const WRITE_LINKS: Partial<Record<string, { to: string; label: string }>> = {
  'en/translation': { to: '/translation', label: '去練中譯英' },
  'en/composition': { to: '/composition', label: '去練英文作文' },
};
function writeLink(entry: UnitEntry, items: TutorUnitData['items']): { to: string; label: string } | null {
  return WRITE_LINKS[tutorUnitKey(entry.ref)] ?? (items.some((i) => i.mode === 'self') ? { to: practicePath(entry.subject, entry.unit.code, 'write=1'), label: '寫一題對照看看' } : null);
}

function Body({ entry, siblings, before }: { entry: UnitEntry; siblings: readonly UnitEntry[]; before: readonly UnitLink[] }) {
  // 題庫先到就能開始；重點檔接著載，要用到時才等。
  return <LessonView entry={entry} items={use(loadUnitItems(entry.ref))} siblings={siblings} before={before} />;
}

/** 重點檔：需要時才等（needed）；不需要時在背景載，好了就換上。讀不到先不報錯，要用到時才由 LoadBoundary 說。 */
function useReview(ref: TutorUnitRef, needed: boolean): TutorUnitReview | null {
  const [ready, setReady] = useState<TutorUnitReview | null>(null);
  const key = tutorUnitKey(ref);
  useEffect(() => {
    let live = true;
    const unit = parseTutorUnitKey(key);
    if (unit) loadTutorReview(unit).then((r) => live && setReady(r), () => undefined);
    return () => {
      live = false;
    };
  }, [key]);
  return ready ?? (needed ? use(loadTutorReview(ref)) : null);
}

function LessonView({ entry, items, siblings, before }: { entry: UnitEntry; items: TutorUnitData['items']; siblings: readonly UnitEntry[]; before: readonly UnitLink[] }) {
  const map = useRecords();
  const askAi = useTutorAi();
  const today = taiwanDay();
  const key = tutorUnitKey(entry.ref);
  const lesson = getOf(map, 'lesson', key);
  const hard = useSearchParams()[0].get('mode') === 'hard' && entry.unit.bank[2] > 0;
  const review = useReview(entry.ref, isShortUnit(items) || (lesson !== null && !['check', 'practice'].includes(lesson.step)));
  const unit = useMemo(() => ({ ref: entry.ref, items, review }), [entry.ref, items, review]);
  const [begun, setBegun] = useState(false);
  /** 上課前先做到期的那一題。 */
  const [warm, setWarm] = useState<{ due: Extract<DueEntry, { kind: 'item' }>; mode: TutorLessonMode } | null>(null);

  const start = (mode: TutorLessonMode, level?: 'start') => {
    // 舊課的題記進「出過的題」，新課優先出沒做過的。
    setBegun(true);
    if (lesson) rememberSeen(entry.ref, lesson.attempts.map((a) => a.ref));
    saveLesson(entry.ref, startLesson(mode, { items: unit.items, seen: seenRefs(map, entry.ref), examples: review?.examples }, { forgot: lesson?.forgot ?? [], level }));
  };
  const begin = (mode: TutorLessonMode) => {
    writePrefs({ start: { ...prefsOf(map).start, [entry.subject]: mode } });
    const due = mode === 'full' && !isShortUnit(unit.items) ? dueEntries(map, today).find((e): e is Extract<DueEntry, { kind: 'item' }> => e.kind === 'item' && tutorUnitKey(e.unit) === key) : undefined;
    if (due) setWarm({ due, mode });
    else start(mode);
  };

  if (warm) {
    return (
      <div className="space-y-4">
        <p className="font-semibold">先暖身：上次沒做對的一題</p>
        <SlotRunner
          slots={[{ key: warm.due.key, unit: entry.ref, pick: (u) => [itemForReview(warm.due, u.items)].filter((i) => i !== null), onDone: (items, attempts) => closeReview(warm.due, items, attempts) }]}
          lastLabel="開始上課"
          onFinish={() => {
            start(warm.mode);
            setWarm(null);
          }}
        />
      </div>
    );
  }
  const at = siblings.findIndex((e) => e.unit.code === entry.unit.code);
  const next = [...siblings.slice(at + 1), ...siblings.slice(0, at)].find((e) => e.unit.ready && ['new', 'learning'].includes(statusIn(map, e.ref)));
  const links = {
    before,
    notes: unitPath(entry.subject, entry.unit.code),
    next: next ? { to: lessonPath(next.subject, next.unit.code), name: next.unit.name } : null,
    review: dueEntries(map, today).length > 0,
    write: writeLink(entry, unit.items),
  };
  return (
    <div className="space-y-8">
      {lesson && <Lesson unit={unit} lesson={lesson} askAi={askAi} links={links} begun={begun} onRestart={start} />}
      {(!lesson || lesson.step === 'done') && <StartPanel entry={entry} unit={unit} again={lesson !== null} status={TUTOR_UNIT_STATUS_LABELS[statusIn(map, entry.ref)]} preferred={hard ? 'hard' : (prefsOf(map).start[entry.subject] ?? 'full')} onStart={begin} />}
      {lesson && lesson.step !== 'done' && (
        <p className="border-t border-line pt-4 text-meta text-muted">
          隨時可以離開，回來會接著同一題。
          <button type="button" onClick={() => begin(lesson.mode)} className={btn('link', 'sm', 'ml-2')}>
            重新開始這一課
          </button>
        </p>
      )}
    </div>
  );
}

const MODE_NOTES: Record<TutorLessonMode, string> = {
  full: '先試兩題，再看重點、例題，最後自己練',
  practice: '跳過重點，直接做 5 題，難度跟著你調整',
  hard: '只出頂標題，一次 5 題',
};
function StartPanel({ entry, unit, again, status, preferred, onStart }: { entry: UnitEntry; unit: { items: TutorUnitData['items']; review: TutorUnitReview | null }; again: boolean; status: string; preferred: TutorLessonMode; onStart: (m: TutorLessonMode) => void }) {
  const short = isShortUnit(unit.items);
  const modes = short ? (['full'] as const) : TUTOR_LESSON_MODES.filter((m) => m !== 'hard' || entry.unit.bank[2] > 0);
  const main = modes.find((m) => m === preferred) ?? 'full';
  return (
    <section aria-label={again ? '再上一次' : '開始上課'} className={again ? 'border-t border-line pt-6' : ''}>
      <p className="text-muted">
        {status}
        {entry.unit.exam_count > 0 && `・近五年約考 ${entry.unit.exam_count} 題`}
      </p>
      <ul className="mt-3 divide-y divide-line">
        {modes.map((m) => (
          <li key={m} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-card font-bold">
                {TUTOR_MODE_LABELS[m]}
                <span className="ml-2 text-meta font-normal text-muted">約 {lessonMinutes(m, unit.items, unit.review)} 分鐘</span>
              </p>
              <p className="text-meta text-muted">{short ? '看重點、看例題，再想三個問題' : MODE_NOTES[m]}</p>
            </div>
            <button type="button" onClick={() => onStart(m)} aria-label={`開始：${TUTOR_MODE_LABELS[m]}`} className={btn(m === main && !again ? 'primary' : 'secondary', 'lg')}>
              開始
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
