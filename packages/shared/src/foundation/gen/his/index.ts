import type { GeneratorSpec } from '../../generator';
import { CHINA_PERIODS } from './china-periods';
import { MODERN_ASIA } from './modern-asia';
import { TIMELINE } from './timeline';
import { TW_PERIODS } from './tw-periods';
import { WORLD_PERIODS } from './world-periods';

export const GENERATORS: readonly GeneratorSpec[] = [...TIMELINE, ...TW_PERIODS, ...CHINA_PERIODS, ...WORLD_PERIODS, ...MODERN_ASIA];
