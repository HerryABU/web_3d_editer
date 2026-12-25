import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkExportLicenses, createExportFiles, formatLicenseViolations } from '../../src/index.ts';

test('acceptance 9: injected GPL dependency blocks export and reports its path', () => {
  const root = mkdtempSync(join(tmpdir(), 'web3d-license-'));
  try {
    const gplDir = join(root, 'node_modules', 'gpl-injected');
    mkdirSync(gplDir, { recursive: true });
    writeFileSync(join(gplDir, 'package.json'), JSON.stringify({ name: 'gpl-injected', version: '1.0.0', license: 'GPL-3.0' }));

    const result = checkExportLicenses(root);
    assert.equal(result.ok, false);
    assert.equal(result.violations[0].name, 'gpl-injected');
    assert.equal(result.violations[0].license, 'GPL-3.0');
    assert.match(result.violations[0].path, /node_modules\/gpl-injected/);
    const message = formatLicenseViolations(result);
    assert.match(message, /EXPORT BLOCKED/);
    assert.match(message, /GPL-3\.0/);

    assert.throws(
      () => createExportFiles({ 'main.ts': '', 'package.json': '', 'licenses.json': '' }, root),
      /node_modules\/gpl-injected/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('clean dependency tree passes export license check', () => {
  const root = mkdtempSync(join(tmpdir(), 'web3d-license-clean-'));
  try {
    const mitDir = join(root, 'node_modules', 'mit-lib');
    mkdirSync(mitDir, { recursive: true });
    writeFileSync(join(mitDir, 'package.json'), JSON.stringify({ name: 'mit-lib', version: '1.0.0', license: 'MIT' }));
    const result = checkExportLicenses(root);
    assert.equal(result.ok, true);
    assert.equal(result.checkedCount, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
