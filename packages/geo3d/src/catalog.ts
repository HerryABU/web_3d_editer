/** GeoGebra 式「投放图形」目录：每个图形由精确的参数方程 AST 定义，可直接投放并生成动画。 */

export interface Geo3dParameter {
  name: string;
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface Geo3dExpressions {
  x: string;
  y: string;
  z: string;
}

export interface Geo3dDomain {
  u: [number, number];
  v?: [number, number];
  samples: number;
  /** 曲线沿参数扫掠时动画的起止 t（默认取 u 区间） */
  animation?: [number, number];
}

export interface Geo3dPreset {
  id: string;
  label: string;
  icon: string;
  category: 'point' | 'curve' | 'surface';
  summary: string;
  expressions: Geo3dExpressions;
  parameters: Geo3dParameter[];
  domain: Geo3dDomain;
  animation: { speed: number; loop: boolean; mode: 'move' | 'trace' };
  color: string;
}

export const GEO3D_CATALOG: readonly Geo3dPreset[] = [
  {
    id: 'point-helix', label: '动点 P(t)', icon: '•', category: 'point',
    summary: '沿螺旋线运动的点，x=a·cos(t)、y=a·sin(t)、z=h·t/(2π)',
    expressions: { x: 'a*cos(t)', y: 'a*sin(t)', z: 'h*t/(2*pi)' },
    parameters: [
      { name: 'a', label: '半径 a', default: 2, min: 0.2, max: 6, step: 0.1 },
      { name: 'h', label: '螺距 h', default: 1.5, min: -4, max: 4, step: 0.1 },
    ],
    domain: { u: [0, 12.566370614359172], samples: 120, animation: [0, 12.566370614359172] },
    animation: { speed: 1, loop: true, mode: 'move' },
    color: '#f59e0b',
  },
  {
    id: 'circle', label: '圆', icon: '◯', category: 'curve',
    summary: '水平圆：x=a·cos(t)、y=a·sin(t)，动点沿圆周匀速转动',
    expressions: { x: 'a*cos(t)', y: 'a*sin(t)', z: '0' },
    parameters: [{ name: 'a', label: '半径 a', default: 3, min: 0.2, max: 8, step: 0.1 }],
    domain: { u: [0, 6.283185307179586], samples: 96, animation: [0, 6.283185307179586] },
    animation: { speed: 1, loop: true, mode: 'move' },
    color: '#38bdf8',
  },
  {
    id: 'helix', label: '螺旋线', icon: '⌇', category: 'curve',
    summary: '三维螺旋：x=a·cos(t)、y=a·sin(t)、z=h·t/(2π)',
    expressions: { x: 'a*cos(t)', y: 'a*sin(t)', z: 'h*t/(2*pi)' },
    parameters: [
      { name: 'a', label: '半径 a', default: 2, min: 0.2, max: 6, step: 0.1 },
      { name: 'h', label: '螺距 h', default: 1.5, min: -4, max: 4, step: 0.1 },
    ],
    domain: { u: [0, 12.566370614359172], samples: 160 },
    animation: { speed: 1, loop: true, mode: 'move' },
    color: '#60a5fa',
  },
  {
    id: 'parabola', label: '抛物线', icon: '⌒', category: 'curve',
    summary: 'y = k·t²，动点沿抛物线运动',
    expressions: { x: 't', y: 'k*t^2', z: '0' },
    parameters: [{ name: 'k', label: '系数 k', default: 0.25, min: -1, max: 1, step: 0.05 }],
    domain: { u: [-5, 5], samples: 100, animation: [-5, 5] },
    animation: { speed: 1, loop: true, mode: 'move' },
    color: '#34d399',
  },
  {
    id: 'lissajous', label: '李萨如曲线', icon: '∞', category: 'curve',
    summary: 'x=a·sin(3t)、y=b·sin(2t)，可调频率比与振幅',
    expressions: { x: 'a*sin(3*t)', y: 'b*sin(2*t)', z: '0' },
    parameters: [
      { name: 'a', label: '振幅 a', default: 3, min: 0.5, max: 6, step: 0.1 },
      { name: 'b', label: '振幅 b', default: 2, min: 0.5, max: 6, step: 0.1 },
    ],
    domain: { u: [0, 6.283185307179586], samples: 160 },
    animation: { speed: 1, loop: true, mode: 'move' },
    color: '#c084fc',
  },
  {
    id: 'torus-knot', label: '环面结', icon: '◎', category: 'curve',
    summary: 'x=(2+cos(3t))·cos(2t)、y=(2+cos(3t))·sin(2t)、z=sin(3t)',
    expressions: { x: '(2+cos(3*t))*cos(2*t)', y: '(2+cos(3*t))*sin(2*t)', z: 'sin(3*t)' },
    parameters: [],
    domain: { u: [0, 6.283185307179586], samples: 200 },
    animation: { speed: 0.8, loop: true, mode: 'move' },
    color: '#fb7185',
  },
  {
    id: 'pendulum', label: '单摆轨迹', icon: '⟳', category: 'curve',
    summary: 'x=L·sin(t)、z=-L·cos(t)，长度 L 可调的物理摆轨迹',
    expressions: { x: 'L*sin(t)', y: '0', z: '-L*cos(t)' },
    parameters: [{ name: 'L', label: '摆长 L', default: 3, min: 0.5, max: 6, step: 0.1 }],
    domain: { u: [-1.5707963267948966, 1.5707963267948966], samples: 80, animation: [-1.5707963267948966, 1.5707963267948966] },
    animation: { speed: 0.8, loop: true, mode: 'move' },
    color: '#facc15',
  },
  {
    id: 'paraboloid', label: '抛物面', icon: '◡', category: 'surface',
    summary: 'z=k·(u²+v²)/4，旋转对称的二次曲面',
    expressions: { x: 'u', y: 'v', z: 'k*(u^2+v^2)/4' },
    parameters: [{ name: 'k', label: '开口 k', default: 0.6, min: -1.5, max: 1.5, step: 0.05 }],
    domain: { u: [-3, 3], v: [-3, 3], samples: 20 },
    animation: { speed: 0.4, loop: true, mode: 'trace' },
    color: '#22d3ee',
  },
  {
    id: 'sphere', label: '球面', icon: '◉', category: 'surface',
    summary: 'x=r·cos(u)·cos(v)、y=r·cos(u)·sin(v)、z=r·sin(u)',
    expressions: { x: 'r*cos(u)*cos(v)', y: 'r*cos(u)*sin(v)', z: 'r*sin(u)' },
    parameters: [{ name: 'r', label: '半径 r', default: 2, min: 0.3, max: 5, step: 0.1 }],
    domain: { u: [-1.5707963267948966, 1.5707963267948966], v: [0, 6.283185307179586], samples: 20 },
    animation: { speed: 0.4, loop: true, mode: 'trace' },
    color: '#818cf8',
  },
  {
    id: 'cylinder', label: '圆柱面', icon: '▯', category: 'surface',
    summary: 'x=r·cos(u)、y=r·sin(u)、z=v',
    expressions: { x: 'r*cos(u)', y: 'r*sin(u)', z: 'v' },
    parameters: [{ name: 'r', label: '半径 r', default: 1.8, min: 0.3, max: 5, step: 0.1 }],
    domain: { u: [0, 6.283185307179586], v: [-2, 2], samples: 24 },
    animation: { speed: 0.4, loop: true, mode: 'trace' },
    color: '#4ade80',
  },
  {
    id: 'cone', label: '圆锥面', icon: '△', category: 'surface',
    summary: 'x=(1-v)·r·cos(u)、y=(1-v)·r·sin(u)、z=h·v（v∈[0,1]）',
    expressions: { x: '(1-v)*r*cos(u)', y: '(1-v)*r*sin(u)', z: 'h*v' },
    parameters: [
      { name: 'r', label: '底面半径 r', default: 2, min: 0.3, max: 5, step: 0.1 },
      { name: 'h', label: '高 h', default: 3, min: 0.5, max: 6, step: 0.1 },
    ],
    domain: { u: [0, 6.283185307179586], v: [0, 1], samples: 24 },
    animation: { speed: 0.4, loop: true, mode: 'trace' },
    color: '#fb923c',
  },
  {
    id: 'plane', label: '斜平面', icon: '▱', category: 'surface',
    summary: 'z = a·u + b·v，可实时调整斜率',
    expressions: { x: 'u', y: 'v', z: 'a*u + b*v' },
    parameters: [
      { name: 'a', label: '斜率 a', default: 0.4, min: -2, max: 2, step: 0.05 },
      { name: 'b', label: '斜率 b', default: -0.3, min: -2, max: 2, step: 0.05 },
    ],
    domain: { u: [-3, 3], v: [-3, 3], samples: 12 },
    animation: { speed: 0.4, loop: true, mode: 'trace' },
    color: '#94a3b8',
  },
];

export function findGeo3dPreset(id: string): Geo3dPreset | undefined {
  return GEO3D_CATALOG.find((preset) => preset.id === id);
}

export function defaultParameters(preset: Geo3dPreset): Record<string, number> {
  return Object.fromEntries(preset.parameters.map((param) => [param.name, param.default]));
}
