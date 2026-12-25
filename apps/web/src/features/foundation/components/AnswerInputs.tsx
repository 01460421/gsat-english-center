/** 五種作答方式的輸入。答案的形狀是 FoundationAnswer；還沒作答是 null。 */
import type { FoundationAnswer, FoundationItem } from '@gsat/shared/foundation';
import { ArrowDown, ArrowUp, Delete } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { fieldCls, labelCls } from '../../../components/ui/fields';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
import { useIsDesktop } from '../../../lib/media';
import { Inline } from './Md';

export interface InputProps {
  item: FoundationItem;
  answer: FoundationAnswer | null;
  onChange: (a: FoundationAnswer | null) => void;
  /** 對過答案了：不能再改。 */
  done: boolean;
  /** 找起點時不顯示對錯。 */
  reveal: boolean;
}

export function AnswerInput(p: InputProps) {
  switch (p.item.kind) {
    case 'single':
    case 'multi':
      return <Choices {...p} />;
    case 'number':
      return <NumberInput {...p} />;
    case 'text':
      return <TextInput {...p} />;
    case 'order':
      return <OrderInput {...p} />;
  }
}

/** 按第 n 個選項（鍵盤 1–5）。 */
export function toggleOption(item: FoundationItem, answer: FoundationAnswer | null, n: number): FoundationAnswer | null {
  if (item.kind !== 'single' && item.kind !== 'multi') return answer;
  const o = item.options[n];
  if (!o) return answer;
  if (item.kind === 'single') return { kind: 'single', key: o.key };
  const keys = answer?.kind === 'multi' ? answer.keys : [];
  const next = keys.includes(o.key) ? keys.filter((k) => k !== o.key) : [...keys, o.key];
  return next.length > 0 ? { kind: 'multi', keys: next } : null;
}

function Choices({ item, answer, onChange, done, reveal }: InputProps) {
  const name = useId();
  if (item.kind !== 'single' && item.kind !== 'multi') return null;
  const picked = answer?.kind === 'single' ? [answer.key] : answer?.kind === 'multi' ? answer.keys : [];
  const right = item.kind === 'single' ? [item.answer] : item.answer;
  const type = item.kind === 'single' ? 'radio' : 'checkbox';
  const result = (key: string): OptionResult => (picked.includes(key) ? (right.includes(key) ? 'correct' : 'wrong') : right.includes(key) ? 'missed' : 'neutral');
  return (
    <div>
      {item.kind === 'multi' && !done && <p className="mb-1 text-meta text-muted">可以選不只一個，全部選對才算對。</p>}
      <OptionList type={type} label="選項">
        {item.options.map((o, i) => (
          <OptionRow
            key={o.key}
            type={type}
            name={name}
            value={o.key}
            letter={o.key}
            checked={picked.includes(o.key)}
            disabled={done}
            exam={item.lang === 'en'}
            {...(done && reveal ? { result: result(o.key) } : {})}
            onChange={() => onChange(toggleOption(item, answer, i))}
          >
            <Inline text={o.text} />
          </OptionRow>
        ))}
      </OptionList>
    </div>
  );
}

// ───────────────────────── 數字 ─────────────────────────

const PAD = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', '.'] as const;
const flip = (s: string): string => (s.startsWith('-') ? s.slice(1) : `-${s}`);

/**
 * 手機用站內的小鍵盤（不叫出系統鍵盤，題目才不會被蓋住）；桌機直接打字。
 * 分數分上下兩格；直接打 3/4 也可以。
 */
