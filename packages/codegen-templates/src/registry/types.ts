import type { CodeBuilder } from '@web3d/codegen-core';
import type { NodeInstance, TemplateDescriptor } from '@web3d/graph-model';

export interface CodegenContext {
  builder: CodeBuilder;
  node: NodeInstance;
  inputs: Record<string, string | undefined>;
  outputVar: (portId: string) => string;
  config: <T extends string | number | boolean>(key: string) => T;
  constant: (key: string, value: string | number | boolean) => string;
  expression: (raw: string) => string;
  hasInput: (portId: string) => boolean;
  engine: 'babylonjs' | 'threejs' | 'playcanvas';
}

export type NodeCodegen = (ctx: CodegenContext) => Record<string, string>;

export interface TemplateWithCodegen {
  descriptor: TemplateDescriptor;
  codegen: NodeCodegen;
}

export type EngineTemplateMap = Record<string, TemplateWithCodegen>;
