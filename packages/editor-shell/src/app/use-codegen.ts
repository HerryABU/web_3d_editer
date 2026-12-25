import { useEffect, useState } from 'react';
import { generateCode, type GenerationResult } from '@web3d/codegen-templates';
import type { GraphDocument } from '@web3d/graph-model';

export function useCodegen(graph: GraphDocument): { result: GenerationResult | null; error: string | null } {
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    generateCode(graph)
      .then((generated) => {
        if (!active) return;
        setResult(generated);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setResult(null);
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => { active = false; };
  }, [graph]);
  return { result, error };
}
