import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTheme, isThemeMode, nextTheme, normalizeTheme, persistTheme, readStoredTheme,
  THEME_STORAGE_KEY, type ThemeRootLike, type ThemeStorageLike,
} from '../src/theme/theme-mode.ts';

function memoryStorage(initial: Record<string, string> = {}): ThemeStorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = value; },
  };
}

test('theme normalization picks stored light/dark first and falls back to system preference', () => {
  assert.equal(isThemeMode('light'), true);
  assert.equal(isThemeMode('dark'), true);
  assert.equal(isThemeMode('blue'), false);
  assert.equal(normalizeTheme('light', false), 'light');
  assert.equal(normalizeTheme('dark', true), 'dark');
  assert.equal(normalizeTheme(null, true), 'light');
  assert.equal(normalizeTheme(null, false), 'dark');
  assert.equal(normalizeTheme('invalid', true), 'light');
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), 'dark');
});

test('applyTheme toggles html[data-theme] and color-scheme on the root node', () => {
  const root: ThemeRootLike = { dataset: {}, style: {} };
  applyTheme(root, 'light');
  assert.deepEqual(root, { dataset: { theme: 'light' }, style: { colorScheme: 'light' } });
  applyTheme(root, 'dark');
  assert.deepEqual(root, { dataset: { theme: 'dark' }, style: { colorScheme: 'dark' } });
});

test('theme preference persists to storage and survives unavailable or throwing storage', () => {
  const storage = memoryStorage();
  assert.equal(readStoredTheme(storage), null);
  persistTheme(storage, 'light');
  assert.equal(storage.data[THEME_STORAGE_KEY], 'light');
  assert.equal(readStoredTheme(storage), 'light');
  persistTheme(storage, 'dark');
  assert.equal(readStoredTheme(storage), 'dark');

  const broken: ThemeStorageLike = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  assert.equal(readStoredTheme(broken), null);
  assert.doesNotThrow(() => persistTheme(broken, 'light'));
  assert.equal(readStoredTheme(null), null);
  assert.doesNotThrow(() => persistTheme(undefined, 'dark'));
});
