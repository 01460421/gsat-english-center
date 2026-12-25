/** 英文找起點前的 4 個單字：從參考詞彙的前四級各抽一個。可以跳過；不寫進單字進度。 */
import { use, useEffect, useMemo, useRef, useState } from 'react';
import { btn, buttonRowCls } from '../../../components/ui/buttons';
import { OptionList, OptionRow } from '../../../components/ui/OptionRow';
import { loadVocabIndex, type VocabIndexEntry } from '../../../data/vocab';
import { newSeed } from '../store';

export interface WordQuestion {
  word: string;
  answer: string;
  options: string[];
}
const firstSense = (e: VocabIndexEntry): string => e.zh.split(/[,，;；]/)[0]!.trim();
/** 固定的亂數種子 → 4 題；選項是同一級、同詞類的別的字，意思互不重複。 */
export function quickWords(entries: readonly VocabIndexEntry[], seed: number): WordQuestion[] {
  let s = seed >>> 0;
  const rnd = (n: number): number => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return s % n;
  };
  return ([1, 2, 3, 4] as const).flatMap((level) => {
    const pool = entries.filter((e) => e.level === level && /^[a-z]{4,}$/.test(e.word) && firstSense(e) !== '' && firstSense(e).length <= 8);
    if (pool.length < 4) return [];
    const it = pool[rnd(pool.length)]!;
    const answer = firstSense(it);
    // 意思有重疊的字不能當選項：兩個都說得通就不公平。
    const senses = (e: VocabIndexEntry): string[] => e.zh.split(/[,，;；]/).map((x) => x.trim());
    const near = pool.filter((e) => e.word !== it.word && e.pos[0] === it.pos[0] && !senses(e).some((x) => senses(it).some((y) => x.includes(y) || y.includes(x))));
    const wrong = new Set<string>();
    for (let i = 0; i < 60 && wrong.size < 3 && near.length > 0; i++) wrong.add(firstSense(near[rnd(near.length)]!));
    if (wrong.size < 3) return [];
    const options = [...wrong];
    options.splice(rnd(4), 0, answer);
    return [{ word: it.word, answer, options }];
  });
}

export default function QuickWords({ onDone }: { onDone: (miss: number) => void }) {
  const { entries } = use(loadVocabIndex());
  const list = useMemo(() => quickWords(entries, newSeed()), [entries]);
  const [at, setAt] = useState(0);
  const [miss, setMiss] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const q = list[at];
  // 一進來「開始」那顆按鈕就不見了，換下一個字時整張也會換掉：焦點接到這個字。
  const ask = useRef<HTMLParagraphElement>(null);
  useEffect(() => ask.current?.focus({ preventScroll: true }), [at]);
  const next = (wrong: boolean): void => {
    const n = miss + (wrong ? 1 : 0);
    if (at + 1 >= list.length) onDone(n);
    else {
      setMiss(n);
      setPick(null);
      setAt(at + 1);
    }
  };
  if (!q)
    return (
      <button type="button" onClick={() => onDone(0)} className={btn('primary', 'lg')}>
        繼續
      </button>
    );
  return (
    <form
      key={at}
      onSubmit={(e) => {
        e.preventDefault();
        if (pick !== null) next(pick !== q.answer);
      }}
      className="space-y-4"
    >
      <p className="text-meta text-muted">第 {at + 1} 個，共 {list.length} 個</p>
      <p ref={ask} tabIndex={-1} className="outline-none">
        <span lang="en" className="font-exam text-title">
          {q.word}
        </span>{' '}
        是什麼意思？
      </p>
      <OptionList label={`${q.word} 的意思`}>
        {q.options.map((o, i) => (
          <OptionRow key={o} name={`quick-${at}`} value={o} letter={'ABCD'[i]!} checked={pick === o} onChange={() => setPick(o)} exam={false}>
            {o}
          </OptionRow>
        ))}
      </OptionList>
      <div className={buttonRowCls}>
        <button type="submit" disabled={pick === null} className={btn('primary', 'lg')}>
          下一個
        </button>
        <button type="button" onClick={() => next(true)} className={btn('secondary', 'lg')}>
          不知道
        </button>
        <button type="button" onClick={() => onDone(0)} className={btn('ghost', 'lg')}>
          跳過單字
        </button>
      </div>
    </form>
  );
}
