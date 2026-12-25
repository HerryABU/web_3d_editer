import { useEffect, useState } from 'react';
import { compileScene, type SceneCompileResult } from '@web3d/scene-codegen';
import type { SceneDocument } from '@web3d/scene-model';

export function useSceneCodegen(scene: SceneDocument): { result: SceneCompileResult | null; error: string | null } {
  const [result, setResult] = useState<SceneCompileResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    compileScene(scene)
      .then((compiled) => { if (active) { setResult(compiled); setError(null); } })
      .catch((err: unknown) => { if (active) { setResult(null); setError(err instanceof Error ? err.message : String(err)); } });
    return () => { active = false; };
  }, [scene]);
  return { result, error };
}
