/** 字詞卡的完整內容（卡片頁與翻面後共用）與快速卡的正面問題。 */
import type { ReactNode } from 'react';
import { DataTable } from '../review/components';
import { maskMembers } from './check';
import type { FunctionWord, Idiom, LibraryCard, Lore, WordForm } from './data';
import { QuoteText } from './parts';

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t border-line py-3">
    <h2 className="text-meta font-bold">{title}</h2>
    <div className="mt-1 space-y-2">{children}</div>
  </section>
);
const Zhuyin = ({ text }: { text: string }) => <span className="zh-bopomofo">{text}</span>;

const polarity = (c: Idiom): string => (c.usage.polarity.length === 1 ? `${c.usage.polarity}義` : c.usage.polarity === '依語境' ? '褒貶看語境' : c.usage.polarity);

function IdiomBody({ c }: { c: Idiom }) {
  const o = c.origin;
  return (
    <>
      <p className="pb-1"><Zhuyin text={c.reading} /></p>
      <p className="pb-3 text-card font-semibold">{c.meaning}</p>
      {c.literal && <Block title="逐字看"><p>{c.literal}</p></Block>}
      <Block title="怎麼用">
        <p>{c.example}</p>
        <p className="text-meta text-muted">常用來說：{c.usage.subject}。{polarity(c)}。{c.usage.grammar}。</p>
      </Block>
      <Block title="常見誤用">
        <ul className="space-y-3">
          {c.misuse.map((m, i) => (
            <li key={i}>
              <p><span className="font-semibold">錯：</span>{m.sentence}</p>
              <p className="text-muted">{m.why}</p>
              <p>{m.fix}</p>
            </li>
          ))}
        </ul>
      </Block>
      {([['意思接近', c.near], ['意思相反', c.opposite]] as const).map(([t, list]) => list.length > 0 && (
        <Block key={t} title={t}>
          <ul className="space-y-1.5">{list.map((n) => <li key={n.term}><span className="font-semibold">{n.term}</span>：{n.diff}</li>)}</ul>
        </Block>
      ))}
      {o && (o.quote || o.note) && (
        <Block title={o.status === 'certain' ? '出處' : o.status === 'disputed' ? '出處（說法不一）' : '出處（還沒查到）'}>
          {o.quote && <p><QuoteText q={{ quote: o.quote, go: o.go ?? null, ...(o.from ? { from: o.from } : {}) }} /></p>}
          {o.note && <p>{o.note}</p>}
        </Block>
      )}
    </>
  );
}

