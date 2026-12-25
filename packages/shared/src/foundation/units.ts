/**
 * 各科單元代碼（科目/單元）。唯一來源是 data/subjects/{科目}/units.json；這裡是一份給程式用的副本，
 * foundation.data.test.ts 在那些檔案存在時逐一比對，不同就失敗。不要在這裡自己加單元。
 *
 * 注意：這裡的科目代號（ma＝數學A、ph＝分科物理）是「考科」，和基礎能力的學科（math、phy）不同；不可以用字串相等或截字互轉。
 */
export const SUBJECT_UNITS = {
  // 學測英文
  en: ['word_forms', 'collocation', 'context_meaning', 'sentence', 'tense_voice', 'clauses', 'nonfinite', 'connectors', 'comparison_subjunctive', 'cloze', 'word_bank', 'structure', 'reading_main', 'reading_detail', 'mixed', 'translation', 'composition'],
  // 學測國綜
  zh: ['glyph_sound', 'words_idioms', 'grammar_rhetoric', 'classical_core', 'classical_unseen', 'poetry_classical', 'prose_fiction', 'poetry_modern', 'info_text', 'culture_practical', 'mixed_short'],
  // 學測國寫
  zw: ['analytic', 'expressive'],
  // 學測數學A
  ma: ['numbers', 'exp_log', 'poly_func', 'line_ineq', 'circle', 'sequence', 'logic_count', 'probability', 'statistics', 'trig', 'vector_plane', 'space_vector', 'plane_line', 'matrix_system'],
  // 學測數學B
  mb: ['trig_periodic', 'vector_ratio', 'space_sphere', 'conics_view', 'matrix_table'],
  // 分科數學甲
  mj: ['limit_function', 'derivative', 'derivative_use', 'integral', 'integral_use', 'conics', 'complex', 'random_variable', 'binomial_geometric', 'synthesis'],
  // 分科數學乙
  my: ['limit_series', 'poly_derivative', 'poly_integral', 'linear_program', 'complex_poly', 'random_variable', 'binomial', 'synthesis'],
  // 學測自然
  ns: ['phy_motion_force', 'phy_energy', 'phy_wave_light', 'phy_em', 'phy_quantum_matter', 'chem_matter_atom', 'chem_formula_stoich', 'chem_bond_periodic', 'chem_reaction', 'chem_energy_organic', 'bio_cell_energy', 'bio_genetics', 'bio_evolution_diversity', 'earth_space', 'earth_solid', 'earth_atmosphere', 'earth_ocean', 'earth_history_change', 'inquiry'],
  // 學測社會
  so: ['his01', 'his02', 'his03', 'his04', 'his05', 'his06', 'his07', 'his08', 'his09', 'his10', 'geo01', 'geo02', 'geo03', 'geo04', 'geo05', 'geo06', 'geo07', 'geo08', 'geo09', 'geo10', 'civ01', 'civ02', 'civ03', 'civ04', 'civ05', 'civ06', 'civ07', 'civ08', 'civ09', 'civ10'],
  // 分科物理
  ph: ['kinematics', 'newton', 'statics', 'momentum', 'circular_shm', 'gravitation', 'energy', 'thermal_gas', 'waves', 'optics', 'electrostatics', 'circuits', 'magnetism_induction', 'modern', 'lab'],
  // 分科化學
  ch: ['stoich_solution', 'gas', 'phase_solution', 'atom_periodic', 'bond_structure', 'thermochem', 'kinetics', 'equilibrium', 'solubility', 'acid_base', 'redox_electro', 'elements_complex', 'organic', 'polymer_bio', 'lab'],
  // 分科生物
  bi: ['cell_transport', 'enzyme_metabolism', 'cell_division', 'genetics', 'gene_expression', 'biotech', 'plant_transport', 'plant_growth', 'circulation_respiration', 'digestion_excretion', 'immunity', 'nervous', 'endocrine_reproduction', 'evolution_diversity', 'ecology', 'lab'],
} as const satisfies Record<string, readonly string[]>;
export type UnitSubject = keyof typeof SUBJECT_UNITS;

/** 科目/單元，例如 ma/poly_func。同一個單元代碼會出現在不同科目（lab、synthesis…），一定要連科目一起寫。 */
export type UnitRef = string & { readonly __brand: 'UnitRef' };

export function isUnitRef(v: unknown): v is UnitRef {
  if (typeof v !== 'string') return false;
  const at = v.indexOf('/');
  const subject = v.slice(0, at);
  return at > 0 && Object.hasOwn(SUBJECT_UNITS, subject) && (SUBJECT_UNITS[subject as UnitSubject] as readonly string[]).includes(v.slice(at + 1));
}
export function allUnitRefs(): UnitRef[] {
  return Object.entries(SUBJECT_UNITS).flatMap(([s, units]) => units.map((u) => `${s}/${u}` as UnitRef));
}
