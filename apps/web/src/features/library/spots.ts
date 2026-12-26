/** 逐句閱讀裡「容易考的地方」：這一句有哪些虛詞、一字多義、典故與手法。註解已經寫過的不再列一次。 */
import type { LibraryText, Note } from './data';

export interface Spot {
  label: string;
  text: string;
}
const bare = (s: string): string => s.replace(/[\s「」『』（）()。，、；：．]/g, '');
const pieces = (s: string): string[] => s.split(/[，、；。：]/).map(bare).filter((x) => x !== '');
/** 註解已經說過這個字的這個意思：整句相同，或有一段兩個字以上的解釋一樣。 */
function noted(notes: readonly Note[], word: string, meaning: string): boolean {
  const own = pieces(meaning);
  return notes.some((n) => {
    if (!n.term.includes(word) && !word.includes(n.term)) return false;
    const said = pieces(n.note);
    return own[0] === said[0] || own.some((p) => p.length >= 2 && said.includes(p));
  });
}
/** 同一句有兩個「於」：寫出是「於晉」還是「於楚」。引句短就整句寫。 */
function phraseOf(quote: string, word: string): string {
  const text = quote.replace(/[，。；：！？]$/, '');
  if (text.length <= 6) return text;
  const at = text.indexOf(word);
  return at < 0 ? '' : text.slice(at, at + word.length + 1).replace(/[，。；：！？、].*$/, '');
}

export function spotsOf(r: LibraryText): Map<string, Spot[]> {
  const out = new Map<string, Spot[]>();
  const notes = new Map<string, readonly Note[]>((r.kind === 'core' || r.kind === 'extra' ? r.sentences : r.kind === 'poems' ? r.lines : []).map((s) => [s.id, s.notes]));
  const add = (go: string | null, spot: Spot, word?: string) => {
    if (go === null || go.includes('-') || (word !== undefined && noted(notes.get(go) ?? [], word, spot.text))) return;
    const old = out.get(go) ?? [];
    if (!old.some((s) => s.label === spot.label && s.text === spot.text)) out.set(go, [...old, spot]);
  };
  if (r.kind === 'core') {
    for (const w of r.words) for (const s of w.senses) for (const e of s.examples) add(e.go, { label: `一字多義「${w.word}」`, text: s.meaning }, w.word);
    for (const f of r.function_words)
      for (const u of f.uses) {
        const twice = f.uses.filter((x) => x.go === u.go).length > 1;
        const phrase = twice ? phraseOf(u.quote, f.word) : '';
        add(u.go, { label: `虛詞「${f.word}」${phrase !== '' && phrase !== f.word ? `（${phrase}）` : ''}`, text: u.use }, f.word);
      }
    for (const a of r.allusions) add(a.go, { label: `典故「${a.phrase}」`, text: a.origin });
  }
  if (r.kind === 'extra') for (const k of r.key_words) add(k.go, { label: `重要字詞「${k.word}」`, text: k.meaning }, k.word);
  if (r.kind === 'core' || r.kind === 'poems') for (const t of r.technique) add(t.go, { label: t.name, text: t.effect });
  return out;
}
