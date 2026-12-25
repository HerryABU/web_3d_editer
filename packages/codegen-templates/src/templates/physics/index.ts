import type { TemplateWithCodegen } from '../../registry/types.ts';
import { babylonPhysicsTemplates } from './babylon.ts';
import { playcanvasPhysicsTemplates } from './playcanvas.ts';
import { threePhysicsTemplates } from './three.ts';

export function physicsTemplates(): TemplateWithCodegen[] {
  return [
    ...Object.values(babylonPhysicsTemplates()),
    ...Object.values(threePhysicsTemplates()),
    ...Object.values(playcanvasPhysicsTemplates()),
  ];
}
