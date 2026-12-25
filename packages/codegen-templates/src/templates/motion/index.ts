import type { TemplateWithCodegen } from '../../registry/types.ts';
import { babylonMotionTemplates } from './babylon.ts';
import { playcanvasMotionTemplates } from './playcanvas.ts';
import { threeMotionTemplates } from './three.ts';

export function motionTemplates(): TemplateWithCodegen[] {
  return [
    ...Object.values(babylonMotionTemplates()),
    ...Object.values(threeMotionTemplates()),
    ...Object.values(playcanvasMotionTemplates()),
  ];
}
