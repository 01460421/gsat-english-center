import type { GeneratorSpec } from '../../generator';
import { ATMOSPHERE } from './atmosphere';
import { GEO_TIME } from './geo-time';
import { MOON } from './moon';
import { QUAKE } from './quake';
import { ROCKS } from './rocks';
import { SEASONS } from './seasons';
import { STRUCTURE } from './structure';

export const GENERATORS: readonly GeneratorSpec[] = [...STRUCTURE, ...QUAKE, ...ROCKS, ...GEO_TIME, ...ATMOSPHERE, ...SEASONS, ...MOON];