function Members({ c }: { c: WordForm }) {
  return (
    <ul className="divide-y divide-line">
      {c.members.map((m, i) => (
        <li key={i} className="flex gap-4 py-2.5">
          <span className="zh-classical shrink-0 text-2xl font-bold">{m.char}</span>
          <span className="min-w-0">
            <span className="block"><Zhuyin text={m.reading} />{m.radical && <span className="ml-3 text-meta text-muted">{m.radical}部</span>}</span>
            <span className="block">{m.meaning}</span>
            <span className="block text-muted">{m.words.join('、')}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
function FormBody({ c }: { c: WordForm }) {
  return (
    <>
      <Members c={c} />
      <Block title="怎麼分辨">
        <p>{c.reason}</p>
        {c.trick && <p><span className="font-semibold">記法：</span>{c.trick}</p>}
      </Block>
      <Block title="容易寫錯、讀錯">
        <ul className="space-y-2">
          {c.traps.map((t, i) => (
            <li key={i}>
              <p><span className="font-semibold">錯：</span>{t.wrong}　<span className="font-semibold">對：</span>{t.right}</p>
              <p className="text-muted">{t.why}</p>
            </li>
          ))}
        </ul>
      </Block>
      {c.either_ok && <Block title="讀音補充"><p>{c.either_ok}</p></Block>}
    </>
  );
}

function WordBody({ c }: { c: FunctionWord }) {
  return (
    <>
      <p className="pb-3">{c.overview}</p>
      <Block title="用法">
        <ol className="list-decimal space-y-4 pl-6">
          {c.senses.map((s) => (
            <li key={s.id}>
              <p className="font-semibold">{s.label}{s.reading && <span className="ml-2 text-meta font-normal text-muted"><Zhuyin text={s.reading} /></span>}</p>
              <p>{s.meaning}</p>
              {s.examples.map((e, i) => <p key={i} className="mt-1"><QuoteText q={e} /></p>)}
              {s.only_one && <p className="text-meta text-muted">{s.only_one}</p>}
            </li>
          ))}
        </ol>
      </Block>
      {c.how_to_tell.length > 0 && <Block title="怎麼分辨"><ul className="list-disc space-y-1 pl-5">{c.how_to_tell.map((h) => <li key={h}>{h}</li>)}</ul></Block>}
    </>
  );
}

function LoreBody({ c }: { c: Lore }) {
  return (
    <>
      <p className="pb-3 text-card font-semibold">{c.summary}</p>
      <Block title="重點"><ul className="list-disc space-y-1.5 pl-5">{c.points.map((p) => <li key={p}>{p}</li>)}</ul></Block>
      {c.table && <Block title="整理"><DataTable table={c.table} label={c.title} /></Block>}
      {c.example && <Block title="例子"><p><QuoteText q={c.example} /></p></Block>}
      {c.confusions.length > 0 && (
        <Block title="容易弄混">
          <ul className="space-y-2">{c.confusions.map((x, i) => <li key={i}><p><span className="font-semibold">錯：</span>{x.wrong}</p><p><span className="font-semibold">對：</span>{x.right}</p></li>)}</ul>
        </Block>
      )}
    </>
  );
}

export function CardBody({ c }: { c: LibraryCard }) {
  switch (c.kind) {
    case 'idioms': return <IdiomBody c={c} />;
    case 'forms': return <FormBody c={c} />;
    case 'words': return <WordBody c={c} />;
    case 'lore': return <LoreBody c={c} />;
  }
}

/** 快速卡：正面先自己想，翻面只給答案和一句理由。turn 是第幾次看這張，同一張下次換一題。 */
export function quickFace(c: LibraryCard, turn: number): { ask: string; front: ReactNode; back: ReactNode } {
  switch (c.kind) {
    case 'idioms':
      return {
        ask: '這個成語是什麼意思？什麼時候用？',
        front: <p className="zh-classical text-hero font-bold">{c.title}</p>,
        back: (
          <>
            <p className="text-card font-semibold">{c.meaning}</p>
            <p className="text-meta text-muted"><Zhuyin text={c.reading} />　{polarity(c)}</p>
            <p>{c.example}</p>
            {c.misuse[0] && <p><span className="font-semibold">常見誤用：</span>{c.misuse[0].sentence}<span className="text-muted">{c.misuse[0].why}</span></p>}
          </>
        ),
      };
    case 'forms': {
      const byReading = c.type === '字音';
      return {
        ask: byReading ? '這幾個詞裡，標出的字怎麼讀？' : '照讀音和意思，寫得出是哪個字嗎？',
        front: (
          <ul className="space-y-1.5 text-xl">
            {c.members.map((m, i) => (
              <li key={i}>
                {byReading ? <><span className="font-bold">{m.char}</span><span className="ml-3">{m.words.slice(0, 2).join('、')}</span></> : <><Zhuyin text={m.reading} /><span className="ml-3">{maskMembers(c, m.meaning)}</span></>}
              </li>
            ))}
          </ul>
        ),
        back: <><Members c={c} /><p>{c.trick ?? c.reason}</p></>,
      };
    }
    case 'words': {
      const d = c.drills[turn % c.drills.length];
      const e = c.senses[turn % c.senses.length];
      const q = d ?? e?.examples[0];
      return {
        ask: `這一句的「${c.title}」是什麼意思或用法？`,
        front: q ? <p className="zh-classical text-xl">「{q.quote}」{q.from && <span className="block text-meta text-muted">{q.from}</span>}</p> : <p className="zh-classical text-hero font-bold">{c.title}</p>,
        back: d ? <><p className="text-card font-semibold">{c.senses.find((s) => s.id === d.answer)?.label}</p><p>{d.why}</p></> : <><p className="text-card font-semibold">{e?.label}</p><p>{e?.meaning}</p></>,
      };
    }
    case 'lore': {
      const q = c.quick_checks[turn % c.quick_checks.length];
      return {
        ask: `${c.category}：先自己回答`, // 標題常常就是答案，翻面才出現
        front: <p className="text-xl font-semibold">{q?.q ?? '說說看它的重點'}</p>,
        back: q ? <><p className="text-card font-semibold">{q.a}</p><p>{q.why}</p><p className="text-meta text-muted">{c.title}</p></> : <p>{c.summary}</p>,
      };
    }
  }
}
