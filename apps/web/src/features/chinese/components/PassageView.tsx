/**
 * 選文：段落（題目會說「第三段」，所以兩段以上標段號）、分行的詩、對話、條列、註釋、出處與作者，
 * 整組看完答案後另外有語譯與詞語解釋。已下架的選文只留出處。
 */
import type { ChineseParagraph, ChinesePassage } from '@gsat/shared';
import { Suspense, use, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { Disclosure } from '../../../components/ui/Disclosure';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { passageName } from '../sets';
import { SolutionBoundary, SolutionsContext } from '../solutionsContext';
import { ChineseInline, ChineseText } from './ChineseText';

/** 要標出來的地方：paragraph 是第幾段，null 是整篇。nonce 讓同一個地方可以再找一次。 */
export interface PassageFocus {
  passage: string;
  paragraph: number | null;
  nonce: number;
  /** 桌機的選文在左欄：看完要能回到剛才按的按鈕，不必從題組第一題重新 Tab。 */
  back?: { name: string; go: () => void };
}

export function passageAnchorId(prefix: string, passage: string, paragraph: number | null): string {
  return paragraph === null ? `${prefix}-${passage}` : `${prefix}-${passage}-${paragraph}`;
}

/** 要捲到的元素：那一段；那篇沒有標段號（只有一段）時是整篇。 */
export function findPassageAnchor(prefix: string, focus: PassageFocus): HTMLElement | null {
  return document.getElementById(passageAnchorId(prefix, focus.passage, focus.paragraph)) ?? document.getElementById(passageAnchorId(prefix, focus.passage, null));
}

/** 用襯線字與寬行距的文體：文言、詩詞曲、戲曲。 */
const CLASSICAL = new Set<ChinesePassage['kind']>(['classical', 'poem', 'drama']);
export const isClassicalPassage = (p: Pick<ChinesePassage, 'kind'>): boolean => CLASSICAL.has(p.kind);

/** 兩段以上才標段號；一句一段的（要排順序的短句）不標，標了像題目的代號。 */
export function hasParagraphNumbers(p: Pick<ChinesePassage, 'paragraphs'>): boolean {
  const own = p.paragraphs.filter((x) => x.n !== null);
  return own.length > 1 && own.reduce((n, x) => n + x.text.length, 0) >= own.length * 20;
}

function BackButton({ back }: { back: PassageFocus['back'] }) {
  if (!back) return null;
  return (
    <button type="button" onClick={back.go} className={btn('link', 'sm', 'font-sans')}>
      回到{back.name}
    </button>
  );
}

const PROSE_CLS = 'text-[1.0625rem] leading-[1.9]';
const CLASSICAL_CLS = 'zh-classical text-[1.125rem]';

/** 現代詩：題本為了省版面用「／」接排，這裡照詩行分行。 */
export const poemLines = (text: string): string => text.replace(/\s*／\s*/g, '\n');

function Paragraph({ passage, paragraph: p, numbered, anchor, focus }: { passage: ChinesePassage; paragraph: ChineseParagraph; numbered: boolean; anchor: string | undefined; focus: PassageFocus | null }) {
  const base = isClassicalPassage(passage) ? CLASSICAL_CLS : PROSE_CLS;
  if (p.removed) return <p className="text-meta text-muted">（這一段已移除，請看官方試題。）</p>;
  const media = { figures: passage.figures, tables: passage.tables };
  // 圖表只在標了位置的段落裡畫；這裡傳全部，沒標到的不補。
  const text = (className: string, value = p.text, lineNumbers = false) => <PlacedText text={value} {...media} className={className} numbered={lineNumbers} />;
  if (p.kind === 'heading') return <div className="pt-1 font-sans font-bold">{text('leading-relaxed')}</div>;
  if (p.kind === 'verse') return text(base, p.text, true);
  if (p.kind === 'speech') {
    return (
      <div>
        <p className="text-meta font-bold">{p.speaker}</p>
        {text(base)}
      </div>
    );
  }
  if (p.kind === 'quote') return <blockquote className="border-l-2 border-line-strong pl-3">{text(base)}</blockquote>;
  if (p.kind === 'list') return <div className="pl-2">{text(base)}</div>;
  const body = text(base, passage.kind === 'modern_poem' ? poemLines(p.text) : p.text);
  if (!numbered) return <div className={passage.kind === 'prose' || passage.kind === 'classical' ? '[&_p]:indent-[2em]' : ''}>{body}</div>;
  return (
    <div
      id={anchor}
      tabIndex={anchor === undefined ? undefined : -1}
      className={`grid grid-cols-[1.75rem_minmax(0,1fr)] rounded-nav outline-offset-4 ${focus ? 'bg-primary-soft' : ''}`}
    >
      <span className="pt-1 font-sans text-meta text-muted tabular-nums select-none">
        <span className="sr-only">第</span>
        {p.n}
        <span className="sr-only">段</span>
      </span>
      <div className="min-w-0">
        {body}
        <BackButton back={focus?.back} />
      </div>
    </div>
  );
}

/** ChineseText 會把沒標位置的圖表補在後面；一篇有好幾段，補的事由 PassageView 自己做一次。 */
function PlacedText({ text, figures, tables, className, numbered }: { text: string; figures: ChinesePassage['figures']; tables: ChinesePassage['tables']; className: string; numbered: boolean }) {
  const pick = <T,>(kind: 'FIG' | 'TABLE', all: readonly T[]) => {
    const used: T[] = [];
    let next = text;
    all.forEach((item, i) => {
      const mark = `[[${kind}:${i + 1}]]`;
      if (text.includes(mark)) {
        used.push(item);
        next = next.replace(mark, `[[${kind}:${used.length}]]`);
      }
    });
    text = next;
    return used;
  };
  const f = pick('FIG', figures);
  const t = pick('TABLE', tables);
  return <ChineseText text={text} figures={f} tables={t} className={className} numbered={numbered} />;
}

/**
 * 題本印的出處；沒有完整印出作者與作品時補一行，寫明是本站補的還是題本別處印的。
 * 本站補註的作者與作品等這篇的題目都看過答案才顯示（answered）：考場上看不到，先寫出來等於給提示。
 * 題本已經印在說話者那裡的作者（「韓非：……」）不算補註。
 */
export function creditLines(p: ChinesePassage, answered: boolean): string[] {
  const { printed } = p.source;
  const lines = printed ? [`出處：${printed}`] : [];
  const c = p.credit;
  if (c && !(printed && c.authors.length > 0 && c.authors.every((a) => printed.includes(a.name)))) {
    const speakers = p.paragraphs.map((x) => x.speaker);
    const shown = c.filled_in ? c.authors.filter((a) => !speakers.includes(a.name)) : c.authors;
    const authors = shown.map((a) => (a.role === '作者' ? a.name : `${a.name}（${a.role}）`)).join('、');
    const facts = [authors && `作者：${authors}`, c.work && !printed?.includes(c.work) && `作品：${c.work}`].filter(Boolean).join('・');
    if (c.filled_in && !answered) lines.push(`${printed ? '' : '題本沒有印出處；'}這篇的題目都看過答案後，顯示本站補註的${authors ? '作者' : '作品'}。`);
    else {
      if (facts) lines.push(`${facts}${c.filled_in ? '（題本沒有印，本站補註）' : ''}`);
      if (c.note) lines.push(`${c.note}。`);
    }
  }
  return lines.length > 0 ? lines : ['題本沒有印出處。'];
}

/** 這篇選文的每一題都看過答案，或已交卷。 */
function useAnswered(labels: readonly string[]): boolean {
  return useAttemptSelector((s) => s.submittedAt !== null || labels.every((l) => s.revealed.includes(l)));
}

function Credit({ passage, labels }: { passage: ChinesePassage; labels: readonly string[] }) {
  const answered = useAnswered(labels);
  return (
    <div className="space-y-0.5 text-right text-meta text-muted">
      {creditLines(passage, answered).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

function TranslationBody({ passage }: { passage: ChinesePassage }) {
  const { promise } = use(SolutionsContext);
  const found = promise === null ? undefined : use(promise).passages[passage.id];
  if (!found) return null;
  return (
    <Disclosure summary="語譯與詞語解釋" className="border-t border-line">
      <div className="space-y-3 pb-3">
        <p className="text-meta text-muted">語譯是 AI 撰寫的本站內容，不是官方參考譯文。</p>
        <div className="space-y-2">
          {found.translation.map((text, i) => (
            <p key={i} className="leading-[1.85] whitespace-pre-line">
              {text}
            </p>
          ))}
        </div>
        {found.glossary.length > 0 && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-meta">
            {found.glossary.map((g) => (
              <div key={g.term} className="contents">
                <dt className="zh-classical font-bold">{g.term}</dt>
                <dd>{g.meaning}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </Disclosure>
  );
}

/** 語譯會透露答案：這篇選文的每一題都看過答案（或已交卷）才出現。 */
function Translation({ passage, labels }: { passage: ChinesePassage; labels: readonly string[] }) {
  const ready = useAnswered(labels);
  if (!ready || passage.removed) return null;
  return (
    <SolutionBoundary>
      <Suspense fallback={null}>
        <TranslationBody passage={passage} />
      </Suspense>
    </SolutionBoundary>
  );
}

export function PassageView({
  passage: p,
  prefix,
  focus,
  labels,
  note,
}: {
  passage: ChinesePassage;
  /** 錨點 id 的開頭；同一篇在頁面與面板各畫一次，要不同。 */
  prefix: string;
  focus: PassageFocus | null;
  /** 用到這篇選文的題目。 */
  labels: readonly string[];
  /** 標題旁的小字（「題本印在第 33 題前」）。 */
  note?: string;
}) {
  const numbered = hasParagraphNumbers(p);
  const mine = focus?.passage === p.id ? focus : null;
  // 沒有標段號的，整篇標出來。
  const whole = mine !== null && (mine.paragraph === null || !numbered || !p.paragraphs.some((x) => x.n === mine.paragraph && !x.removed));
  const named = p.label !== null || p.title !== null;
  // 沒有標位置的圖表接在正文後面。
  const loose = (kind: 'FIG' | 'TABLE', n: number) => !p.paragraphs.some((x) => x.text.includes(`[[${kind}:${n}]]`));
  const figures = p.figures.filter((_, i) => loose('FIG', i + 1));
  const tables = p.tables.filter((_, i) => loose('TABLE', i + 1));
  return (
    <section
      id={passageAnchorId(prefix, p.id, null)}
      tabIndex={-1}
      aria-label={passageName(p)}
      className={`min-w-0 space-y-3 break-words outline-offset-4 ${p.boxed ? 'rounded-control border border-line-strong p-4' : ''} ${whole ? 'rounded-control bg-primary-soft' : ''}`}
    >
      {(named || note) && (
        <h4 className="flex flex-wrap items-baseline gap-x-2 font-bold">
          {p.label && <span className="inline-flex min-w-7 justify-center rounded-nav border border-line-strong px-1.5 leading-6">{p.label}</span>}
          {p.title && <span>{p.title}</span>}
          {note && <span className="text-meta font-normal text-muted">{note}</span>}
        </h4>
      )}
      {whole && mine?.back && (
        <p>
          <BackButton back={mine.back} />
        </p>
      )}
      {p.removed ? (
        <p className="rounded-nav border border-dashed border-line-strong p-3 text-muted">選文已移除，請看官方試題。</p>
      ) : (
        <div className="space-y-2.5">
          {p.paragraphs.map((x, i) => (
            <Paragraph
              key={i}
              passage={p}
              paragraph={x}
              numbered={numbered && x.n !== null}
              anchor={x.n === null ? undefined : passageAnchorId(prefix, p.id, x.n)}
              focus={!whole && mine?.paragraph === x.n ? mine : null}
            />
          ))}
          {(figures.length > 0 || tables.length > 0) && <ChineseText text="" figures={figures} tables={tables} />}
        </div>
      )}
      <Notes notes={p.notes} />
      <Credit passage={p} labels={labels} />
      <Translation passage={p} labels={labels} />
    </section>
  );
}

/** 註釋：有詞的一條一條列；沒有詞的、或分行寫的，是題本的說明框。boxName：題幹怎麼稱呼這個框（「右框」）。 */
export function Notes({ notes, boxName }: { notes: ChinesePassage['notes']; boxName?: string }) {
  const isBox = (n: ChinesePassage['notes'][number]) => n.term === null || n.text.includes('\n');
  const terms = notes.filter((n) => !isBox(n));
  const boxes = notes.filter(isBox);
  return (
    <>
      {boxes.length > 0 && (
        <div role="group" aria-label={boxName ? `題本的${boxName}` : '說明'} className="space-y-3 rounded-control border border-line-strong p-3 text-meta leading-relaxed">
          {boxName && <p className="text-muted">題本的{boxName}</p>}
          {boxes.map((n, i) => (
            <div key={i}>
              {n.term !== null && <p className="font-bold">{n.term}</p>}
              <p className="text-body whitespace-pre-line">
                <ChineseInline text={n.text} />
              </p>
            </div>
          ))}
        </div>
      )}
      {terms.length > 0 && (
        <dl aria-label="註釋" className="space-y-1 border-t border-line pt-2 text-meta leading-relaxed">
          {terms.map((n) => (
            <div key={n.term}>
              <dt className="inline font-bold">{n.term}：</dt>
              <dd className="inline">
                <ChineseInline text={n.text} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

/** 一個題組的全部選文；兩篇以上最上面有跳到各篇的按鈕。 */
export function PassageList({
  passages,
  prefix,
  focus,
  labels,
  firstNo,
  onJump,
}: {
  passages: readonly ChinesePassage[];
  prefix: string;
  focus: PassageFocus | null;
  labels: readonly string[];
  /** 題組第一題的題號：印在後面的選文要說明。主題題組重新編號，給 null。 */
  firstNo: number | null;
  onJump: (passage: string) => void;
}) {
  const jump: ReactNode = passages.length > 1 && (
    <div role="group" aria-label="跳到選文" className="flex flex-wrap items-center gap-2">
      <span className="text-meta text-muted">{passages.length} 篇選文</span>
      {passages.map((p, i) => (
        <button key={p.id} type="button" onClick={() => onJump(p.id)} className={btn('secondary', 'sm', 'min-w-11')} aria-label={`跳到${p.label ? passageName(p) : `第 ${i + 1} 篇`}`}>
          {p.label ?? i + 1}
        </button>
      ))}
    </div>
  );
  return (
    <div className="space-y-6">
      {jump}
      {passages.map((p) => (
        <PassageView key={p.id} passage={p} prefix={prefix} focus={focus} labels={labels} note={firstNo !== null && p.before > firstNo ? `題本印在第 ${p.before} 題前` : undefined} />
      ))}
    </div>
  );
}
