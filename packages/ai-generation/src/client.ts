import type { UiFramework } from '@web3d/project-model';
import { generateOfflineProject } from './offline-generator.ts';
import { toOpenAiMessages } from './prompt-bundle.ts';
import type { AiGeneratedFile, AiGenerationResult, AiPromptBundle, AiProviderOptions } from './types.ts';

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI 返回内容中未找到 JSON 对象');
  return JSON.parse(candidate.slice(start, end + 1));
}

function sanitizePath(raw: string): string {
  const path = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!path || path.includes('..') || path.includes(':')) throw new Error(`非法生成文件路径：${raw}`);
  return path;
}

/** 把 AI 返回结构校验为安全的文件列表（拒绝路径穿越与超大内容）。 */
export function parseGeneratedFiles(raw: unknown): { files: AiGeneratedFile[]; explanation: string } {
  const data = raw as Record<string, unknown>;
  if (!data || !Array.isArray(data.files)) throw new Error('AI 返回缺少 files 数组');
  const files = data.files.slice(0, 100).map((item) => {
    const entry = item as Record<string, unknown>;
    if (typeof entry?.path !== 'string' || typeof entry?.content !== 'string') throw new Error('生成文件缺少 path 或 content');
    if (entry.content.length > 500_000) throw new Error(`生成文件过大：${entry.path}`);
    return { path: sanitizePath(entry.path), content: entry.content };
  });
  return { files, explanation: typeof data.explanation === 'string' ? data.explanation : '' };
}

/**
 * 转发「用户提示词 + 系统提示词 + 系统功能文档」给 AI 端点。
 * 未配置 endpoint 时走离线确定性生成器，保证桌面上无密钥也能体验完整编译链。
 */
export async function generateWithAi(
  bundle: AiPromptBundle,
  framework: UiFramework,
  options: AiProviderOptions = {},
  fetchImpl: typeof fetch = fetch,
): Promise<AiGenerationResult> {
  if (!bundle.userPrompt) throw new Error('请先输入用户提示词');
  if (!options.endpoint) return generateOfflineProject(bundle, framework);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 60000);
  try {
    const response = await fetchImpl(options.endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: options.model || 'gpt-4o-mini',
        temperature: 0.2,
        messages: toOpenAiMessages(bundle),
        // 三部分提示词原文按字段一并转发，便于网关审计 / 日志留存
        promptBundle: bundle,
        framework,
        response_format: { type: 'json_object' },
      }),
    });
    if (!response.ok) throw new Error(`AI 端点返回 HTTP ${response.status}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error('AI 返回内容为空');
    const parsed = parseGeneratedFiles(extractJson(content));
    return { ...parsed, provider: 'ai-endpoint', bundle, framework };
  } finally {
    clearTimeout(timeout);
  }
}
