export const LICENSE_WHITELIST = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'zlib', 'ISC'];

export interface LicenseManifest {
  whitelist: string[];
  dependencies: { name: string; version: string; license: string; path: string }[];
}

export function checkBrowserExportLicenses(
  dependencies: Record<string, string>,
  manifest: LicenseManifest,
): { ok: boolean; violations: string[] } {
  const violations: string[] = [];
  for (const name of Object.keys(dependencies)) {
    const entry = manifest.dependencies.find((d) => d.name === name);
    if (!entry || !LICENSE_WHITELIST.includes(entry.license) || !manifest.whitelist.includes(entry.license)) {
      violations.push(`${name} (${entry?.license || 'UNKNOWN'}) -> ${entry?.path || 'licenses.json'}`);
    }
  }
  return { ok: violations.length === 0, violations };
}
