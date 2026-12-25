/** 一張字詞卡或常識卡的完整內容與題目（/zh/idioms/:id 等）。 */
import { use } from 'react';
import { btn } from '../../components/ui/buttons';
import { Section } from '../../components/ui/Card';
import { Loader } from '../review/Loader';
import { dayLabel, today, useRecords } from '../review/store';
import { CardBody } from './CardFaces';
import { loadCard, type LibraryCard } from './data';
import { KIND_INFO, type CardKind } from './kinds';
import { BackLink, CheckNote, NotFound, Related, pageTitle } from './parts';
import { CardQuestions } from './Practice';
import { markCard, useLibrary } from './store';

function Content({ kind, promise }: { kind: CardKind; promise: Promise<LibraryCard | null> }) {
  const c = use(promise);
  const records = useRecords();
  const plan = useLibrary().cards[c?.id ?? ''];
  if (!c) return <NotFound what="這一筆" kind={kind} />;
  const items = c.questions.reduce((n, q) => n + q.items.length, 0);
  return (
    <>
      <title>{pageTitle(c.title)}</title>
      <h1 className="text-title lg:text-title-lg">{c.title}</h1>
      <div className="mt-2 ">
        <CardBody c={c} />
      </div>
      <p role="status" className="mt-2 max-w-3xl text-meta text-muted">
        {plan ? (plan.due ? `在你的字詞卡裡，下次：${dayLabel(plan.due, today())}` : '在你的字詞卡裡，已經排完四次複習') : (
          <button type="button" onClick={() => markCard(c.id, kind, true, records)} className={btn('secondary', 'sm')}>
            加入字詞卡，明天提醒我
          </button>
        )}
      </p>
      {items > 0 && (
        <Section title={`做 ${items} 題`} className="mt-8 ">
          <CardQuestions id={c.id} title={c.title} questions={c.questions} />
        </Section>
      )}
      <Related record={c} />
      <CheckNote record={c} questions={items} />
    </>
  );
}
const Load = ({ kind, id }: { kind: CardKind; id: string }) => <Content kind={kind} promise={loadCard(kind, id)} />;

export default function CardPage({ kind, id }: { kind: CardKind; id: string }) {
  return (
    <article>
      <BackLink kind={kind} />
      <Loader label={`${KIND_INFO[kind].name}載入中…`} tall>
        <Load kind={kind} id={id} />
      </Loader>
    </article>
  );
}
