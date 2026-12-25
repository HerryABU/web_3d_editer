export function estimateBundleBytes(code: string, imports: string[]): number {
  const joined = imports.join(' ');
  const engineWeight = joined.includes('@babylonjs') ? 4_500_000
    : joined.includes('playcanvas') ? 3_200_000
    : joined.includes('three') ? 1_400_000
    : 0;
  const physicsWeight = joined.includes('rapier') ? 2_100_000
    : joined.includes('havok') ? 1_800_000
    : 0;
  return engineWeight + physicsWeight + new TextEncoder().encode(code).length;
}
