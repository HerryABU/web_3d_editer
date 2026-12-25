import { useEffect, useState } from 'react';
import {
  ProjectExportBlockedError, compileProject,
  type GeneratedProject, type LicenseTable,
} from '@web3d/project-codegen';
import type { ProjectDocument } from '@web3d/project-model';
import licenseData from '../../../../licenses.json';

const licenseTable = licenseData as unknown as LicenseTable;

export interface ProjectCodegenState {
  result: GeneratedProject | null;
  error: string | null;
  blocked: boolean;
  compiling: boolean;
}

/**
 * 将项目文档编译为可独立运行的 Vite 项目（React / Vue）。
 * 输入变化后做短暂防抖，避免每次按键都重新编译场景；许可证违规时保留 blocked 标记。
 */
export function useProjectCodegen(project: ProjectDocument, delay = 180): ProjectCodegenState {
  const [state, setState] = useState<ProjectCodegenState>({
    result: null, error: null, blocked: false, compiling: true,
  });

  useEffect(() => {
    let active = true;
    setState((prev) => ({ ...prev, compiling: true }));
    const timer = setTimeout(() => {
      compileProject(project, licenseTable)
        .then((result) => {
          if (active) setState({ result, error: null, blocked: false, compiling: false });
        })
        .catch((error: unknown) => {
          if (!active) return;
          setState({
            result: null,
            error: error instanceof Error ? error.message : String(error),
            blocked: error instanceof ProjectExportBlockedError,
            compiling: false,
          });
        });
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [project, delay]);

  return state;
}
