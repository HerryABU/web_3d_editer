import { elementNumberValue, elementPoint3d, elementQuadricMatrix } from '../geogebra/accessors.ts';
import type { GgbCommand, GgbElement } from '../geogebra/model.ts';
import { sphereFromQuadric, type SphereShape } from '../geometry/quadric.ts';

/**
 * 解析 GeoGebra 球体（quadric 元素）：
 * 1. 元素自带 <matrix>（旧格式 / 保存后的自由对象）→ 直接识别标准球面矩阵；
 * 2. 由 Sphere(球心点, 半径) 命令生成（GeoGebra 5+ 保存时省略 matrix）→ 读取球心 point3d 坐标与半径数值。
 * 返回 null 表示不是可识别的球（例如圆锥 / 椭球）。
 */
export function resolveImportedSphere(
  element: GgbElement,
  elementsByLabel: Map<string, GgbElement>,
  commandByOutput: Map<string, GgbCommand>,
): SphereShape | null {
  const matrix = elementQuadricMatrix(element);
  if (matrix) {
    const fromMatrix = sphereFromQuadric(matrix);
    if (fromMatrix) return fromMatrix;
  }
  const command = commandByOutput.get(element.label);
  if (!command || command.name !== 'Sphere') return null;
  const pointLabel = command.input.a0;
  const radiusLabel = command.input.a1;
  if (!pointLabel || !radiusLabel) return null;
  const pointElement = elementsByLabel.get(pointLabel);
  const center = pointElement ? elementPoint3d(pointElement) : null;
  if (!center) return null;
  let radius: number | null = null;
  const radiusElement = elementsByLabel.get(radiusLabel);
  if (radiusElement) {
    radius = elementNumberValue(radiusElement);
  } else {
    const literal = Number(radiusLabel);
    radius = Number.isFinite(literal) ? literal : null;
  }
  if (radius === null || !(radius > 0) || !Number.isFinite(radius)) return null;
  return { center, radius };
}
