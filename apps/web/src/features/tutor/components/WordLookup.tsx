/**
 * 題目卡的「查單字」：點句子或選項裡的一個字，看站內字典的意思。不用 AI、不送出任何東西；字典第一次打開才下載。
 * 選項本身是用來作答的，所以查字放在另一個面板，不會點到選項。
 */
import type { TutorItem } from '@gsat/shared';
import { useEffect, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { Sheet } from '../../../components/ui/Sheet';
import { chipCls } from '../../../components/ui/Tabs';
import { forgetFailedLoads } from '../../../data/client';
import { loadVocabIndex, type VocabIndexEntry } from '../../../data/vocab';
import { lookupWord } from '../../chat/local/word';
import { posText } from '../../vocab/lib/text';
import { lookupSentence, wordPieces } from '../words';

export default function WordLookup({ item, done, onLook, onClose }: { item: TutorItem; done: boolean; onLook: () => void; onClose: () => void }) {
  const [entries, setEntries] = useState<readonly VocabIndexEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [word, setWord] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadVocabIndex().then(
      (v) => live && setEntries(v.entries),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [tries]);

  const hits = word !== null && entries !== null ? lookupWord(word, entries) : [];
  const found = hits.length > 0;
  // 真的看到意思才算查過。
  useEffect(() => {
    if (found) onLook();
  }, [found, onLook]);

  const sentence = lookupSentence(item);
  return (
    <Sheet title="查單字" onClose={onClose} description={`點一個字看意思。${done ? '' : '作答前查過字，這題算看過提示。'}`}>
      <div role="status" className="min-h-24 rounded-control bg-surface-2 p-3" data-testid="word-meaning">
        {failed ? (
          <>
            <p>字典沒有載入，請檢查網路。題目可以照常做。</p>
            <button
              type="button"
              onClick={() => {
                forgetFailedLoads();
                setFailed(false);
                setTries((n) => n + 1);
              }}
              className={btn('secondary', 'sm', 'mt-2')}
            >
              再試一次
            </button>
          </>
        ) : word === null ? (
          <p className="text-muted">還沒有選字。</p>
        ) : entries === null ? (
          <p className="text-muted">正在載入字典…</p>
        ) : !found ? (
          <p>
            站內字典沒有 <span lang="en">{word}</span>，可能是人名、地名或比較少見的字。
          </p>
        ) : (
          <ul className="space-y-2">
            {hits.map(({ entry }) => (
              <li key={entry.id}>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span lang="en" className="font-exam text-lg font-bold">
                    {entry.word}
                  </span>
                  <span lang="en" className="text-meta text-muted">
                    {posText(entry.pos)}
                  </span>
                </p>
                <p className="break-words">{entry.zh}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      {sentence !== null && (
        <p lang="en" className="font-exam text-lg leading-loose">
          {wordPieces(sentence).map((p, i) =>
            p.word ? (
              <button
                key={i}
                type="button"
                aria-pressed={word === p.text}
                onClick={() => setWord(p.text)}
                className={`inline rounded-sm py-1 underline decoration-dotted underline-offset-4 ${word === p.text ? 'mark-run' : ''}`}
              >
                {p.text}
              </button>
            ) : (
              <span key={i}>{p.text}</span>
            ),
          )}
        </p>
      )}
      <div role="group" aria-label="選項裡的字" className="flex flex-wrap gap-2">
        {[...new Set(item.options.flatMap((o) => wordPieces(o.text).filter((p) => p.word).map((p) => p.text)))].map((w) => (
          <button key={w} type="button" lang="en" aria-pressed={word === w} onClick={() => setWord(w)} className={chipCls(word === w)}>
            {w}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
