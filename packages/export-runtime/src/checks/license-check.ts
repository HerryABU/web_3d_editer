import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const LICENSE_WHITELIST = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'zlib', 'ISC'];
export const LICENSE_BLACKLIST = ['GPL-2.0', 'GPL-3.0', 'AGPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'MPL-2.0', 'SSPL-1.0'];

export interface LicenseViolation {
  name: string;
  version: string;
  license: string;
  path: string;
}

export interface LicenseCheckResult {
  ok: boolean;
  violations: LicenseViolation[];
  checkedCount: number;
}

function isBlacklisted(license: string): boolean {
  return LICENSE_BLACKLIST.some((bad) => license.includes(bad));
}

function scanNodeModules(root: string, base: string, violations: LicenseViolation[], checked: Set<string>): void {
  const nodeModules = join(root, 'node_modules');
  if (!existsSync(nodeModules)) return;
  for (const scope of readdirSync(nodeModules)) {
    const scopePath = join(nodeModules, scope);
    if (scope.startsWith('@')) {
      if (!statSync(scopePath).isDirectory()) continue;
      for (const pkg of readdirSync(scopePath)) {
        inspectPackage(join(scopePath, pkg), base, violations, checked);
      }
    } else if (scope !== '.bin') {
      inspectPackage(scopePath, base, violations, checked);
    }
  }
}

function inspectPackage(dir: string, base: string, violations: LicenseViolation[], checked: Set<string>): void {
  const manifest = join(dir, 'package.json');
  if (!existsSync(manifest)) return;
  try {
    const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string; version?: string; license?: string | { type?: string } };
    const name = pkg.name || basenameOf(dir);
    if (checked.has(name)) return;
    checked.add(name);
    const license = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type || 'UNKNOWN');
    if (isBlacklisted(license) || !LICENSE_WHITELIST.includes(license)) {
      violations.push({
        name,
        version: pkg.version || 'unknown',
        license,
        path: relative(base, dir).replace(/\\/g, '/'),
      });
    }
  } catch {
    // ignore malformed manifests
  }
}

function basenameOf(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1];
}

export function checkExportLicenses(root: string): LicenseCheckResult {
  const violations: LicenseViolation[] = [];
  const checked = new Set<string>();
  for (const entry of readdirSync(root)) {
    const path = join(root, entry);
    if (!statSync(path).isDirectory()) continue;
    if (entry === 'node_modules') scanNodeModules(root, root, violations, checked);
    else if (entry === 'packages') {
      for (const pkg of readdirSync(path)) {
        const nested = join(path, pkg);
        if (statSync(nested).isDirectory()) scanNodeModules(nested, root, violations, checked);
      }
    }
  }
  return { ok: violations.length === 0, violations, checkedCount: checked.size };
}

export function formatLicenseViolations(result: LicenseCheckResult): string {
  return [
    'EXPORT BLOCKED: non-whitelisted license detected',
    ...result.violations.map((v) => `  ${v.name}@${v.version} (${v.license}) -> ${v.path}`),
  ].join('\n');
}
