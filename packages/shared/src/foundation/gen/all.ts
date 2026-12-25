/** 全部學科的產生器，只給檢查程式用；網頁一次只動態匯入一科（gen/{學科}/index.ts）。新學科要在這裡加一行。 */
import type { GeneratorSpec } from '../generator';
import type { FoundationSubject } from '../ids';
import { GENERATORS as bio } from './bio';
import { GENERATORS as chem } from './chem';
import { GENERATORS as civ } from './civ';
import { GENERATORS as earth } from './earth';
import { GENERATORS as en } from './en';
import { GENERATORS as geo } from './geo';
import { GENERATORS as his } from './his';
import { GENERATORS as math } from './math';
import { GENERATORS as phy } from './phy';
import { GENERATORS as zh } from './zh';

export const ALL_GENERATORS: Readonly<Partial<Record<FoundationSubject, readonly GeneratorSpec[]>>> = { civ, geo, bio, chem, earth, en, math, phy, his, zh };
