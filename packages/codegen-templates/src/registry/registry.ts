import type { EngineId, TemplateDescriptor } from '@web3d/graph-model';
import { behaviorTemplates } from '../templates/behavior/codegen.ts';
import { expressionTemplates } from '../templates/expression/codegen.ts';
import { geometryTemplates } from '../templates/geometry/index.ts';
import { lightingTemplates } from '../templates/lighting/codegen.ts';
import { motionTemplates } from '../templates/motion/index.ts';
import { physicsTemplates } from '../templates/physics/index.ts';
import type { EngineTemplateMap, TemplateWithCodegen } from './types.ts';

const union: TemplateWithCodegen[] = [
  ...geometryTemplates(),
  ...motionTemplates(),
  ...physicsTemplates(),
  ...expressionTemplates(),
  ...lightingTemplates(),
  ...behaviorTemplates(),
];

const byEngine = Object.fromEntries(
  (['babylonjs', 'threejs', 'playcanvas'] as const).map((engine) => [
    engine,
    Object.fromEntries(
      union
        .filter((t) => t.descriptor.engine === engine || t.descriptor.engine === 'all')
        .map((t) => [t.descriptor.id, t]),
    ),
  ]),
) as Record<EngineId, EngineTemplateMap>;

export function getTemplateLookup(engine: EngineId): Record<string, TemplateDescriptor> {
  return Object.fromEntries(
    Object.entries(byEngine[engine]).map(([id, t]) => [id, t.descriptor]),
  );
}

export function getTemplateImplementations(engine: EngineId): EngineTemplateMap {
  return byEngine[engine];
}

export function getAllDescriptors(): TemplateDescriptor[] {
  return union.map((t) => t.descriptor);
}
