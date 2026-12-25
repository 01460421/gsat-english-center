/**
 * 一題：題目 → 三層提示 → 對答案 → 說明。批改在這台裝置上，不連網路。
 * 看不懂的輸入不算作答；看過提示、重複看到的題都照實告訴呼叫端，由進度程式決定算不算。
 * 對過答案後焦點移到結果標題，Enter 到下一題。鍵盤：1–5 或 A–E 選，Enter 對答案，H 提示。
 */
import { gradeFoundation, type FoundationAnswer, type FoundationItem, type FoundationResult, type SkillId, type Step } from '@gsat/shared/foundation';
import { wrongSkill, type SkillFile } from '@gsat/shared/foundation/engine';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { btn, buttonRowCls } from '../../../components/ui/buttons';
import { insetBoxCls } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { isModalOpen, useHotkeys, type HotkeyDef } from '../../../lib/hotkeys';
import { singleKeysEnabled } from '../../../lib/desktopPrefs';
import { useIsDesktop } from '../../../lib/media';
import { AnswerInput, toggleOption } from './AnswerInputs';
import { Inline, Md } from './Md';
import { FigureView, Passage, Steps } from './Pieces';

export interface ItemOutcome {
  correct: boolean;
  /** 沒有作答：找起點按「還沒學過」，練習按「不會，看做法」。 */
  unknown: boolean;
  hints: number;
  wrongSkill: SkillId | null;
  seconds: number;
}
export interface ItemCardProps {
  item: FoundationItem;
  file: SkillFile;
  /** 對完答案。存進度在這裡做：看說明看到一半關掉也不會丟。 */
  onAnswer: (o: ItemOutcome) => void;
  onNext: () => void;
  nextLabel: string;
  /** 找起點：不顯示對錯與提示，按了直接到下一題，另有「還沒學過」。 */
  silent?: boolean;
  /** 補一步：前面做好的步驟。 */
  given?: readonly Step[];
  /** 題目上面的一行小字。 */
  note?: ReactNode;
  /** 看過的題：做對也不推進，先講清楚。 */
  seen?: boolean;
  /** 換到這一題時：焦點沒有地方去就放到這一題，捲過頭的就捲回題目開頭（上一題的說明很長時，下一題會從中間開始）。 */
  grab?: boolean;
}

const INTERACTIVE = 'a,button,input,select,textarea,summary,[role="button"],[contenteditable]';
const HINT_LABELS = ['看哪裡', '用什麼判斷', '做到哪一步'] as const;

/** 標準答案寫成一行字。 */
export function answerText(item: FoundationItem): string {
  switch (item.kind) {
    case 'single':
      return `（${item.answer}）${item.options.find((o) => o.key === item.answer)?.text ?? ''}`;
    case 'multi':
      return item.answer.map((k) => `（${k}）`).join('');
    case 'number': {
      const [n, d] = item.answer.split('/');
      const v = d === undefined ? `$${n}$` : `$${n!.startsWith('-') ? '-' : ''}\\frac{${n!.replace('-', '')}}{${d}}$`;
      return item.unit ? `${v} ${item.unit.answer}` : v;
    }
    case 'text':
      return item.accepted[0]!;
    case 'order':
      return item.answer.map((k) => item.entries.find((e) => e.key === k)!.text).join(item.lang === 'en' ? ' → ' : '　→　');
  }
}
const HEADINGS: Record<'wrong' | 'unit' | 'reduce' | 'unreadable', string> = { wrong: '再看一次這一步', unit: '數字對了，單位再看一次', reduce: '數字對了，還可以再約分', unreadable: '' };

