import type { TemplateWithCodegen } from '../../registry/types.ts';
import { babylonGeometryTemplates } from './babylon.ts';
import { playcanvasGeometryTemplates } from './playcanvas.ts';
import { threeGeometryTemplates } from './three.ts';

export function geometryTemplates(): TemplateWithCodegen[] {
  return [
    ...Object.values(babylonGeometryTemplates()),
    ...Object.values(threeGeometryTemplates()),
    ...Object.values(playcanvasGeometryTemplates()),
  ];
}
