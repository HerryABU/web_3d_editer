/**
 * GeoGebra 二次曲面 / 二次曲线矩阵（只存上三角）。
 *
 * 3D `quadric` 的 10 个系数按 [x, y, z, 1] 的对称 4×4 矩阵上三角排列：
 *   A0=m00(x²) A1=m11(y²) A2=m22(z²) A3=m33(常数)
 *   A4=m01(xy) A5=m02(xz) A6=m12(yz)
 *   A7=m03(x)  A8=m13(y)  A9=m23(z)
 * 即 F(x,y,z) = A0x²+A1y²+A2z²+2A4xy+2A5xz+2A6yz+2A7x+2A8y+2A9z+A3 = 0。
 * 该布局由官方样例（球体矩阵：A0=A1=A2=1、A3=中心平方-r²、A7..A9=-中心）反推并验证。
 */
export type QuadricMatrix = [number, number, number, number, number, number, number, number, number, number];

export interface SphereShape {
  center: [number, number, number];
  radius: number;
}

export const QUADRIC_ATTRS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'] as const;

function nearlyEqual(a: number, b: number, tolerance = 1e-6): boolean {
  return Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
}

/** 把 /matrix 的 A0..A9 属性（缺省为 0）转成数值数组。 */
export function parseQuadricMatrix(attrs: Record<string, string>): QuadricMatrix {
  return QUADRIC_ATTRS.map((key) => {
    const value = attrs[key];
    const parsed = value === undefined ? 0 : Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }) as QuadricMatrix;
}

/** 识别标准球面：对角系数相等、交叉项为 0、半径平方为正。 */
export function sphereFromQuadric(matrix: ReadonlyArray<number>, tolerance = 1e-6): SphereShape | null {
  if (matrix.length < 10) return null;
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8, a9] = matrix;
  if (!Number.isFinite(a0) || Math.abs(a0) < 1e-12) return null;
  if (!nearlyEqual(a0, a1, tolerance) || !nearlyEqual(a0, a2, tolerance)) return null;
  if (!nearlyEqual(a4, 0, tolerance) || !nearlyEqual(a5, 0, tolerance) || !nearlyEqual(a6, 0, tolerance)) return null;
  const k = a0;
  const center: [number, number, number] = [-a7 / k, -a8 / k, -a9 / k];
  const radiusSquared = center[0] ** 2 + center[1] ** 2 + center[2] ** 2 - a3 / k;
  if (!(radiusSquared > 0) || !Number.isFinite(radiusSquared)) return null;
  return { center, radius: Math.sqrt(radiusSquared) };
}

/** 由球心 / 半径生成 GeoGebra quadric 矩阵与属性。 */
export function sphereQuadric(center: readonly [number, number, number], radius: number): { matrix: QuadricMatrix; attrs: Record<string, string> } {
  const [cx, cy, cz] = center;
  const constant = cx * cx + cy * cy + cz * cz - radius * radius;
  const matrix: QuadricMatrix = [1, 1, 1, constant, 0, 0, 0, -cx, -cy, -cz];
  const attrs: Record<string, string> = {};
  QUADRIC_ATTRS.forEach((key, index) => { attrs[key] = formatQuadricNumber(matrix[index]); });
  return { matrix, attrs };
}

/** 矩阵系数输出：保留 12 位有效数字，去掉 -0 与浮点尾巴。 */
export function formatQuadricNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) < 1e-12) return '0';
  return Number(value.toPrecision(12)).toString();
}

/**
 * 2D `conic` 矩阵（对称 3×3 上三角 [A0=m00, A1=m11, A2=m22, A3=m01, A4=m02, A5=m12]）：
 *   A0x² + A1y² + 2A3xy + 2A4x + 2A5y + A2 = 0。
 * 仅用于把圆方程写进导入摘要（不参与场景渲染）。
 */
export function conicEquationText(matrix: ReadonlyArray<number>): string | null {
  if (matrix.length < 6) return null;
  const [m00, m11, m22, m01, m02, m12] = matrix;
  if (!nearlyEqual(m00, m11) || !nearlyEqual(m01, 0)) return null;
  const k = m00;
  if (Math.abs(k) < 1e-12) return null;
  const cx = -m02 / k;
  const cy = -m12 / k;
  const radiusSquared = cx * cx + cy * cy - m22 / k;
  if (!(radiusSquared > 0)) return null;
  return `(x - ${round(cx)})² + (y - ${round(cy)})² = ${round(radiusSquared)}`;
}

function round(value: number): number {
  return Number(value.toFixed(4));
}
