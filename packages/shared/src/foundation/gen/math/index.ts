import type { GeneratorSpec } from '../../generator';
import { ABS_VALUE } from './abs-value';
import { ALGEBRA_EXPR } from './algebra-expr';
import { CIRCLE_BASIC } from './circle-basic';
import { COMPLETE_SQUARE } from './complete-square';
import { COORD_DISTANCE } from './coord-distance';
import { COORD_LINE } from './coord-line';
import { EXPONENTS } from './exponents';
import { FACTORING } from './factoring';
import { FRACTIONS } from './fractions';
import { FUNCTION_GRAPH } from './function-graph';
import { INEQUALITY } from './inequality';
import { INTEGERS } from './integers';
import { LINEAR_SYSTEM } from './linear-system';
import { MODELING } from './modeling';
import { ORDER_OPS } from './order-ops';
import { PLANE_ANGLES } from './plane-angles';
import { POLY_DIVISION } from './poly-division';
import { PYTHAGORAS } from './pythagoras';
import { QUADRATIC_EQ } from './quadratic-eq';
import { QUADRATIC_FN } from './quadratic-fn';
import { RADICALS } from './radicals';
import { RATIO } from './ratio';
import { SEQUENCE } from './sequence';
import { SIMILARITY } from './similarity';
import { LINEAR_EQ } from './linear-eq';
import { AREA_UNDER } from './area-under';
import { CHANGE_RATE } from './change-rate';
import { COUNTING } from './counting';
import { DATA_SUMMARY } from './data-summary';
import { EXP_LOG } from './exp-log';
import { GRAPH_SOLVE } from './graph-solve';
import { MATRIX_READ } from './matrix-read';
import { PERM_COMB } from './perm-comb';
import { PROBABILITY } from './probability';
import { SET_LOGIC } from './set-logic';
import { SPACE_BASIC } from './space-basic';
import { TRIG_GENERAL } from './trig-general';
import { TRIG_RATIO } from './trig-ratio';
import { VECTOR } from './vector';
import { VIEW_RATIO } from './view-ratio';

export const GENERATORS: readonly GeneratorSpec[] = [
  ...LINEAR_EQ, ...ABS_VALUE, ...ALGEBRA_EXPR, ...CIRCLE_BASIC, ...COMPLETE_SQUARE, ...COORD_DISTANCE, ...COORD_LINE, ...EXPONENTS, ...FACTORING, ...FRACTIONS, ...FUNCTION_GRAPH, ...INEQUALITY, ...INTEGERS, ...LINEAR_SYSTEM, ...MODELING, ...ORDER_OPS, ...PLANE_ANGLES, ...POLY_DIVISION, ...PYTHAGORAS, ...QUADRATIC_EQ, ...QUADRATIC_FN, ...RADICALS, ...RATIO, ...SEQUENCE, ...SIMILARITY,
  ...TRIG_RATIO,
  ...TRIG_GENERAL,
  ...EXP_LOG,
  ...VECTOR,
  ...SPACE_BASIC,
  ...VIEW_RATIO,
  ...SET_LOGIC,
  ...COUNTING,
  ...PERM_COMB,
  ...PROBABILITY,
  ...DATA_SUMMARY,
  ...GRAPH_SOLVE,
  ...MATRIX_READ,
  ...CHANGE_RATE,
  ...AREA_UNDER,
];
