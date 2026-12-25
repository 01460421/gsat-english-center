import type { GeneratorSpec } from '../../generator';
import { GDP } from './gdp';
import { GROWTH_PRICE } from './growth-price';
import { LAW_RANK } from './law-rank';
import { OPP_COST } from './opp-cost';
import { POWERS } from './powers';
import { SUPPLY_DEMAND } from './supply-demand';
import { VOTING } from './voting';

export const GENERATORS: readonly GeneratorSpec[] = [...POWERS, ...LAW_RANK, ...VOTING, ...OPP_COST, ...SUPPLY_DEMAND, ...GDP, ...GROWTH_PRICE];