function NumberInput({ item, answer, onChange, done }: InputProps) {
  const desktop = useIsDesktop();
  const id = useId();
  const [frac, setFrac] = useState(false);
  const [top, setTop] = useState('');
  const [bottom, setBottom] = useState('');
  const [unit, setUnit] = useState<string | undefined>(undefined);
  const [on, setOn] = useState<'top' | 'bottom'>('top');
  const topRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLInputElement>(null);
  if (item.kind !== 'number') return null;
  const units = item.unit?.choices;
  const emit = (t: string, b: string, f: boolean, u: string | undefined): void => {
    const ready = t !== '' && t !== '-' && (!f || b !== '') && (!units || u !== undefined);
    onChange(ready ? { kind: 'number', value: f ? `${t}/${b}` : t, ...(u !== undefined && { unit: u }) } : null);
  };
  const put = (which: 'top' | 'bottom', value: string): void => {
    const v = value.replace(/[^\d.,/\-−－+０-９．／ ]/g, '').slice(0, 20);
    if (which === 'top') setTop(v);
    else setBottom(v);
    emit(which === 'top' ? v : top, which === 'bottom' ? v : bottom, frac, unit);
  };
  const which = frac ? on : 'top';
  const value = which === 'top' ? top : bottom;
  const press = (k: string): void => {
    if (k === '±') put('top', flip(top));
    else if (k === '.' && value.includes('.')) return;
    else put(which, value + k);
  };
  const box = (w: 'top' | 'bottom', label: string) => (
    <input
      ref={w === 'top' ? topRef : bottomRef}
      id={`${id}-${w}`}
      type="text"
      inputMode={desktop ? 'text' : 'none'}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      aria-label={label}
      value={w === 'top' ? top : bottom}
      readOnly={done}
      onFocus={() => setOn(w)}
      onChange={(e) => put(w, e.target.value)}
      className={`${fieldCls} text-center text-lg tabular-nums ${frac && which === w && !done ? 'border-primary' : ''}`}
    />
  );
  return (
    <div className="max-w-sm space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-40 min-w-0">
          {box('top', frac ? '分子' : '你的答案')}
          {frac && (
            <>
              <div aria-hidden="true" className="my-1.5 border-t-2 border-fg" />
              {box('bottom', '分母')}
            </>
          )}
        </div>
        {!done && (
          <button
            type="button"
            aria-pressed={frac}
            onClick={() => {
              setFrac(!frac);
              setOn(frac ? 'top' : 'bottom');
              emit(top, bottom, !frac, unit);
              if (!frac) requestAnimationFrame(() => (top === '' ? topRef : bottomRef).current?.focus());
            }}
            className={btn(frac ? 'primary' : 'secondary', 'sm')}
          >
            分數
          </button>
        )}
      </div>
      {units && (
        <fieldset disabled={done}>
          <legend className={labelCls}>單位</legend>
          <div className="flex flex-wrap gap-2">
            {units.map((u) => (
              <label key={u} className={`inline-flex min-h-11 cursor-pointer items-center rounded-control border px-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-(--focus-ring) ${unit === u ? 'border-primary bg-primary-soft font-semibold' : 'border-line-strong'}`}>
                <input
                  type="radio"
                  name={`${id}-unit`}
                  checked={unit === u}
                  onChange={() => {
                    setUnit(u);
                    emit(top, bottom, frac, u);
                  }}
                  className="sr-only"
                />
                <Inline text={u} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!done && !desktop && (
        <div role="group" aria-label="數字鍵盤" className="grid grid-cols-4 gap-1.5">
          <div className="col-span-3 grid grid-cols-3 gap-1.5">
            {PAD.map((k) => (
              <button key={k} type="button" onClick={() => press(k)} aria-label={k === '±' ? '正負號' : k === '.' ? '小數點' : k} className={btn('secondary', 'md', 'min-h-12 px-0 text-lg tabular-nums')}>
                {k}
              </button>
            ))}
          </div>
          <button type="button" aria-label="刪一個字" onClick={() => put(which, value.slice(0, -1))} className={btn('secondary', 'md', 'h-full px-0')}>
            <Delete aria-hidden="true" className="size-5" />
          </button>
        </div>
      )}
      {answer === null && units && top !== '' && !done && <p className="text-meta text-muted">也要選單位。</p>}
    </div>
  );
}

function TextInput({ item, answer, onChange, done }: InputProps) {
  const id = useId();
  return (
    <div className="max-w-md">
      <label htmlFor={id} className={labelCls}>
        你的答案
      </label>
      <input
        id={id}
        type="text"
        lang={item.lang}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={answer?.kind === 'text' ? answer.text : ''}
        readOnly={done}
        maxLength={120}
        onChange={(e) => onChange(e.target.value.trim() === '' ? null : { kind: 'text', text: e.target.value })}
        className={`${fieldCls} text-lg ${item.lang === 'en' ? 'font-exam' : ''}`}
      />
    </div>
  );
}

function OrderInput({ item, answer, onChange, done, reveal }: InputProps) {
  const [said, setSaid] = useState('');
  const refs = useRef(new Map<string, HTMLButtonElement>());
  if (item.kind !== 'order') return null;
  const keys = answer?.kind === 'order' ? answer.keys : item.entries.map((e) => e.key);
  const move = (i: number, by: -1 | 1): void => {
    const next = [...keys];
    const [k] = next.splice(i, 1);
    next.splice(i + by, 0, k!);
    onChange({ kind: 'order', keys: next });
    setSaid(`移到第 ${i + by + 1} 個`);
    // 移到頭或尾時，原本那顆按鈕會停用：焦點換到同一列的另一顆。
    const at = i + by;
    const dir = by === -1 ? (at === 0 ? 'down' : 'up') : at === keys.length - 1 ? 'up' : 'down';
    requestAnimationFrame(() => refs.current.get(`${k}-${dir}`)?.focus());
  };
  return (
    <div>
      {!done && <p className="mb-2 text-meta text-muted">按右邊的箭頭，排出正確的順序。</p>}
      <ol className="divide-y divide-line border-y border-line">
        {keys.map((k, i) => {
          const right = item.answer[i] === k;
          return (
            <li key={k} className={`flex items-center gap-3 py-2 ${done && reveal ? (right ? 'bg-ok-soft px-2' : 'bg-bad-soft px-2') : ''}`}>
              <span className="w-5 shrink-0 text-center text-meta text-muted tabular-nums">{i + 1}</span>
              <span lang={item.lang} className={`min-w-0 flex-1 text-lg ${item.lang === 'en' ? 'font-exam' : ''}`}>
                <Inline text={item.entries.find((e) => e.key === k)!.text} />
              </span>
              {done && reveal ? (
                <span className={`shrink-0 text-meta font-semibold ${right ? 'text-ok' : 'text-bad'}`}>{right ? '位置對' : `應該是第 ${item.answer.indexOf(k) + 1} 個`}</span>
              ) : (
                !done && (
                  <span className="flex shrink-0 gap-1">
                    {(['up', 'down'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        ref={(el) => {
                          if (el) refs.current.set(`${k}-${dir}`, el);
                        }}
                        disabled={dir === 'up' ? i === 0 : i === keys.length - 1}
                        aria-label={`第 ${i + 1} 個${dir === 'up' ? '上移' : '下移'}`}
                        onClick={() => move(i, dir === 'up' ? -1 : 1)}
                        className={btn('secondary', 'icon')}
                      >
                        {dir === 'up' ? <ArrowUp aria-hidden="true" className="size-4" /> : <ArrowDown aria-hidden="true" className="size-4" />}
                      </button>
                    ))}
                  </span>
                )
              )}
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}
