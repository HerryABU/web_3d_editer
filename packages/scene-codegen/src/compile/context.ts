import type { CodeBuilder } from '@web3d/codegen-core';
import type { SceneDocument, ViewportEngine } from '@web3d/scene-model';
import { safeIdentifier } from '@web3d/codegen-core';

export interface CompileOptions {
  stripNodeMarkers?: boolean;
}

export interface SceneCompileResult {
  code: string;
  engine: ViewportEngine;
  imports: string[];
  constants: Record<string, string>;
  lineCount: number;
  estimatedBundleBytes: number;
  entityCount: number;
  blueprintCount: number;
}

export function entityVar(id: string): string {
  return `e_${safeIdentifier(id)}`;
}

export function sceneUsesPhysics(scene: SceneDocument): boolean {
  if (Object.values(scene.entities).some((e) => e.components.rigidbody)) return true;
  return Object.values(scene.blueprints).some((graph) => graph.nodes.some((n) => n.type.startsWith('physics-')));
}

export function sceneUsesOrbit(scene: SceneDocument): boolean {
  if (Object.values(scene.entities).some((e) => e.components.camera?.autoRotate)) return true;
  return Object.values(scene.blueprints).some((graph) => graph.nodes.some((n) => n.type === 'motion-orbit'));
}

export interface EmitContext {
  scene: SceneDocument;
  builder: CodeBuilder;
  usesPhysics: boolean;
}