export function ItemCard({ item, file, onAnswer, onNext, nextLabel, silent = false, given, note, seen = false, grab = false }: ItemCardProps) {
  const [answer, setAnswer] = useState<FoundationAnswer | null>(null);
  const [result, setResult] = useState<FoundationResult | null>(null);
  const [hints, setHints] = useState(0);
  const [bad, setBad] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const started = useRef(Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const desktop = useIsDesktop();
  const done = result !== null;
  // 排序題不動也可以交：畫面上的順序就是答案。
  const ready: FoundationAnswer | null = answer ?? (item.kind === 'order' ? { kind: 'order', keys: item.entries.map((e) => e.key) } : null);

  const finish = (r: FoundationResult, unknown: boolean): void => {
    setResult(r);
    setGaveUp(unknown);
    onAnswer({ correct: r.ok, unknown, hints, wrongSkill: ready && !r.ok && !unknown ? wrongSkill(item, ready, r) : null, seconds: (Date.now() - started.current) / 1000 });
    if (silent) onNext();
  };
  const submit = (e?: FormEvent): void => {
    e?.preventDefault();
    if (done) return;
    if (!ready) {
      setBad(true);
      return;
    }
    const r = gradeFoundation(item, ready);
    if (!r.ok && r.reason === 'unreadable') {
      setBad(true);
      return;
    }
    setBad(false);
    finish(r, false);
  };
  useEffect(() => {
    if (done && !silent) heading.current?.focus();
  }, [done, silent]);

  useEffect(() => {
    if (!grab || !root.current) return;
    if (document.activeElement === document.body || document.activeElement === null) root.current.focus({ preventScroll: true });
    if (root.current.getBoundingClientRect().top < 0) root.current.scrollIntoView({ block: 'start' });
  }, [grab]);

  const keys = useMemo<HotkeyDef[]>(() => {
    if (done) return [{ keys: ['enter'], description: '下一題', group: '這一頁', listOnly: true, run: () => undefined }];
    const choice = item.kind === 'single' || item.kind === 'multi';
    return [
      ...(choice
        ? item.options.map((o, i): HotkeyDef => ({ keys: [String(i + 1), o.key.toLowerCase()], description: `選 ${o.key}`, group: '這一頁', run: () => setAnswer((a) => toggleOption(item, a, i)) }))
        : []),
      { keys: ['enter'], description: '對答案', group: '這一頁', listOnly: true, run: () => undefined },
      ...(silent ? [] : [{ keys: ['h'], description: '看提示', group: '這一頁', run: () => setHints((n) => Math.min(3, n + 1)) } satisfies HotkeyDef]),
    ];
  }, [done, item, silent]);
  useHotkeys(keys, { enabled: desktop });
  // 用按鍵選的時候焦點不在表單裡（在頁面上，或在剛換過來的標題上），Enter 也要能對答案；焦點在按鈕、連結、輸入框上時照原生的作用。
  useEffect(() => {
    if (!desktop || done) return;
    const on = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.repeat || e.isComposing || isModalOpen() || (e.target instanceof Element && e.target.closest(INTERACTIVE) !== null)) return;
      form.current?.requestSubmit();
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [desktop, done]);

  const passage = item.passage ? file.passages?.[item.passage] : undefined;
  return (
    <div ref={root} tabIndex={-1} className="scroll-mt-20 space-y-5 outline-none">
      {note && <p className="text-meta text-muted">{note}</p>}
      {given && given.length > 0 && (
        <div className={insetBoxCls}>
          <p className="mb-3 text-meta font-semibold text-muted">前面的步驟已經做好了</p>
          <Steps steps={given} />
        </div>
      )}
      <form ref={form} onSubmit={submit} className="space-y-5">
        {passage && <Passage passage={passage} />}
        <div data-testid="stem">
          <Md text={item.stem} lang={item.lang} className="text-lg" />
        </div>
        {item.figure && <FigureView figure={item.figure} subject={file.subject} />}
        <AnswerInput
          item={item}
          answer={ready}
          done={done}
          reveal={!silent}
          onChange={(a) => {
            setAnswer(a);
            setBad(false);
          }}
        />
        {bad && (
          <p role="alert" className="text-meta font-semibold text-bad">
            {answer ? '看不懂這個寫法，請再輸入一次。這次不算作答。' : `${item.kind === 'number' ? '先填答案' : item.kind === 'text' ? '先寫下答案' : '先選一個'}，再按「${silent ? '下一題' : '對答案'}」。${silent ? '沒學過就按「還沒學過」。' : '不會的話，可以看提示。'}`}
          </p>
        )}
        {hints > 0 && !done && (
          <ol className={`${insetBoxCls} space-y-2.5`} aria-label="提示">
            {item.hints.slice(0, hints).map((h, i) => (
              <li key={i}>
                <p className="text-meta font-semibold text-muted">
                  第 {i + 1} 層：{HINT_LABELS[i]}
                </p>
                <Md text={h} />
              </li>
            ))}
          </ol>
        )}
        {!done && (
          <div className={buttonRowCls}>
            <button type="submit" className={btn('primary', 'lg')}>
              {silent ? '下一題' : '對答案'}
            </button>
            {!silent && hints < 3 && (
              <button type="button" onClick={() => setHints(hints + 1)} className={btn('ghost', 'lg')}>
                {hints === 0 ? '看提示' : `第 ${hints + 1} 層提示`}
              </button>
            )}
            {silent && (
              <button type="button" onClick={() => finish({ ok: false, reason: 'wrong' }, true)} className={btn('secondary', 'lg')}>
                還沒學過
              </button>
            )}
            {!silent && hints > 0 && (
              <button type="button" onClick={() => finish({ ok: false, reason: 'wrong' }, true)} className={btn('ghost', 'lg')}>
                不會，看做法
              </button>
            )}
          </div>
        )}
        {!done && desktop && (item.kind === 'single' || item.kind === 'multi') && singleKeysEnabled() && (
          <p className="text-meta text-muted">
            鍵盤：按 1–{item.options.length} 或 A–{item.options.at(-1)!.key} 選，Enter {silent ? '下一題' : '對答案'}。
          </p>
        )}
      </form>
      <div aria-live="polite">
        {done && !silent && (
          <div className="space-y-5 border-t border-line pt-5" data-testid="feedback" data-ok={result.ok}>
            <h2
              ref={heading}
              tabIndex={-1}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.repeat) return;
                e.preventDefault();
                onNext();
              }}
              className={`text-section font-bold outline-none ${result.ok ? 'text-ok' : 'text-fg'}`}
            >
              {result.ok ? '答對了' : gaveUp ? '這一題這樣做' : HEADINGS[result.reason]}
            </h2>
            {!gaveUp && <Why item={item} answer={ready!} result={result} />}
            {gaveUp && <p className="text-muted">先看懂每一步在做什麼就好，下一題會換一個數字或換一種問法。</p>}
            {result.ok && result.note === 'reduce' && <p className="text-meta text-muted">數值正確。最後可以再約分成最簡分數。</p>}
            {result.ok && hints > 0 && <p className="text-meta text-muted">看了 {hints} 層提示後做出來。下次試試不看提示。</p>}
            {result.ok && seen && <p className="text-meta text-muted">這一題以前做過，所以不算新的紀錄。</p>}
            <div>
              <p className="text-meta font-semibold text-muted">答案</p>
              <Md text={answerText(item)} lang={item.lang === 'en' && item.kind !== 'number' ? 'en' : undefined} className="text-lg" />
            </div>
            {result.ok ? (
              <Disclosure summary="看步驟">
                <div className="pb-2">
                  <Steps steps={item.steps} />
                </div>
              </Disclosure>
            ) : (
              <Steps steps={item.steps} />
            )}
            {(item.kind === 'single' || item.kind === 'multi') && (
              <Disclosure summary="每個選項的說明">
                <ul className="space-y-3 pb-2">
                  {item.options.map((o) => (
                    <li key={o.key} className="flex gap-2">
                      <span className="shrink-0 font-semibold">（{o.key}）</span>
                      <Md text={o.note} className="flex-1" />
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
            <button type="button" onClick={onNext} className={btn('primary', 'lg', 'max-sm:w-full')}>
              {nextLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 這一次的錯在哪：對得到已知的錯法才說，對不到就只給步驟，不猜。 */
function Why({ item, answer, result }: { item: FoundationItem; answer: FoundationAnswer; result: FoundationResult }) {
  if (result.ok) return null;
  if (result.trap) return <Md text={result.trap.note} />;
  if (item.kind === 'number' && result.reason === 'unit' && item.unit)
    return (
      <p>
        單位要用 <Inline text={item.unit.answer} />。
      </p>
    );
  const wrong =
    item.kind === 'single' && answer.kind === 'single'
      ? item.options.filter((o) => o.key === answer.key)
      : item.kind === 'multi' && answer.kind === 'multi'
        ? item.options.filter((o) => answer.keys.includes(o.key) !== item.answer.includes(o.key))
        : [];
  if (wrong.length === 0) return null;
  return (
    <ul className="space-y-3">
      {wrong.map((o) => (
        <li key={o.key}>
          <p className="text-meta font-semibold text-muted">
            {item.kind === 'multi' && item.answer.includes(o.key) ? `漏了（${o.key}）` : `你選（${o.key}）`}
          </p>
          <Md text={o.note} />
        </li>
      ))}
    </ul>
  );
}
