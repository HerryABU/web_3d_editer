import type { Vec3 } from '@web3d/scene-model';

/**
 * GeoGebra 世界坐标（x 右、y 进屏、z 上）↔ 编辑器场景坐标（Three.js：x 右、y 上、z 朝观察者）。
 * 两者相差绕 X 轴 +90° 的纯旋转，保持右手系与尺寸不变。
 */
function withoutNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function ggbToEditor(point: readonly [number, number, number]): Vec3 {
  return [withoutNegativeZero(point[0]), withoutNegativeZero(point[2]), withoutNegativeZero(-point[1])];
}

export function editorToGgb(point: Vec3): [number, number, number] {
  return [withoutNegativeZero(point[0]), withoutNegativeZero(-point[2]), withoutNegativeZero(point[1])];
}
