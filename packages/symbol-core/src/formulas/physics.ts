import type { SymbolFormula } from './types.ts';

export const PHYSICS_FORMULAS: SymbolFormula[] = [
  {
    id: 'phys-newton-second', label: '牛顿第二定律', category: 'physics',
    equation: 'F = m * a', target: 'F', expression: 'm * a', latex: 'F = ma',
    variables: [
      { name: 'm', symbol: 'm', unit: 'kg', description: '质量' },
      { name: 'a', symbol: 'a', unit: 'm/s²', description: '加速度' },
    ],
    hint: '合外力等于质量乘加速度', editorSource: 'm × a',
  },
  {
    id: 'phys-kinetic-energy', label: '动能', category: 'physics',
    equation: 'Ek = m * v^2 / 2', target: 'Ek', expression: 'm * v^2 / 2', latex: 'E_k = \\frac{1}{2}mv^2',
    variables: [
      { name: 'm', symbol: 'm', unit: 'kg', description: '质量' },
      { name: 'v', symbol: 'v', unit: 'm/s', description: '速度' },
    ],
    hint: '经典力学动能', editorSource: 'm × v^2 / 2',
  },
  {
    id: 'phys-potential-energy', label: '重力势能', category: 'physics',
    equation: 'Ep = m * g * h', target: 'Ep', expression: 'm * g * h', latex: 'E_p = mgh',
    variables: [
      { name: 'm', symbol: 'm', unit: 'kg', description: '质量' },
      { name: 'g', symbol: 'g', unit: 'm/s²', description: '重力加速度' },
      { name: 'h', symbol: 'h', unit: 'm', description: '高度' },
    ],
    hint: '近地面重力势能', editorSource: 'm × g × h',
  },
  {
    id: 'phys-uniform-accel', label: '匀加速位移', category: 'physics',
    equation: 's = v0 * t + a * t^2 / 2', target: 's', expression: 'v0 * t + a * t^2 / 2',
    latex: 's = v_0 t + \\frac{1}{2}at^2',
    variables: [
      { name: 'v0', symbol: 'v_0', unit: 'm/s', description: '初速度' },
      { name: 'a', symbol: 'a', unit: 'm/s²', description: '加速度' },
      { name: 't', symbol: 't', unit: 's', description: '时间' },
    ],
    hint: '匀变速直线运动位移', editorSource: 'v0 × t + a × t^2 / 2',
  },
  {
    id: 'phys-free-fall', label: '自由落体', category: 'physics',
    equation: 's = g * t^2 / 2', target: 's', expression: 'g * t^2 / 2', latex: 's = \\frac{1}{2}gt^2',
    variables: [
      { name: 'g', symbol: 'g', unit: 'm/s²', description: '重力加速度' },
      { name: 't', symbol: 't', unit: 's', description: '下落时间' },
    ],
    hint: '初速度为零的自由落体位移', editorSource: 'g × t^2 / 2',
  },
  {
    id: 'phys-momentum', label: '动量', category: 'physics',
    equation: 'p = m * v', target: 'p', expression: 'm * v', latex: 'p = mv',
    variables: [
      { name: 'm', symbol: 'm', unit: 'kg', description: '质量' },
      { name: 'v', symbol: 'v', unit: 'm/s', description: '速度' },
    ],
    hint: '线性动量', editorSource: 'm × v',
  },
  {
    id: 'phys-gravitation', label: '万有引力', category: 'physics',
    equation: 'F = G * m1 * m2 / r^2', target: 'F', expression: 'G * m1 * m2 / r^2',
    latex: 'F = G\\frac{m_1 m_2}{r^2}',
    variables: [
      { name: 'G', symbol: 'G', unit: 'N·m²/kg²', description: '引力常量' },
      { name: 'm1', symbol: 'm_1', unit: 'kg', description: '质量 1' },
      { name: 'm2', symbol: 'm_2', unit: 'kg', description: '质量 2' },
      { name: 'r', symbol: 'r', unit: 'm', description: '质心距' },
    ],
    hint: '两质点间的万有引力', editorSource: 'G × m1 × m2 / r^2',
  },
  {
    id: 'phys-coulomb', label: '库仑定律', category: 'physics',
    equation: 'F = k * q1 * q2 / r^2', target: 'F', expression: 'k * q1 * q2 / r^2',
    latex: 'F = k\\frac{q_1 q_2}{r^2}',
    variables: [
      { name: 'k', symbol: 'k', unit: 'N·m²/C²', description: '静电力常量' },
      { name: 'q1', symbol: 'q_1', unit: 'C', description: '电荷 1' },
      { name: 'q2', symbol: 'q_2', unit: 'C', description: '电荷 2' },
      { name: 'r', symbol: 'r', unit: 'm', description: '电荷间距' },
    ],
    hint: '真空中两点电荷静电力', editorSource: 'k × q1 × q2 / r^2',
  },
  {
    id: 'phys-ohm', label: '欧姆定律', category: 'physics',
    equation: 'I = U / R', target: 'I', expression: 'U / R', latex: 'I = \\frac{U}{R}',
    variables: [
      { name: 'U', symbol: 'U', unit: 'V', description: '电压' },
      { name: 'R', symbol: 'R', unit: 'Ω', description: '电阻' },
    ],
    hint: '电流与电压、电阻关系', editorSource: 'U / R',
  },
  {
    id: 'phys-electric-power', label: '电功率', category: 'physics',
    equation: 'P = U * I', target: 'P', expression: 'U * I', latex: 'P = UI',
    variables: [
      { name: 'U', symbol: 'U', unit: 'V', description: '电压' },
      { name: 'I', symbol: 'I', unit: 'A', description: '电流' },
    ],
    hint: '直流电功率', editorSource: 'U × I',
  },
  {
    id: 'phys-parallel-resistance', label: '并联电阻', category: 'physics',
    equation: 'R = R1 * R2 / (R1 + R2)', target: 'R', expression: 'R1 * R2 / (R1 + R2)',
    latex: 'R = \\frac{R_1 R_2}{R_1 + R_2}',
    variables: [
      { name: 'R1', symbol: 'R_1', unit: 'Ω', description: '电阻 1' },
      { name: 'R2', symbol: 'R_2', unit: 'Ω', description: '电阻 2' },
    ],
    hint: '两个电阻并联的等效电阻', editorSource: 'R1 × R2 / (R1 + R2)',
  },
  {
    id: 'phys-mass-energy', label: '质能方程', category: 'physics',
    equation: 'E = m * c^2', target: 'E', expression: 'm * c^2', latex: 'E = mc^2',
    variables: [
      { name: 'm', symbol: 'm', unit: 'kg', description: '质量' },
      { name: 'c', symbol: 'c', unit: 'm/s', description: '光速' },
    ],
    hint: '狭义相对论质能等价', editorSource: 'm × c^2',
  },
  {
    id: 'phys-pendulum', label: '单摆周期', category: 'physics',
    equation: 'T = 2 * pi * sqrt(L / g)', target: 'T', expression: '2 * pi * sqrt(L / g)',
    latex: 'T = 2\\pi\\sqrt{\\frac{L}{g}}',
    variables: [
      { name: 'L', symbol: 'L', unit: 'm', description: '摆长' },
      { name: 'g', symbol: 'g', unit: 'm/s²', description: '重力加速度' },
    ],
    hint: '小角度单摆周期', editorSource: '2 × π × √(L / g)',
  },
  {
    id: 'phys-hooke', label: '胡克定律', category: 'physics',
    equation: 'F = k * x', target: 'F', expression: 'k * x', latex: 'F = kx',
    variables: [
      { name: 'k', symbol: 'k', unit: 'N/m', description: '劲度系数' },
      { name: 'x', symbol: 'x', unit: 'm', description: '形变量' },
    ],
    hint: '弹簧弹力', editorSource: 'k × x',
  },
  {
    id: 'phys-wave', label: '波速公式', category: 'physics',
    equation: 'v = lambda * f', target: 'v', expression: 'lambda * f', latex: 'v = \\lambda f',
    variables: [
      { name: 'lambda', symbol: '\\lambda', unit: 'm', description: '波长' },
      { name: 'f', symbol: 'f', unit: 'Hz', description: '频率' },
    ],
    hint: '波速、波长与频率', editorSource: 'lambda × f',
  },
  {
    id: 'phys-ideal-gas', label: '理想气体状态方程', category: 'physics',
    equation: 'p * V = n * R * T', target: 'p', expression: 'n * R * T / V',
    latex: 'pV = nRT',
    variables: [
      { name: 'n', symbol: 'n', unit: 'mol', description: '物质的量' },
      { name: 'R', symbol: 'R', unit: 'J/(mol·K)', description: '气体常数' },
      { name: 'T', symbol: 'T', unit: 'K', description: '热力学温度' },
      { name: 'V', symbol: 'V', unit: 'm³', description: '体积' },
    ],
    hint: '求压强 p（也可对任意变量求解）', editorSource: 'n × R × T / V',
  },
];
