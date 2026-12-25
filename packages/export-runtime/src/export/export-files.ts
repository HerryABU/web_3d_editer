import { checkExportLicenses, formatLicenseViolations } from '../checks/license-check.ts';

export interface ExportFiles {
  'main.ts': string;
  'package.json': string;
  'licenses.json': string;
}

export function assertExportAllowed(root: string): void {
  const result = checkExportLicenses(root);
  if (!result.ok) throw new Error(formatLicenseViolations(result));
}

export function createExportFiles(bundle: ExportFiles, root: string): ExportFiles {
  assertExportAllowed(root);
  return bundle;
}
