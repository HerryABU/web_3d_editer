import type { GraphDocument } from '@web3d/graph-model';
import type { Entity, SceneDocument } from '@web3d/scene-model';

/** 可在编辑器里用一句命令应用到选中对象的动作模板（对应 codegen-templates 的 motion-* 节点）。 */
export type MotionCommandKind = 'circle' | 'ellipse' | 'parabola' | 'bounce' | 'linear' | 'sine' | 'orbit';

export interface MotionCommandDescriptor {
  kind: MotionCommandKind;
  label: string;
  icon: string;
  summary: string;
  /** 示例命令文本（傻瓜式提示，可直接复制） */
  example: string;
  keywords: string[];
  config: Record<string, string | number | boolean>;
}

export const MOTION_COMMAND_CATALOG: MotionCommandDescriptor[] = [
  {
    kind: 'circle', label: '圆周运动', icon: '◯',
    summary: '绕起点在水平面做匀速圆周运动，半径与角速度可调',
    example: '让球体做圆周运动',
    keywords: ['圆周', '环形', '绕圈', '转圈'],
    config: { radius: 3, speed: 1 },
  },
  {
    kind: 'ellipse', label: '椭圆轨道', icon: '⬭',
    summary: '沿椭圆轨迹绕行，X/Z 半径分别控制长短轴',
    example: '让球体沿椭圆轨道运动',
    keywords: ['椭圆'],
    config: { radiusX: 4, radiusZ: 2, speed: 0.8 },
  },
  {
    kind: 'parabola', label: '抛物线运动', icon: '⌒',
    summary: '从起点沿抛物线跃迁，可循环播放',
    example: '让立方体做抛物线运动',
    keywords: ['抛物', '抛射', '跳跃'],
    config: { distance: 6, peak: 3, duration: 2, loop: true },
  },
  {
    kind: 'bounce', label: '碰撞翻转', icon: '⟳',
    summary: '受重力下落，落地反弹并翻转，同时向前滑行',
    example: '让立方体碰撞翻转',
    keywords: ['碰撞', '反弹', '翻转', '弹跳', '落地'],
    config: { gravity: 9.81, restitution: 0.65, drift: '1.2' },
  },
  {
    kind: 'linear', label: '匀速直线', icon: '→',
    summary: '沿指定坐标轴以恒定速度直线移动',
    example: '让对象匀速直线前进',
    keywords: ['直线', '匀速'],
    config: { velocity: '1.5', axis: 'x' },
  },
  {
    kind: 'sine', label: '正弦振动', icon: '∿',
    summary: '沿竖直方向做正弦往复运动',
    example: '让球体正弦振动',
    keywords: ['正弦', '振动'],
    config: { displacement: 'sin(t) * 0.8', frequency: 1 },
  },
  {
    kind: 'orbit', label: '环绕相机', icon: '◎',
    summary: '让相机环绕目标对象自动旋转（展示 / 巡检视角）',
    example: '让相机环绕选中对象',
    keywords: ['环绕', '相机', '轨道'],
    config: { radius: 8, speed: 0.6, autoRotate: true },
  },
];

export function findMotionCommand(kind: string): MotionCommandDescriptor | undefined {
  return MOTION_COMMAND_CATALOG.find((item) => item.kind === kind);
}

/** 可以作为动作目标的网格对象（按场景树顺序）。 */
export function meshEntities(scene: SceneDocument): Entity[] {
  const ordered: Entity[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    const entity = scene.entities[id];
    if (!entity || seen.has(id)) return;
    seen.add(id);
    if (entity.components.mesh) ordered.push(entity);
    entity.children.forEach(visit);
  };
  scene.rootIds.forEach(visit);
  Object.values(scene.entities).forEach((entity) => {
    if (!seen.has(entity.id) && entity.components.mesh) ordered.push(entity);
  });
  return ordered;
}

export interface ParsedMotionCommand {
  kind: MotionCommandKind | null;
  /** 命令里点名的对象 id；未点名时为 null，由调用方回退到当前选中对象 */
  entityId: string | null;
  error: string | null;
}

/** 傻瓜式命令解析：识别「让球体做圆周运动」这类命令中的动作与对象名。 */
export function parseMotionCommand(input: string, scene: SceneDocument): ParsedMotionCommand {
  const text = input.replace(/^[/／]\s*/, '').trim();
  if (!text) return { kind: null, entityId: null, error: '请输入动作命令，例如：让球体做圆周运动' };
  const candidates = MOTION_COMMAND_CATALOG.filter((command) => command.keywords.some((word) => text.includes(word)));
  if (!candidates.length) {
    return { kind: null, entityId: null, error: '没有识别到动作，可试试：圆周运动、椭圆轨道、抛物线、碰撞翻转、匀速直线、正弦振动、环绕相机' };
  }
  // 关键字更长（更具体）的命令优先，例如「碰撞翻转」优先于单个字匹配
  const best = [...candidates].sort((a, b) => {
    const score = (item: MotionCommandDescriptor) => Math.max(...item.keywords.filter((w) => text.includes(w)).map((w) => w.length));
    return score(b) - score(a);
  })[0];
  const named = meshEntities(scene)
    .filter((entity) => entity.name && text.includes(entity.name))
    .sort((a, b) => b.name.length - a.name.length)[0];
  return { kind: best.kind, entityId: named ? named.id : null, error: null };
}

