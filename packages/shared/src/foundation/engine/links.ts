/**
 * 英文題目的技能代碼（assist-codes.ts）→ 基礎能力（docs/design/foundation.md §11）。
 * 給每一題的「可能用到」、學習報告的弱點與連結檔用；只寫確實對得上的，字義、搭配以外的「知不知道這個字」留給單字頁。
 * sentence-core 只放「看不懂一句話的骨架」的代碼：關係代名詞、倒裝這類題考的是別的，接過去只會讓剛學會主詞動詞的人看到做不出來的題。
 */
import type { SkillId } from '../ids';

const T: Readonly<Record<string, readonly string[]>> = {
  'gp:tense': ['tense-basic', 'tense-perfect'],
  'gp:passive': ['passive', 'verb-forms'],
  'gp:participle': ['participle', 'passive'],
  'gp:relative_clause': ['relative'],
  'gp:noun_clause': ['noun-clause', 'conjunctions'],
  'gp:adverb_clause': ['conjunctions'],
  'gp:conditional': ['conditional-real', 'tense-basic'],
  'gp:subjunctive': ['subjunctive', 'conditional-real'],
  'gp:inversion': ['be-do'],
  'gp:comparison': ['comparison'],
  'gp:infinitive_gerund': ['to-ing', 'verb-forms'],
  'gp:modal': ['be-do'],
  'gp:agreement': ['agreement'],
  'gp:pronoun': ['pronouns'],
  'gp:determiner': ['noun-article', 'pronouns'],
  'gp:article': ['noun-article'],
  'gp:preposition': ['prepositions'],
  'gp:conjunction': ['conjunctions'],
  'gp:parallel_structure': ['verb-forms'],
  'gp:with_construction': ['participle', 'prepositions'],
  'gp:causative': ['to-ing', 'verb-forms'],
  'gp:emphasis': ['relative'],
  'gp:existential': ['agreement'],
  'gp:substitution': ['pronouns', 'reference'],
  'gp:degree': ['conjunctions', 'comparison'],
  'tp:word_meaning': ['context-meaning'],
  'tp:collocation': ['collocation'],
  'tp:phrase': ['collocation', 'prepositions'],
  'tp:connective': ['connectives', 'conjunctions'],
  'tp:grammar': ['sentence-core'],
  'tp:word_form': ['word-forms', 'parts-of-speech'],
  'tp:discourse': ['connectives', 'reference'],
  'it:main_idea': ['main-idea'],
  'it:title': ['main-idea'],
  'it:purpose': ['main-idea'],
  'it:structure': ['paragraph-order', 'connectives'],
  'it:sequencing': ['paragraph-order', 'connectives'],
  'it:detail': ['locate-detail', 'clause-split'],
  'it:not_mentioned': ['inference', 'locate-detail'],
  'it:inference': ['inference', 'locate-detail'],
  'it:tone_attitude': ['inference', 'context-meaning'],
  'it:vocab_in_context': ['context-meaning'],
  'it:reference': ['reference', 'pronouns'],
  'it:chart_reading': ['common.read-chart', 'locate-detail'],
  'it:application': ['locate-detail', 'inference'],
  'it:synthesis': ['locate-detail', 'main-idea'],
  'cl:pronoun_reference': ['reference', 'pronouns'],
  'cl:lexical_cohesion': ['reference', 'context-meaning'],
  'cl:transition_word': ['connectives'],
  'cl:topic_sentence': ['main-idea'],
  'cl:contrast': ['connectives'],
  'cl:example': ['connectives'],
  'cl:elaboration': ['reference', 'connectives'],
  'cl:enumeration': ['connectives', 'paragraph-order'],
  'cl:summary': ['main-idea'],
  'cl:chronology': ['paragraph-order', 'tense-basic'],
  'ct:definition_restatement': ['context-meaning'],
  'ct:collocation': ['collocation'],
  'ct:cause_effect': ['connectives'],
  'ct:connective_logic': ['connectives'],
  'ct:grammar_frame': ['sentence-core'],
  'ts:PERF': ['tense-perfect'],
  'ts:PASTPERF': ['tense-perfect'],
  'ts:PROG': ['tense-basic'],
  'ts:PASS': ['passive'],
  'ts:COMP': ['comparison'],
  'ts:PART': ['participle'],
  'ts:NFSUBJ': ['to-ing', 'agreement'],
  'ts:ADVCL': ['conjunctions'],
  'ts:REL': ['relative'],
  'ts:NRREL': ['relative'],
  'ts:PURP': ['to-ing'],
  'ts:VOC': ['sentence-core', 'to-ing'],
  'ts:PREPVING': ['to-ing', 'prepositions'],
  'ts:PARA': ['sentence-core'],
  'ts:CORR': ['conjunctions'],
  'ts:NCL': ['noun-clause'],
  'ts:BASIC': ['translate-order', 'sentence-core'],
  'tt:tense_trigger': ['tense-basic', 'tense-perfect'],
  'tt:plural_countable': ['noun-article'],
  'tt:collocation': ['collocation'],
  'tt:word_form': ['word-forms'],
  'tt:subjectless': ['translate-order', 'sentence-core'],
  'tt:prenominal_modifier': ['relative', 'translate-order'],
  'tt:verbal_subject': ['to-ing'],
  'wc:organization': ['paragraph-order', 'connectives'],
  'wc:grammar': ['sentence-core', 'agreement'],
};
export const FOUNDATION_CODES: readonly string[] = Object.keys(T);
const idOf = (s: string): SkillId => (s.startsWith('common.') ? `f.${s}` : `f.en.${s}`) as SkillId;

/** 一題（或一個弱點）的技能代碼 → 最多 max 個能力；文法點比籠統的「文法」先。 */
export function skillsForCodes(codes: readonly string[], max = 3): SkillId[] {
  const own = codes.some((c) => c.startsWith('gp:')) ? codes.filter((c) => c !== 'tp:grammar') : codes;
  const lists = own.map((c) => T[c] ?? []);
  const out: SkillId[] = [];
  // 每個代碼先各取第一個，再取第二個。
  for (let i = 0; i < 2; i++)
    for (const l of lists) {
      const s = l[i];
      if (s && !out.includes(idOf(s))) out.push(idOf(s));
    }
  return out.slice(0, max);
}
