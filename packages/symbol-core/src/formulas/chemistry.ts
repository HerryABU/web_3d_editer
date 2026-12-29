import type { SymbolFormula } from './types.ts';

export const CHEMISTRY_FORMULAS: SymbolFormula[] = [
  {
    id: 'chem-moles', label: '摩尔质量换算', category: 'chemistry',
    equation: 'm = n * M', target: 'm', expression: 'n * M', latex: 'm = nM',
    variables: [
      { name: 'n', symbol: 'n', unit: 'mol', description: '物质的量' },
      { name: 'M', symbol: 'M', unit: 'g/mol', description: '摩尔质量' },
    ],
    hint: '物质的量与质量换算', editorSource: 'n × M',
  },
  {
    id: 'chem-molarity', label: '物质的量浓度', category: 'chemistry',
    equation: 'c = n / V', target: 'c', expression: 'n / V', latex: 'c = \\frac{n}{V}',
    variables: [
      { name: 'n', symbol: 'n', unit: 'mol', description: '溶质的量' },
      { name: 'V', symbol: 'V', unit: 'L', description: '溶液体积' },
    ],
    hint: '摩尔浓度', editorSource: 'n / V',
  },
  {
    id: 'chem-dilution', label: '溶液稀释定律', category: 'chemistry',
    equation: 'c1 * V1 = c2 * V2', target: 'c2', expression: 'c1 * V1 / V2',
    latex: 'c_1 V_1 = c_2 V_2',
    variables: [
      { name: 'c1', symbol: 'c_1', unit: 'mol/L', description: '稀释前浓度' },
      { name: 'V1', symbol: 'V_1', unit: 'L', description: '稀释前体积' },
      { name: 'V2', symbol: 'V_2', unit: 'L', description: '稀释后体积' },
    ],
    hint: '求稀释后浓度 c2', editorSource: 'c1 × V1 / V2',
  },
  {
    id: 'chem-ph', label: 'pH 值', category: 'chemistry',
    equation: 'pH = -log(c)', target: 'pH', expression: '-log(c)', latex: '\\mathrm{pH} = -\\log_{10}[H^+]',
    variables: [{ name: 'c', symbol: '[H^+]', unit: 'mol/L', description: '氢离子浓度' }],
    hint: '氢离子浓度求 pH（常用对数）', editorSource: '-log(c)',
  },
  {
    id: 'chem-poh', label: 'pOH 与 pH 关系', category: 'chemistry',
    equation: 'pH + pOH = 14', target: 'pH', expression: '14 - pOH', latex: '\\mathrm{pH} + \\mathrm{pOH} = 14',
    variables: [{ name: 'pOH', symbol: '\\mathrm{pOH}', unit: '', description: '氢氧根指数' }],
    hint: '25℃ 水溶液中 pH 与 pOH 换算', editorSource: '14 - pOH',
  },
  {
    id: 'chem-gibbs', label: '吉布斯自由能', category: 'chemistry',
    equation: 'dG = dH - T * dS', target: 'dG', expression: 'dH - T * dS',
    latex: '\\Delta G = \\Delta H - T\\Delta S',
    variables: [
      { name: 'dH', symbol: '\\Delta H', unit: 'kJ/mol', description: '焓变' },
      { name: 'T', symbol: 'T', unit: 'K', description: '温度' },
      { name: 'dS', symbol: '\\Delta S', unit: 'kJ/(mol·K)', description: '熵变' },
    ],
    hint: '恒温恒压下反应自发性判据', editorSource: 'dH - T × dS',
  },
  {
    id: 'chem-equilibrium', label: '平衡常数与自由能', category: 'chemistry',
    equation: 'K = exp(-dG / (R * T))', target: 'K', expression: 'exp(-dG / (R * T))',
    latex: 'K = e^{-\\Delta G / (RT)}',
    variables: [
      { name: 'dG', symbol: '\\Delta G', unit: 'J/mol', description: '标准自由能变' },
      { name: 'R', symbol: 'R', unit: 'J/(mol·K)', description: '气体常数' },
      { name: 'T', symbol: 'T', unit: 'K', description: '温度' },
    ],
    hint: '热力学平衡常数', editorSource: 'exp(-dG / (R × T))',
  },
  {
    id: 'chem-arrhenius', label: '阿伦尼乌斯方程', category: 'chemistry',
    equation: 'k = A * exp(-Ea / (R * T))', target: 'k', expression: 'A * exp(-Ea / (R * T))',
    latex: 'k = A e^{-E_a / (RT)}',
    variables: [
      { name: 'A', symbol: 'A', unit: 's⁻¹', description: '指前因子' },
      { name: 'Ea', symbol: 'E_a', unit: 'J/mol', description: '活化能' },
      { name: 'R', symbol: 'R', unit: 'J/(mol·K)', description: '气体常数' },
      { name: 'T', symbol: 'T', unit: 'K', description: '温度' },
    ],
    hint: '反应速率常数与温度关系', editorSource: 'A × exp(-Ea / (R × T))',
  },
  {
    id: 'chem-nernst', label: '能斯特方程', category: 'chemistry',
    equation: 'E = E0 - (R * T / (n * F)) * ln(Q)', target: 'E',
    expression: 'E0 - (R * T / (n * F)) * ln(Q)',
    latex: 'E = E^\\circ - \\frac{RT}{nF}\\ln Q',
    variables: [
      { name: 'E0', symbol: 'E^\\circ', unit: 'V', description: '标准电极电势' },
      { name: 'R', symbol: 'R', unit: 'J/(mol·K)', description: '气体常数' },
      { name: 'T', symbol: 'T', unit: 'K', description: '温度' },
      { name: 'n', symbol: 'n', unit: '', description: '转移电子数' },
      { name: 'F', symbol: 'F', unit: 'C/mol', description: '法拉第常数' },
      { name: 'Q', symbol: 'Q', unit: '', description: '反应商' },
    ],
    hint: '非标准状态下电池电动势', editorSource: 'E0 - (R × T / (n × F)) × ln(Q)',
  },
  {
    id: 'chem-faraday', label: '法拉第电解定律', category: 'chemistry',
    equation: 'm = M * I * t / (n * F)', target: 'm', expression: 'M * I * t / (n * F)',
    latex: 'm = \\frac{MIt}{nF}',
    variables: [
      { name: 'M', symbol: 'M', unit: 'g/mol', description: '摩尔质量' },
      { name: 'I', symbol: 'I', unit: 'A', description: '电流' },
      { name: 't', symbol: 't', unit: 's', description: '通电时间' },
      { name: 'n', symbol: 'n', unit: '', description: '电子转移数' },
      { name: 'F', symbol: 'F', unit: 'C/mol', description: '法拉第常数' },
    ],
    hint: '电解沉积质量', editorSource: 'M × I × t / (n × F)',
  },
  {
    id: 'chem-mass-fraction', label: '质量分数', category: 'chemistry',
    equation: 'w = m1 / m * 100', target: 'w', expression: 'm1 / m * 100',
    latex: 'w = \\frac{m_1}{m} \\times 100\\%',
    variables: [
      { name: 'm1', symbol: 'm_1', unit: 'g', description: '溶质质量' },
      { name: 'm', symbol: 'm', unit: 'g', description: '溶液总质量' },
    ],
    hint: '溶质质量分数（百分数）', editorSource: 'm1 / m × 100',
  },
  {
    id: 'chem-gas-density', label: '气体密度', category: 'chemistry',
    equation: 'rho = m / V', target: 'rho', expression: 'm / V', latex: '\\rho = \\frac{m}{V}',
    variables: [
      { name: 'm', symbol: 'm', unit: 'g', description: '气体质量' },
      { name: 'V', symbol: 'V', unit: 'L', description: '气体体积' },
    ],
    hint: '同温同压下气体密度', editorSource: 'm / V',
  },
];
