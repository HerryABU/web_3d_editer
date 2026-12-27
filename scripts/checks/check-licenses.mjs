import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const allow = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'zlib', 'ISC'];
const deny = ['GPL-2.0', 'GPL-3.0', 'AGPL-3.0', 'LGPL-2.1', 'LGPL-3.0', 'MPL-2.0', 'SSPL-1.0'];

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function findPackageDir(name, fromDir) {
  let current = fromDir;
  while (true) {
    const candidate = join(current, 'node_modules', ...name.split('/'));
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function licenseOf(name, fromDir) {
  const dir = findPackageDir(name, fromDir);
  if (!dir) return { name, version: 'unknown', license: 'UNKNOWN', path: 'node_modules/' + name };
  const pkg = readJson(join(dir, 'package.json'));
  const raw = typeof pkg.license === 'string' ? pkg.license : (pkg.license && pkg.license.type) || 'UNKNOWN';
  return { name, version: pkg.version, license: raw, path: dir.replace(root + '/', '').replace(root + '\\', '') };
}

function collectDirectDependencies() {
  const manifests = [join(root, 'package.json')];
  const packagesDir = join(root, 'packages');
  for (const entry of readdirSync(packagesDir)) {
    const pkg = join(packagesDir, entry, 'package.json');
    if (existsSync(pkg)) manifests.push(pkg);
  }
  const deps = new Map();
  for (const manifest of manifests) {
    const json = readJson(manifest);
    for (const section of ['dependencies', 'devDependencies']) {
      for (const [name, version] of Object.entries(json[section] || {})) {
        if (name.startsWith('@web3d/')) continue;
        if (!deps.has(name)) deps.set(name, { version, from: manifest.replace(root + '/', '').replace(root + '\\', ''), fromDir: dirname(manifest) });
      }
    }
  }
  return deps;
}

const deps = collectDirectDependencies();
const entries = [...deps.entries()]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([name, meta]) => ({ ...licenseOf(name, meta.fromDir), declaredVersion: meta.version, from: meta.from }));

const blocked = entries.filter((e) => deny.some((d) => e.license.includes(d)) || !allow.includes(e.license));
const rootLicense = readJson(join(root, 'package.json')).license;
const licenseFile = join(root, 'LICENSE');
if (rootLicense !== 'AGPL-3.0' || !existsSync(licenseFile) || !readFileSync(licenseFile, 'utf8').includes('GNU AFFERO GENERAL PUBLIC LICENSE')) {
  console.error('Project license must be AGPL-3.0 with a valid LICENSE file');
  process.exit(1);
}
const document = {
  schemaVersion: 1,
  projectLicense: rootLicense,
  whitelist: allow,
  blacklist: deny,
  generatedFrom: 'package.json + packages/*/package.json',
  dependencies: entries,
};

const target = join(root, 'licenses.json');
const write = process.argv.includes('--write');

if (write) {
  writeFileSync(target, JSON.stringify(document, null, 2) + '\n', 'utf8');
  console.log(`licenses.json refreshed: ${entries.length} direct dependencies`);
} else {
  if (!existsSync(target)) {
    console.error('licenses.json missing. Run npm run licenses:refresh');
    process.exit(1);
  }
  const current = readJson(target);
  const normalize = (doc) => JSON.stringify(doc.dependencies, null, 2);
  if (current.projectLicense !== document.projectLicense || normalize(current) !== normalize(document)) {
    console.error('licenses.json does not match installed direct dependencies. Run npm run licenses:refresh');
    process.exit(1);
  }
  console.log(`licenses.json verified: project ${rootLicense}, ${entries.length} direct dependencies, all whitelisted`);
}

if (blocked.length > 0) {
  console.error('BLOCKED: non-whitelisted licenses detected:');
  for (const e of blocked) console.error(`  ${e.name}@${e.version} (${e.license}) -> ${e.path}`);
  process.exit(1);
}
