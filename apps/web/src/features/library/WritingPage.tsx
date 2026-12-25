/** 一題國寫（/zh/writing/:id）：題目、構思步驟、自己寫（存在這台裝置）、示範與自我檢核。沒有 AI 批改，也沒有分數。 */
import { use, useId, useState } from 'react';
import { btn } from '../../components/ui/buttons';
import { Section } from '../../components/ui/Card';
import { Check } from '../../components/ui/Check';
import { labelCls, textareaCls } from '../../components/ui/fields';
import { Reveal } from '../review/components';
import { Loader } from '../review/Loader';
import { loadQuiz, loadWriting, type WritingTask } from './data';
import { BackLink, CheckNote, NotFound, NotStored, Related, WRITING_NOTE, pageTitle } from './parts';
import { Practice } from './Practice';
import { charCount, libraryState, saveDraft, useLibrary } from './store';

const Prose = ({ text, className = '' }: { text: string; className?: string }) => (
  <div className={`space-y-3 leading-loose break-words ${className}`}>
    {text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
  </div>
);

function Answer({ label, value, limit, rows, onChange }: { label: string; value: string; limit: { chars: number; lines: number } | null; rows: number; onChange: (v: string) => void }) {
  const id = useId();
  const n = charCount(value);
  const over = limit !== null && n > limit.chars;
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      <textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-n`} className={textareaCls} />
      <p id={`${id}-n`} className={`mt-1 text-meta tabular-nums ${over ? 'text-bad' : 'text-muted'}`}>
        {n} 字{limit && `（限 ${limit.chars} 字以內，約 ${limit.lines} 行）${over ? `，多了 ${n - limit.chars} 字` : ''}`}，含標點、不含空白
      </p>
    </div>
  );
}

function Draft({ w }: { w: WritingTask }) {
  // 直接讀寫存起來的那一份：同一題開兩個分頁時，另一頁寫的字會跟著出現，不會被舊的蓋掉。
  const draft = useLibrary().drafts[w.id] ?? { q1: '', body: '' };
  const [stored, setStored] = useState(true);
  const change = (part: Partial<typeof draft>) => {
    setStored(saveDraft(w.id, { ...(libraryState().drafts[w.id] ?? draft), title: w.title, ...part }));
  };
  return (
    <div className="space-y-5">
      <NotStored show={!stored} />
      {w.prompt.q1 && <Answer label="問題（一）" value={draft.q1} limit={w.limits.q1} rows={4} onChange={(q1) => change({ q1 })} />}
      <Answer label={w.prompt.q1 ? '問題（二）' : '全文'} value={draft.body} limit={w.limits.body} rows={14} onChange={(body) => change({ body })} />
      <p className="text-meta text-muted">邊寫邊存在這台裝置，不會送出去。也可以寫在稿紙上，比較接近考試。</p>
    </div>
  );
}

function SelfCheck({ w }: { w: WritingTask }) {
  const [on, setOn] = useState<readonly number[]>([]);
  return (
    <fieldset className="min-w-0">
      <legend className="text-meta text-muted">寫完再勾，做到 {on.length}／{w.self_check.length} 項</legend>
      {w.self_check.map((c, i) => (
        <Check key={i} checked={on.includes(i)} onChange={(e) => setOn(e.target.checked ? [...on, i] : on.filter((x) => x !== i))} labelClassName="items-start! py-2" label={<><span className="font-semibold">{c.aspect}：</span>{c.question}</>} />
      ))}
    </fieldset>
  );
}

/** 審題的選擇題，按下才下載。 */
function Warmup({ w }: { w: WritingTask }) {
  const [on, setOn] = useState(false);
  if (!on) return <button type="button" onClick={() => setOn(true)} className={btn('secondary', 'md')}>做 {w.n} 題審題練習</button>;
  return <Loader label="題目載入中…"><Practice id={w.id} title={w.title} load={loadQuiz(w.id)} focus /></Loader>;
}

function Content({ promise }: { promise: Promise<WritingTask | null> }) {
  const w = use(promise);
  if (!w) return <NotFound what="這一題" kind="writing" />;
  const minutes = w.plan_steps.reduce((n, s) => n + s.minutes, 0);
  return (
    <>
      <title>{pageTitle(w.title)}</title>
      <h1 className="text-title lg:text-title-lg">{w.title}</h1>
      <p className="text-muted">{w.task === 'analytic' ? '知性題' : '情意題'}・{w.theme}・{w.points}</p>
      <p className="mt-1 text-meta text-muted">{WRITING_NOTE}</p>
      <div className="mt-6 space-y-10">
        <Section title="題目" divided={false}>
          <div className="space-y-4">
            {w.material.map((m, i) => (
              <div key={i} className="rounded-control bg-surface-2 p-4">
                {m.label && <p className="font-semibold">{m.label}</p>}
                <Prose text={m.text} />
              </div>
            ))}
            {w.prompt.q1 && <p><span className="font-semibold">問題（一）</span>{w.prompt.q1}</p>}
            <p>{w.prompt.q1 && <span className="font-semibold">問題（二）</span>}{w.prompt.body}</p>
            {w.material_note && <p className="text-meta text-muted">{w.material_note}</p>}
          </div>
        </Section>
        <Section title="題目要你做的事">
          <ul className="list-disc space-y-1 pl-5">{w.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
        </Section>
        {w.n > 0 && <Section title="先確認有沒有看懂題目"><Warmup w={w} /></Section>}
        <Section title="構思步驟" note={`照時間走，一共約 ${minutes} 分鐘`}>
          <ol className="divide-y divide-line">
            {w.plan_steps.map((s, i) => (
              <li key={i} className="py-3">
                <p className="font-semibold">{i + 1}. {s.step}<span className="ml-2 text-meta font-normal text-muted">{s.minutes} 分鐘</span></p>
                <p>{s.do}</p>
              </li>
            ))}
          </ol>
        </Section>
        <Section title="自己寫"><Draft w={w} /></Section>
        <Section title="自我檢核"><SelfCheck w={w} /></Section>
        <Section title="可以走的方向" note="先自己想過再看">
          <Reveal label="看立意與大綱" name={w.title}>
            <ul className="divide-y divide-line">
              {w.outlines.map((o) => (
                <li key={o.title} className="space-y-1 py-3">
                  <p className="font-semibold">{o.title}</p>
                  <p>{o.claim}</p>
                  <ul className="list-disc pl-5">{o.points.map((p) => <li key={p}>{p}</li>)}</ul>
                  <p className="text-meta text-muted">適合：{o.fit}　小心：{o.risk}</p>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 font-semibold">容易離題</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">{w.off_topic.map((x) => <li key={x.idea}>{x.idea}<span className="text-muted">{x.why}</span></li>)}</ul>
          </Reveal>
        </Section>
        <Section title="示範" note="寫完再看，比較自己和示範的差別">
          <div className="space-y-3">
            {w.samples.map((s) => (
              <Reveal key={s.level} label={`看示範：${s.level}`} name={w.title}>
                <article className="space-y-4 border-l-3 border-line-strong pl-4">
                  {s.q1 && <div><h3 className="font-semibold">問題（一）</h3><Prose text={s.q1} /></div>}
                  <div>{s.q1 && <h3 className="font-semibold">問題（二）</h3>}<Prose text={s.body} /></div>
                  <div>
                    <h3 className="font-semibold">好在哪裡</h3>
                    <ul className="mt-1 space-y-2">{s.commentary.map((c, i) => <li key={i}>「{c.quote}」<span className="block text-muted">{c.note}</span></li>)}</ul>
                  </div>
                  <p><span className="font-semibold">下一步：</span>{s.next_step}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </Section>
      </div>
      <Related record={w} />
      <CheckNote record={w} questions={w.n} />
    </>
  );
}
const Load = ({ id }: { id: string }) => <Content promise={loadWriting(id)} />;

export default function WritingPage({ id }: { id: string }) {
  return (
    <article>
      <BackLink kind="writing" />
      <Loader label="題目載入中…" tall>
        <Load id={id} />
      </Loader>
    </article>
  );
}
