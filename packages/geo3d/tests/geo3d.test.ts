import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GEO3D_CATALOG, astNodeCount, compileGeo3d, compileGeo3dRuntime, createGeo3dEvaluator,
  derivative, evalExpr, makeGeo3dSpec, parseExpr, sampleGeometry, serializeExpr, toJsExpr,
  validateExpr,
} from '../src/index.ts';

test('精确 AST：十进制字面量以有理数保存，常量折叠不产生浮点误差', () => {
  const ast = parseExpr('0.1 + 0.2');
  assert.equal(ast.kind, 'num', '0.1 + 0.2 在 AST 层被精确折叠为有理数 3/10');
  assert.equal(serializeExpr(ast), '0.3');
  assert.equal(evalExpr(ast), 0.3);
  assert.equal((ast.kind === 'num' ? BigInt(ast.value.n) : 0n), 3n);
  assert.equal((ast.kind === 'num' ? BigInt(ast.value.d) : 0n), 10n);
  assert.equal(serializeExpr(parseExpr('1.25e-2 + 1/8')), '0.1375');
  assert.equal(serializeExpr(parseExpr('2^3 * 3 - 4/2')), '22');
  assert.equal(astNodeCount(parseExpr('a*cos(t) + 1')), 6);
});

test('表达式校验拒绝非法字符、未知变量与错误函数参数个数', () => {
  assert.equal(validateExpr('a*sin(t)', ['a', 't']).ok, true);
  assert.match(validateExpr('a*sin(t)', ['t']).error || '', /未知变量/);
  assert.match(validateExpr('sin(1, 2)').error || '', /需要 1 个参数/);
  assert.match(validateExpr('2 + * 3').error || '', /无法解析/);
  assert.match(validateExpr('1 / 0').error || '', /除以 0/);
});

test('符号求导正确应用链式法则并可用于速度向量', () => {
  const d = derivative(parseExpr('a*sin(2*t)'), 't');
  assert.equal(evalExpr(d, { a: 3, t: 0 }), 6);
  assert.ok(Math.abs(evalExpr(d, { a: 3, t: Math.PI / 4 })) < 1e-12);
  assert.ok(serializeExpr(d).includes('cos((2 * t))'));
});

test('全部投放图形目录的表达式可编译、采样并输出有限顶点', () => {
  assert.ok(GEO3D_CATALOG.length >= 10);
  for (const preset of GEO3D_CATALOG) {
    const spec = makeGeo3dSpec(preset.id);
    const compiled = compileGeo3d(spec);
    assert.ok(compiled.nodeCount > 0, preset.id);
    const sampled = sampleGeometry(compiled);
    assert.ok(sampled.triangleCount > 0, preset.id);
    assert.ok(sampled.vertices.every((n) => Number.isFinite(n)), preset.id);
    assert.ok(sampled.vertices.length % 9 === 0, preset.id);
    assert.equal(sampled.canonical.x, compiled.canonical.x);
  }
});

test('动点动画按精确参数方程运动，导数给出切向速度且循环播放', () => {
  const evaluator = createGeo3dEvaluator(makeGeo3dSpec('point-helix', { a: 2, h: 4 }));
  const start = evaluator.frame(0);
  const quarter = evaluator.frame((2 * Math.PI / 1) / 4);
  // t=π/2 时 x=0, y=2, z=h*(π/2)/(2π)=1
  assert.ok(Math.abs(start.position[0] - 2) < 1e-9);
  assert.ok(Math.abs(start.position[1]) < 1e-9);
  assert.ok(Math.abs(quarter.position[0]) < 1e-9);
  assert.ok(Math.abs(quarter.position[1] - 2) < 1e-9);
  assert.ok(Math.abs(quarter.position[2] - 1) < 1e-9);
  assert.ok(Math.abs(quarter.tangent[0] + 2) < 1e-9, '速度为 (-2, 0, h/(2π))');
  assert.equal(evaluator.parameterAt(1000) >= evaluator.spec.animation.tMin, true);
  assert.ok(evaluator.parameterAt(1000) <= evaluator.spec.animation.tMax);
});

test('自定义参数方程可覆盖投放图形，生成无 eval 的 JS 运行时代码', () => {
  const spec = makeGeo3dSpec('helix', { a: 1.5, h: 2 });
  spec.expressions = { x: 'a*t', y: 'b*sin(t)', z: '0' };
  spec.parameters.b = 2;
  const script = compileGeo3dRuntime([{ entityId: 'e1', spec }]);
  assert.ok(script.includes('var a = 1.5;'));
  assert.ok(script.includes('var b = 2;'));
  assert.ok(script.includes('Math.sin(t)'));
  assert.ok(!script.includes('eval('));
  assert.ok(!script.includes('</script'));
  assert.doesNotThrow(() => new Function(script));
});
