import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const LICENSE_WHITELIST = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'zlib', 'ISC'];
export const LICENSE_BLACKLIST = ['GPL-2.0', 'GPL-3.0', 'AGPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'MPL-2.0', 'SSPL-1.0'];

// Runtime libraries that may appear in exported 3D/physical or circuit bundles.
// Codegen-time and dev-only packages (algebrite, vite, esbuild-wasm, ...) are excluded.
const EXPORT_RUNTIME_ROOTS = [
  '@babylonjs/core',
  '@babylonjs/havok',
  'three',
  '@dimforge/rapier3d-compat',
  'playcanvas',
  '@spice-ts/core',
];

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

function findPackageDir(name: string, root: string): string | null {
  const candidate = join(root, 'node_modules', ...name.split('/'));
  return existsSync(join(candidate, 'package.json')) ? candidate : null;
}

function readManifest(dir: string): { name?: string; version?: string; license?: string | { type?: string }; dependencies?: Record<string, string> } | null {
  const path = join(dir, 'package.json');
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function recordViolation(dir: string, root: string, pkg: { name?: string; version?: string; license?: string | { type?: string } }, violations: LicenseViolation[]): void {
  const license = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type || 'UNKNOWN');
  if (isBlacklisted(license) || !LICENSE_WHITELIST.includes(license)) {
    violations.push({
      name: pkg.name || dir.split(/[\\/]/).pop() || 'unknown',
      version: pkg.version || 'unknown',
      license,
      path: relative(root, dir).replace(/\\/g, '/'),
    });
  }
}

function scanInjectedPackages(root: string, knownNames: Set<string>, visited: Set<string>, violations: LicenseViolation[]): void {
  const nodeModules = join(root, 'node_modules');
  if (!existsSync(nodeModules)) return;
  for (const entry of readdirSync(nodeModules)) {
    if (entry === '.bin') continue;
    const dirs = entry.startsWith('@')
      ? readdirSync(join(nodeModules, entry)).map((sub) => join(nodeModules, entry, sub))
      : [join(nodeModules, entry)];
    for (const dir of dirs) {
      if (!statSync(dir).isDirectory()) continue;
      const pkg = readManifest(dir);
      if (!pkg || !pkg.name || pkg.name.startsWith('@web3d/')) continue;
      if (visited.has(pkg.name) || knownNames.has(pkg.name)) continue;
      visited.add(pkg.name);
      recordViolation(dir, root, pkg, violations);
    }
  }
}

export function checkExportLicenses(root: string): LicenseCheckResult {
  const violations: LicenseViolation[] = [];
  const visited = new Set<string>();
  const knownNames = new Set<string>();
  const adjacency = new Map<string, string[]>();

  const lockPath = join(root, 'package-lock.json');
  if (existsSync(lockPath)) {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as {
      packages?: Record<string, { name?: string; dev?: boolean; dependencies?: Record<string, string> }>;
    };
    for (const [path, meta] of Object.entries(lock.packages || {})) {
      const name = meta.name || path.replace(/^.*node_modules\//, '');
      if (!name || name.startsWith('@web3d/')) continue;
      knownNames.add(name);
      adjacency.set(name, Object.keys(meta.dependencies || {}));
    }
  }

  // Production dependency closure of libraries that actually ship in exported code.
  const queue = [...EXPORT_RUNTIME_ROOTS];
  while (queue.length > 0) {
    const name = queue.shift()!;
    if (visited.has(name)) continue;
    visited.add(name);
    const dir = findPackageDir(name, root);
    const pkg = dir ? readManifest(dir) : null;
    if (pkg) recordViolation(dir!, root, pkg, violations);
    for (const dep of adjacency.get(name) || Object.keys(pkg?.dependencies || {})) {
      if (!visited.has(dep)) queue.push(dep);
    }
  }

  scanInjectedPackages(root, knownNames, visited, violations);
  return { ok: violations.length === 0, violations, checkedCount: visited.size };
}

export function formatLicenseViolations(result: LicenseCheckResult): string {
  return [
    'EXPORT BLOCKED: non-whitelisted license detected',
    ...result.violations.map((v) => `  ${v.name}@${v.version} (${v.license}) -> ${v.path}`),
  ].join('\n');
}
