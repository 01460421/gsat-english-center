import type { GeneratorSpec } from '../../generator';
import { CLIMATE_CHART } from './climate-chart';
import { CONTOUR } from './contour';
import { LANDFORM } from './landform';
import { LATLON } from './latlon';
import { MAP_SCALE } from './map-scale';
import { POPULATION } from './population';
import { WIND_BELTS } from './wind-belts';
import { WORLD_MAP } from './world-map';

export const GENERATORS: readonly GeneratorSpec[] = [...WORLD_MAP, ...MAP_SCALE, ...LATLON, ...CONTOUR, ...CLIMATE_CHART, ...LANDFORM, ...POPULATION, ...WIND_BELTS];
