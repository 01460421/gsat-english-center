/**
 * 「你準備哪一個考試、哪一年？」（docs/design/one-study.md §1.6）：全站只問這一次，回答過（含「先不選」）就不再出現，之後在設定改。
 * 沒選就不猜：不排考前複習，也不縮短間隔（examDate.ts）。
 */
import { GSAT_116_FIRST_DATE, GSAT_116_LAST_DATE, type TutorPrefs } from '@gsat/shared';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { ChoiceChip } from '../../components/ui/Tabs';
import { addDays, taiwanDay } from '../tutor/day';
import { prefsOf, useRecords, writePrefs } from '../tutor/store';
import { useStudyLock } from './owner';

const OPTIONS = {
  gsat: { label: '116 學測', prefs: { exam: 'gsat', exam_year: 116 } },
  ast: { label: '116 分科', prefs: { exam: 'ast', exam_year: 116 } },
  y117: { label: '117', prefs: { exam: null, exam_year: 117 } },
  y118: { label: '118', prefs: { exam: null, exam_year: 118 } },
  none: { label: '先不選', prefs: { exam: null, exam_year: null } },
} as const satisfies Record<string, { label: string; prefs: Pick<TutorPrefs, 'exam' | 'exam_year'> }>;
type Option = keyof typeof OPTIONS;
const KEYS = Object.keys(OPTIONS) as Option[];

const save = (o: Option, exam_date: string | null = null): boolean => writePrefs({ ...OPTIONS[o].prefs, exam_date, exam_asked: true });
const monthDay = (d: string): string => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`;

function chosen(p: TutorPrefs): Option | null {
  if (p.exam_year === 117) return 'y117';
  if (p.exam_year === 118) return 'y118';
  if (p.exam === 'ast') return 'ast';
  if (p.exam === 'gsat' && p.exam_year === 116) return 'gsat';
  return p.exam_asked && p.exam === null ? 'none' : null;
}

function DateField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="max-w-xs">
      <label htmlFor={id} className={labelCls}>
        分科考試第一天
      </label>
      <input id={id} type="date" min={addDays(taiwanDay(), 1)} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-h`} className={fieldCls} />
      <p id={`${id}-h`} className="mt-1.5 text-meta text-muted">
        可以留空，日期公布後再填。填了之後，複習會排在考試之前。
      </p>
    </div>
  );
}

/** 還沒回答過才出現，放在頁面最上面，不擋下面的內容。 */
export function ExamChoice({ className = 'mb-6' }: { className?: string }) {
  const id = useId();
  const prefs = prefsOf(useRecords());
  const lock = useStudyLock();
  const [asked] = useState(prefs.exam_asked);
  const [date, setDate] = useState('');
  const [done, setDone] = useState<Option | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // 紀錄是別人的時候存不進去，不問。
  if (lock !== null || (asked && !done) || (prefs.exam_asked && !done)) return null;
  const choose = (o: Option) => {
    save(o);
    setDone(o);
    // 按下去的選項會消失：焦點接到結果那一行。
    requestAnimationFrame(() => status.current?.focus({ preventScroll: true }));
  };
  if (done) {
    const line = (
      <p ref={status} tabIndex={-1} role="status" className={`${done === 'ast' ? '' : className} outline-none`}>
        {done === 'none' ? '好，先不選。' : `記下來了：${OPTIONS[done].label}。`}
        <Link to="/settings" className="ml-1 inline-flex min-h-11 items-center underline">
          到設定可以改
        </Link>
      </p>
    );
    if (done !== 'ast') return line;
    // 分科的日期是另外補的：選的那一下已經存好了，不填也可以。
    return (
      <div className={`${className} space-y-3`}>
        {line}
        <DateField value={date} onChange={setDate} />
        <button type="button" disabled={date === ''} onClick={() => writePrefs({ exam_date: date })} className={btn('secondary', 'md')}>
          {date !== '' && prefs.exam_date === date ? '日期存好了' : '存日期'}
        </button>
      </div>
    );
  }
  return (
    <section aria-labelledby={`${id}-t`} className={`${calloutCls} ${className}`}>
      <h2 id={`${id}-t`} className="text-card font-bold">
        你準備哪一個考試、哪一年？
      </h2>
      <p className="mt-1 text-meta text-muted">用來排科目的順序，和考前的複習。不選也能用。</p>
      <div role="group" aria-labelledby={`${id}-t`} className="mt-3 flex flex-wrap gap-2">
        {KEYS.map((o) => (
          <button key={o} type="button" onClick={() => choose(o)} className={btn(o === 'none' ? 'ghost' : 'secondary', 'md')}>
            {OPTIONS[o].label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** 設定頁用的同一題：選了就存，日期也在這裡補。 */
export function ExamFields() {
  const id = useId();
  const prefs = prefsOf(useRecords());
  const now = chosen(prefs);
  return (
    <>
      <fieldset>
        <legend className={labelCls}>準備哪一個考試、哪一年</legend>
        <div className="flex flex-wrap gap-2">
          {KEYS.map((o) => (
            <ChoiceChip key={o} name={id} checked={now === o} onChange={() => save(o)}>
              {OPTIONS[o].label}
            </ChoiceChip>
          ))}
        </div>
        {now === 'gsat' && (
          <p className="mt-2 text-meta text-muted">
            116 學測是 {monthDay(GSAT_116_FIRST_DATE)}到 {monthDay(GSAT_116_LAST_DATE)}，複習會排在考試之前。
          </p>
        )}
      </fieldset>
      {now === 'ast' && <DateField value={prefs.exam_date ?? ''} onChange={(v) => writePrefs({ exam_date: v || null })} />}
    </>
  );
}
