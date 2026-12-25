import type { GeneratorSpec } from '../../generator';
import { CELL } from './cell';
import { DIVISION } from './division';
import { FOOD_WEB } from './food-web';
import { GENE } from './gene';
import { MENDEL } from './mendel';
import { TREE_READING } from './tree-reading';

export const GENERATORS: readonly GeneratorSpec[] = [...CELL, ...DIVISION, ...MENDEL, ...GENE, ...TREE_READING, ...FOOD_WEB];
