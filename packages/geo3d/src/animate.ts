import { derivative, toJsExpr } from './ast.ts';
import { compileGeo3d, evalPoint, evalTangent, type CompiledGeo3d, type Geo3dSpec, type Vec3 } from './sample.ts';

export interface Geo3dFrame {
  t: number;
  position: Vec3;
  tangent: Vec3;
}

/** 由播放时长与速度求当前参数 t（精确限定在 [tMin, tMax]）。 */
export function animationParameter(spec: Geo3dSpec, elapsedSeconds: number): number {
  const { tMin, tMax, speed, loop } = spec.animation;
  const span = Math.max(1e-6, tMax - tMin);
  const raw = Math.max(0, elapsedSeconds) * speed;
  if (loop) return tMin + (raw % span);
  return Math.min(tMax, tMin + raw);
}

export interface Geo3dEvaluator {
  spec: Geo3dSpec;
  compiled: CompiledGeo3d;
  frame(elapsedSeconds: number, bindings?: Record<string, number>): Geo3dFrame;
  parameterAt(elapsedSeconds: number): number;
}

/** 预编译精确 AST 与导数，避免每帧重新解析字符串。 */
export function createGeo3dEvaluator(spec: Geo3dSpec): Geo3dEvaluator {
  const compiled = compileGeo3d(spec);
  return {
    spec,
    compiled,
    parameterAt: (elapsed) => animationParameter(spec, elapsed),
    frame(elapsed, bindings = {}) {
      const t = animationParameter(spec, elapsed);
      const env = { ...bindings, t };
      return { t, position: evalPoint(compiled, env), tangent: evalTangent(compiled, env) };
    },
  };
}

/**
 * 生成可嵌入成品 HTML 的 3D 参数动画脚本（基于 AST 转译的 JS 表达式，无字符串 eval）。
 * 约定宿主场景里每个实体对象带 userData.entityId。
 */
export function compileGeo3dRuntime(entries: Array<{ entityId: string; spec: Geo3dSpec }>): string {
  if (entries.length === 0) return '';
  const items = entries.map(({ entityId, spec }) => {
    const compiled = compileGeo3d(spec);
    const env = Object.keys(spec.parameters);
    const paramDecl = env.map((name) => `var ${name} = ${JSON.stringify(spec.parameters[name])};`).join(' ');
    const makeFn = (expr: ReturnType<typeof compileGeo3d>['ast']['x'], vars: string[]) =>
      `(function (${vars.join(', ')}) { ${paramDecl} return (${toJsExpr(expr)}); })`;
    const dExpr = {
      x: derivative(compiled.ast.x, 't'),
      y: derivative(compiled.ast.y, 't'),
      z: derivative(compiled.ast.z, 't'),
    };
    const args = [...env, 't'];
    return `  {
    id: ${JSON.stringify(entityId)},
    tMin: ${spec.animation.tMin},
    tMax: ${spec.animation.tMax},
    speed: ${spec.animation.speed},
    loop: ${spec.animation.loop},
    pos: { x: ${makeFn(compiled.ast.x, args)}, y: ${makeFn(compiled.ast.y, args)}, z: ${makeFn(compiled.ast.z, args)} },
    vel: { x: ${makeFn(dExpr.x, args)}, y: ${makeFn(dExpr.y, args)}, z: ${makeFn(dExpr.z, args)} }
  }`;
  }).join(',\n');
  return `(function () {
var items = [
${items}
];
function findObject(root, id) {
  var found = null;
  root.traverse(function (obj) { if (!found && obj.userData && obj.userData.entityId === id) found = obj; });
  return found;
}
function tick(now) {
  var elapsed = now / 1000;
  var root = typeof scene !== 'undefined' ? scene : (typeof window !== 'undefined' ? window.scene : null);
  if (root && root.traverse) {
    items.forEach(function (item) {
      var obj = findObject(root, item.id);
      if (!obj) return;
      var span = Math.max(0.000001, item.tMax - item.tMin);
      var raw = elapsed * item.speed;
      var t = item.loop ? item.tMin + (raw % span) : Math.min(item.tMax, item.tMin + raw);
      obj.position.set(item.pos.x(t), item.pos.y(t), item.pos.z(t));
      var vx = item.vel.x(t), vy = item.vel.y(t), vz = item.vel.z(t);
      if (vx * vx + vy * vy + vz * vz > 0.000001) obj.lookAt(obj.position.x + vx, obj.position.y + vy, obj.position.z + vz);
    });
  }
  requestAnimationFrame(tick);
}
if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);
})();`;
}
