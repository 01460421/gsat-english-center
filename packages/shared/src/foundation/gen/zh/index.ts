import type { GeneratorSpec } from '../../generator';
import { CHAR_SOUND } from './char-sound';
import { CULTURE } from './culture';
import { LOGIC_LINKS } from './logic-links';
import { WY_CONTENT, WY_FUNCTION } from './wenyan';
import { WORDS_IDIOMS } from './words-idioms';

export const GENERATORS: readonly GeneratorSpec[] = [...CHAR_SOUND, ...WORDS_IDIOMS, ...LOGIC_LINKS, ...WY_CONTENT, ...WY_FUNCTION, ...CULTURE];
