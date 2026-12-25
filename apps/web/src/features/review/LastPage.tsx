/**
 * 考前重點（/review/last；docs/design/one-study.md §1.7）：把各單元的「考前重點」五點放在一起，考前一次看完。
 * 先放有錯題的單元，再放學習中的；沒有紀錄時照近五年考題挑。先載畫面上的科目，其他科捲到才載。一科印一份。
 */
import { Printer } from 'lucide-react';
import { parseTutorUnitKey } from '@gsat/shared';
import { use, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { chipCls, chipRowCls } from '../../components/ui/Tabs';
import { checkLabel, loadUnitIndex, loadUnitReview } from '../../data/units';
import { APP_NAME } from '../../modules';
import { bySubject, LAST_BATCH, LAST_POINTS, lastUnits, orderedSubjects, type LastUnit } from '../study/lastMinute';
import { StudyNotice } from '../study/StudyNotice';
import { statusIn } from '../tutor/catalog';
import { checkPath, LAST_PATH, REVIEW_PATH, unitPath } from '../tutor/paths';
import { prefsOf, recordsNow, useRecords } from '../tutor/store';
import { CONTENT_NOTE, InlineText } from './components';
import { Loader } from './Loader';

const PRELOAD_MS = 1500;
/** 捲到附近才放內容。沒有 IntersectionObserver 的瀏覽器直接放。 */
function WhenNear({ eager, children }: { eager: boolean; children: ReactNode }) {
  const [near, setNear] = useState(eager || typeof IntersectionObserver === 'undefined');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (near || !ref.current) return;
    const seen = new IntersectionObserver((list) => list.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '200px' });
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, [near]);
  // 列印（Ctrl+P 也算）前全部放出來；內容在頁面閒下來時已經先載好（Body）。
  useEffect(() => {
    if (near) return;
    const show = () => flushSync(() => setNear(true));
    window.addEventListener('beforeprint', show);
    return () => window.removeEventListener('beforeprint', show);
  }, [near]);
  return near ? children : <div ref={ref} className="min-h-dvh" />;
}

function why({ misses, unit }: LastUnit, status: string | null): string {
  return [misses > 0 ? `錯 ${misses} 題` : status, unit.exam_count > 0 ? `近五年約考 ${unit.exam_count} 題` : null].filter(Boolean).join('・');
}

function Points({ entry, learning }: { entry: LastUnit; learning: boolean }) {
  const { last_minute: points } = use(loadUnitReview(entry.ref));
  const { subject, unit } = entry;
  const id = useId();
  const note = why(entry, learning ? '學習中' : null);
  return (
    <article aria-labelledby={id} className="border-t border-line py-5">
      <h3 id={id} className="report-avoid-break text-card font-bold">
        {unit.name}
      </h3>
      {note && <p className="report-screen-only text-meta text-muted">{note}</p>}
      <ul className="mt-2 max-w-3xl space-y-1.5">
        {points.slice(0, LAST_POINTS).map((p, i) => (
          <li key={i} className="report-avoid-break flex gap-2">
            <span aria-hidden="true">•</span>
            <span className="min-w-0">
              <InlineText text={p} />
            </span>
          </li>
        ))}
      </ul>
      <div className={`${buttonRowCls} report-screen-only mt-3`}>
        <Link to={checkPath(entry.ref)} aria-label={`${checkLabel(unit)}：${unit.name}`} className={btn('secondary', 'sm')}>
          {checkLabel(unit)}
        </Link>
        <Link to={unitPath(subject.code, unit.code)} aria-label={`看完整重點：${unit.name}`} className={btn('ghost', 'sm')}>
          看完整重點
        </Link>
      </div>
    </article>
  );
}