let motionSeq = 0;

function nextBlueprintId(kind: MotionCommandKind, entityId: string): string {
  motionSeq += 1;
  return `bp_${kind}_${entityId}_${Date.now().toString(36)}${motionSeq.toString(36)}`;
}

/** 生成「宿主实体 → 动作」的最小行为蓝图：只有 behavior-self 与 motion-* 两个节点。 */
export function buildMotionBlueprint(
  scene: SceneDocument,
  kind: MotionCommandKind,
  blueprintId: string,
): GraphDocument {
  const command = findMotionCommand(kind);
  return {
    schemaVersion: 1,
    engine: scene.engine,
    name: `motion-${kind}`,
    nodes: [
      { id: 'b_self', type: 'behavior-self', position: { x: 40, y: 120 }, config: {} },
      {
        id: 'b_motion',
        type: `motion-${kind}`,
        position: { x: 320, y: 80 },
        config: { ...(command ? command.config : {}) },
      },
    ],
    edges: [
      { id: 'be_motion', from: { nodeId: 'b_self', portId: 'mesh' }, to: { nodeId: 'b_motion', portId: 'target' } },
    ],
  };
}

export type MotionApplyResult =
  | { ok: true; scene: SceneDocument; blueprintId: string; entity: Entity }
  | { ok: false; error: string };

/** 把动作命令应用到指定网格对象：写入行为蓝图并挂到实体的 behavior 组件（不可变更新）。 */
export function applyMotionCommand(scene: SceneDocument, entityId: string, kind: MotionCommandKind): MotionApplyResult {
  const entity = scene.entities[entityId];
  if (!entity) return { ok: false, error: '请先选中一个对象，再应用动作命令' };
  if (!entity.components.mesh) return { ok: false, error: `对象「${entity.name}」不是网格对象，动作命令需要应用到球体、立方体等网格上` };
  const command = findMotionCommand(kind);
  if (!command) return { ok: false, error: `未知动作命令：${kind}` };
  const blueprintId = nextBlueprintId(kind, entityId);
  const blueprint = buildMotionBlueprint(scene, kind, blueprintId);
  const nextEntity: Entity = { ...entity, components: { ...entity.components, behavior: { blueprintId } } };
  const nextScene: SceneDocument = {
    ...scene,
    entities: { ...scene.entities, [entityId]: nextEntity },
    blueprints: { ...scene.blueprints, [blueprintId]: blueprint },
  };
  return { ok: true, scene: nextScene, blueprintId, entity: nextEntity };
}

export type MotionRunResult =
  | {
    ok: true;
    scene: SceneDocument;
    blueprintId: string;
    entity: Entity;
    kind: MotionCommandKind;
    label: string;
    message: string;
  }
  | { ok: false; error: string };

/**
 * 傻瓜式「一句话生成代码」的完整动作：解析中文命令 → 命名的对象或当前选中对象 →
 * 挂上运动行为蓝图，并返回可直接写入控制台 / 提交历史的说明。
 */
export function runMotionCommand(
  scene: SceneDocument,
  input: string,
  selectedEntityId: string | null,
): MotionRunResult {
  const parsed = parseMotionCommand(input, scene);
  if (parsed.error || !parsed.kind) return { ok: false, error: parsed.error || '没有识别到动作命令' };
  const targetId = parsed.entityId ?? selectedEntityId;
  if (!targetId) {
    return { ok: false, error: '命令里没有点名对象，请先在场景树或视口里选中一个网格对象，例如：让球体做圆周运动' };
  }
  const applied = applyMotionCommand(scene, targetId, parsed.kind);
  if (!applied.ok) return { ok: false, error: applied.error };
  const command = findMotionCommand(parsed.kind);
  const label = command ? command.label : parsed.kind;
  return {
    ok: true,
    scene: applied.scene,
    blueprintId: applied.blueprintId,
    entity: applied.entity,
    kind: parsed.kind,
    label,
    message: `已为「${applied.entity.name}」生成「${label}」行为蓝图（motion-${parsed.kind}），生成代码已实时更新，可在「生成代码」面板查看并点 ▶ Play 预览`,
  };
}
