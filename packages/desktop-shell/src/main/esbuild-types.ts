/** 内嵌原生 esbuild 的最小类型契约（避免把 esbuild 完整声明打进桌面主进程）。 */
export interface EsbuildTransformOptions {
  loader: 'ts' | 'tsx' | 'js' | 'jsx';
  format: 'esm';
  target: string;
  sourcemap?: 'inline';
}

export interface EsbuildOnResolveArgs {
  kind: string;
  path: string;
  importer: string;
}

export interface EsbuildOnLoadArgs {
  path: string;
}

export interface EsbuildPlugin {
  name: string;
  setup(build: {
    onResolve: (
      options: { filter: RegExp },
      handler: (args: EsbuildOnResolveArgs) => { path?: string; namespace?: string; external?: boolean; errors?: Array<{ text: string }> },
    ) => void;
    onLoad: (
      options: { filter: RegExp; namespace: string },
      handler: (args: EsbuildOnLoadArgs) => { contents: string; loader: string } | { errors: Array<{ text: string }> },
    ) => void;
  }): void;
}

export interface EsbuildLike {
  transform(source: string, options: EsbuildTransformOptions): Promise<{ code: string }>;
  build(options: {
    entryPoints: string[];
    bundle: boolean;
    write: boolean;
    format: 'esm';
    target: string;
    logLevel: string;
    plugins: EsbuildPlugin[];
  }): Promise<{ outputFiles?: Array<{ text: string }> }>;
}
