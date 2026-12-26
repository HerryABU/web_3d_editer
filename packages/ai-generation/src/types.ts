import type { UiFramework } from '@web3d/project-model';

/** 转发给 AI 的三部分提示词（用户提示词 / 系统提示词 / 系统功能文档），各自独立保留以便审计与复现。 */
export interface AiPromptBundle {
  userPrompt: string;
  systemPrompt: string;
  systemDocs: string;
}

export interface AiGeneratedFile {
  path: string;
  content: string;
}

export interface AiGenerationResult {
  files: AiGeneratedFile[];
  explanation: string;
  provider: 'ai-endpoint' | 'offline-template';
  bundle: AiPromptBundle;
  framework: UiFramework;
}

export interface AiProviderOptions {
  /** OpenAI 兼容的 /chat/completions 完整地址 */
  endpoint?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

/** 由编辑器真实目录自动拼装的系统功能文档输入。 */
export interface AiCatalogInput {
  modes: string[];
  frameworks: string[];
  blocks: string[];
  formulas: string[];
  motionCommands: string[];
  blueprints: string[];
  prefabs: string[];
  htmlPresets: string[];
  templates: string[];
  integrations: string[];
}