function Body() {
  const index = use(loadUnitIndex());
  const map = useRecords();
  const prefs = prefsOf(map);
  const [params, setParams] = useSearchParams();
  const subjects = orderedSubjects(index, prefs);
  const only = subjects.find((s) => s.code === params.get('s'))?.code ?? null;
  // 做完兩題回來順序不變：這一次打開的順序看打開時的紀錄。
  const [opened] = useState(() => recordsNow());
  const list = lastUnits(index, opened, prefs, only);
  const [batch, setBatch] = useState(0);
  const [printing, setPrinting] = useState<string | null>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const batches = Math.max(1, Math.ceil(list.units.length / LAST_BATCH));
  const at = batch % batches;
  const shown = list.units.slice(at * LAST_BATCH, (at + 1) * LAST_BATCH);
  // 第一科出來之後再悄悄載這一批其他的：捲下去不用等，直接按 Ctrl+P 也印得完整。
  const refs = shown.map((u) => u.ref).join(' ');
  useEffect(() => {
    const t = setTimeout(() => refs.split(' ').forEach((ref) => ref && loadUnitReview(ref).catch(() => undefined)), PRELOAD_MS);
    return () => clearTimeout(t);
  }, [refs]);
  const pick = (code: string | null) => {
    setBatch(0);
    setParams(code ? { s: code } : {}, { replace: true, preventScrollReset: true });
  };
  const isLearning = (ref: string): boolean => statusIn(opened, parseTutorUnitKey(ref)!) === 'learning';
  const print = (code: string) => {
    flushSync(() => setPrinting(code));
    window.addEventListener('afterprint', () => setPrinting(null), { once: true });
    window.print();
  };
  return (
    <>
      <nav aria-label="科目" className="report-screen-only mb-4">
        <ul className={chipRowCls}>
          {[null, ...subjects].map((s) => {
            const on = (s?.code ?? null) === only;
            return (
              <li key={s?.code ?? 'all'}>
                <Link
                  to={s ? `${LAST_PATH}?s=${s.code}` : LAST_PATH}
                  replace
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                    e.preventDefault();
                    pick(s?.code ?? null);
                  }}
                  aria-current={on ? 'true' : undefined}
                  className={chipCls(on)}
                >
                  {s?.name ?? '全部'}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <p ref={top} tabIndex={-1} role="status" className="report-screen-only mb-4 scroll-mt-20 outline-none">
        {list.byExams ? (only ? '這一科還沒有學習紀錄，照近五年考題多的先放。' : '還沒有學習紀錄，每一科先放近五年考最多的 3 個單元。') : only ? '先放有錯題的單元，再放學習中的，後面是這一科其他的。' : '先放有錯題的單元，再放學習中的。'}
        {batches > 1 && `第 ${at + 1}／${batches} 批。`}
      </p>
      {bySubject(shown).map((g, i) => (
        <section key={`${g.subject.code} ${at}`} aria-labelledby={`last-${g.subject.code}`} data-testid="last-subject" className={`mb-8 ${printing !== null && printing !== g.subject.code ? 'report-screen-only' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h2 id={`last-${g.subject.code}`} className="text-section font-bold">
              {g.subject.name}
              <span className="report-print-only">：考前重點</span>
            </h2>
            <button type="button" onClick={() => print(g.subject.code)} aria-label={`列印${g.subject.name}`} className={btn('link', 'sm', 'report-screen-only')}>
              <Printer aria-hidden="true" className="size-4" />
              列印這一科
            </button>
          </div>
          <WhenNear eager={i === 0}>
            <Loader label="考前重點載入中…" tall>
              {g.units.map((u) => (
                <Points key={u.ref} entry={u} learning={!list.byExams && u.misses === 0 && isLearning(u.ref)} />
              ))}
            </Loader>
          </WhenNear>
        </section>
      ))}
      {batches > 1 && (
        <button
          type="button"
          onClick={() => {
            setBatch(at + 1);
            top.current?.focus({ preventScroll: true });
            top.current?.scrollIntoView({ block: 'start' });
          }}
          className={btn('secondary', 'lg', 'report-screen-only')}
        >
          換一批
        </button>
      )}
      <p className="mt-6 text-meta text-muted">{CONTENT_NOTE}</p>
    </>
  );
}

export default function LastPage() {
  return (
    <article data-report-print="">
      <title>{`考前重點｜${APP_NAME}`}</title>
      <header className="report-screen-only mb-5">
        <Link to={REVIEW_PATH} className={btn('link', 'sm', 'lg:mb-1')}>
          單元複習
        </Link>
        <h1 className="text-title lg:text-title-lg">考前重點</h1>
        <p className="mt-1 text-muted">每個單元五點，考前最後看一次。</p>
      </header>
      <div className="report-screen-only">
        <StudyNotice />
      </div>
      <Loader label="單元清單載入中…" tall>
        <Body />
      </Loader>
    </article>
  );
}
