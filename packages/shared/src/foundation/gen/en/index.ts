import type { GeneratorSpec } from '../../generator';
import { AGREEMENT } from './agreement';
import { BE_DO } from './be-do';
import { COLLOCATION, CONJUNCTIONS, CONNECTIVES, PREPOSITIONS, TO_ING, WORD_FORMS } from './choice';
import { NOUN_CLAUSE, RELATIVE } from './clauses';
import { COMPARISON } from './comparison';
import { CONDITIONAL_REAL, SUBJUNCTIVE } from './conditionals';
import { NOUN_ARTICLE } from './noun-article';
import { PARTICIPLE } from './participle';
import { PARTS_OF_SPEECH } from './parts-of-speech';
import { PASSIVE } from './passive';
import { PRONOUNS } from './pronouns';
import { SENTENCE_CORE } from './sentence-core';
import { TENSE_BASIC, TENSE_PERFECT } from './tenses';
import { TRANSLATE_ORDER } from './translate-order';
import { VERB_FORMS } from './verb-forms';

export const GENERATORS: readonly GeneratorSpec[] = [
  ...PARTS_OF_SPEECH,
  ...WORD_FORMS,
  ...COLLOCATION,
  ...SENTENCE_CORE,
  ...BE_DO,
  ...NOUN_ARTICLE,
  ...PRONOUNS,
  ...VERB_FORMS,
  ...TENSE_BASIC,
  ...TENSE_PERFECT,
  ...PREPOSITIONS,
  ...AGREEMENT,
  ...PASSIVE,
  ...COMPARISON,
  ...TO_ING,
  ...CONJUNCTIONS,
  ...RELATIVE,
  ...NOUN_CLAUSE,
  ...CONDITIONAL_REAL,
  ...SUBJUNCTIVE,
  ...PARTICIPLE,
  ...CONNECTIVES,
  ...TRANSLATE_ORDER,
];
