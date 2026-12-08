import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Reticulyne stands alone: no other project's name appears in its code,
// tests, docs, samples or scripts, and the project it was forked from is
// named only to credit it. CHANGELOG.md is history and is not
// checked. The names are written split so this file does not match itself.
// Accurona may be named: Reticulyne reads Signal K data from its simulator.

const root = join(__dirname, '../..');
const DIRS = ['src', 'docs', 'e2e', 'scripts', 'schema', 'samples'];
const FILES = [
  'README.md',
  'package.json',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'eslint.config.js',
  'jest.config.js'
];
const NAMES = new RegExp(['axono' + 'metra', 'iso' + 'pack'].join('|'), 'i');
// The project Reticulyne was forked from is named only to credit it.
const UPSTREAM = new RegExp('iso' + 'flow', 'i');
const CREDITS = ['README.md', 'SECURITY.md'];
const SKIP = new Set(['node_modules', 'vendor']);

const walk = (dir: string): string[] => {
  return readdirSync(dir).flatMap((entry) => {
    if (SKIP.has(entry)) return [];
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
};

const files = [
  ...DIRS.flatMap((dir) => {
    return walk(join(root, dir));
  }),
  ...FILES.map((file) => {
    return join(root, file);
  })
].map((path) => {
  return relative(root, path);
});

test('no other project is named', () => {
  const offending = files.flatMap((file) => {
    return readFileSync(join(root, file), 'utf8')
      .split('\n')
      .flatMap((line, i) => {
        return NAMES.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [];
      });
  });
  expect(offending).toEqual([]);
});

test('the upstream project is named only in the credits', () => {
  const offending = files
    .filter((file) => {
      return !CREDITS.includes(file);
    })
    .flatMap((file) => {
      return readFileSync(join(root, file), 'utf8')
        .split('\n')
        .flatMap((line, i) => {
          return UPSTREAM.test(line)
            ? [`${file}:${i + 1}: ${line.trim()}`]
            : [];
        });
    });
  expect(offending).toEqual([]);
});

test('the check sees the files it is meant to', () => {
  expect(files).toContain('docs/scene-format.md');
  expect(files).toContain('src/core/keymap.ts');
  expect(files).toContain('e2e/fixtures/export-icons-scene.json');
});
