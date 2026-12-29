import {
  astNodeCount, derivative, evalExpr, serializeExpr, validateExpr,
  type Expr,
} from './ast.ts';
import { defaultParameters, findGeo3dPreset, type Geo3dDomain, type Geo3dExpressions } from './catalog.ts';

export type Vec3 = [number, number, number];

export interface Geo3dAnimationConfig {
  speed: number;
  loop: boolean;
  mode: 'move' | 'trace';
  tMin: number;
  tMax: number;
}

export interface Geo3dSpec {
  presetId: string;
  expressions: Geo3dExpressions;
  parameters: Record<string, number>;
  domain: Geo3dDomain;
  animation: Geo3dAnimationConfig;
  color: string;
}

export interface CompiledGeo3d {
  spec: Geo3dSpec;
  ast: { x: Expr; y: Expr; z: Expr };
  canonical: Geo3dExpressions;
  variables: string[];
  nodeCount: number;
}

export function makeGeo3dSpec(presetId: string, overrides: Record<string, number> = {}): Geo3dSpec {
  const preset = findGeo3dPreset(presetId);
  if (!preset) throw new Error(`未知投放图形：${presetId}`);
  const parameters = { ...defaultParameters(preset), ...overrides };
  const [tMin, tMax] = preset.domain.animation || preset.domain.u;
  return {
    presetId,
    expressions: { ...preset.expressions },
    parameters,
    domain: { ...preset.domain, u: [...preset.domain.u] as [number, number], v: preset.domain.v ? [...preset.domain.v] as [number, number] : undefined },
    animation: { ...preset.animation, tMin, tMax },
    color: preset.color,
  };
}

/** 把可序列化图形定义编译为精确 AST，严格校验表达式与变量。 */
export function compileGeo3d(spec: Geo3dSpec): CompiledGeo3d {
  const allowed = [...Object.keys(spec.parameters), 't', 'u', 'v'];
  const axes: Array<keyof Geo3dExpressions> = ['x', 'y', 'z'];
  const ast = {} as { x: Expr; y: Expr; z: Expr };
  const canonical = {} as Geo3dExpressions;
  const variables = new Set<string>();
  let nodeCount = 0;
  for (const axis of axes) {
    const result = validateExpr(spec.expressions[axis], allowed);
    if (!result.ok || !result.ast || !result.canonical) {
      throw new Error(`${axis} 表达式无效：${result.error || '未知错误'}`);
    }
    ast[axis] = result.ast;
    canonical[axis] = result.canonical;
    result.variables?.forEach((name) => variables.add(name));
    nodeCount += astNodeCount(result.ast);
  }
  return { spec, ast, canonical, variables: [...variables], nodeCount };
}

export function evalPoint(compiled: CompiledGeo3d, bindings: Record<string, number>): Vec3 {
  const env = { ...compiled.spec.parameters, ...bindings };
  return [evalExpr(compiled.ast.x, env), evalExpr(compiled.ast.y, env), evalExpr(compiled.ast.z, env)];
}

/** 用符号导数求曲线切向量（速度方向），用于精确朝向与运动分析。 */
export function evalTangent(compiled: CompiledGeo3d, bindings: Record<string, number>, variable = 't'): Vec3 {
  const env = { ...compiled.spec.parameters, ...bindings };
  const axes: Array<keyof Geo3dExpressions> = ['x', 'y', 'z'];
  return axes.map((axis) => evalExpr(derivative(compiled.ast[axis], variable), env)) as Vec3;
}

export interface SampledGeometry {
  /** 三角面片顶点数组，可直接写入 mesh.vertices（custom 形状） */
  vertices: number[];
  triangleCount: number;
  canonical: Geo3dExpressions;
  nodeCount: number;
}

function pushTriangle(out: number[], a: Vec3, b: Vec3, c: Vec3): void {
  out.push(...a, ...b, ...c);
}

/** 采样为自定义三角网格顶点：动点为小八面体，曲线为带状三角面，曲面为参数网格。 */
export function sampleGeometry(compiled: CompiledGeo3d): SampledGeometry {
  const { spec } = compiled;
  const vertices: number[] = [];
  if (spec.domain.v !== undefined) {
    const [u0, u1] = spec.domain.u;
    const [v0, v1] = spec.domain.v;
    const n = Math.max(4, Math.min(48, Math.round(spec.domain.samples)));
    const grid: Vec3[][] = [];
    for (let i = 0; i <= n; i += 1) {
      const u = u0 + (u1 - u0) * (i / n);
      const row: Vec3[] = [];
      for (let j = 0; j <= n; j += 1) {
        const v = v0 + (v1 - v0) * (j / n);
        row.push(evalPoint(compiled, { u, v }));
      }
      grid.push(row);
    }
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
        pushTriangle(vertices, a, b, c);
        pushTriangle(vertices, a, c, d);
      }
    }
  } else if (spec.presetId === 'point-helix') {
    const r = 0.14;
    const top: Vec3 = [0, r, 0], bottom: Vec3 = [0, -r, 0];
    const ring: Vec3[] = [[r, 0, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r]];
    for (let i = 0; i < 4; i += 1) {
      const a = ring[i], b = ring[(i + 1) % 4];
      pushTriangle(vertices, top, a, b);
      pushTriangle(vertices, bottom, b, a);
    }
  } else {
    const [t0, t1] = spec.domain.u;
    const n = Math.max(12, Math.min(240, Math.round(spec.domain.samples)));
    const thickness = 0.035;
    const strip: Array<[Vec3, Vec3]> = [];
    for (let i = 0; i <= n; i += 1) {
      const t = t0 + (t1 - t0) * (i / n);
      const p = evalPoint(compiled, { t });
      strip.push([[p[0], p[1] + thickness, p[2]], [p[0], p[1] - thickness, p[2]]]);
    }
    for (let i = 0; i < n; i += 1) {
      const [a0, a1] = strip[i], [b0, b1] = strip[i + 1];
      pushTriangle(vertices, a0, b0, b1);
      pushTriangle(vertices, a0, b1, a1);
    }
  }
  return {
    vertices,
    triangleCount: vertices.length / 9,
    canonical: compiled.canonical,
    nodeCount: compiled.nodeCount,
  };
}
