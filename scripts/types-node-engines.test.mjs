// @types/node must describe the Node.js line we support (package.json engines.node),
// otherwise type-checking runs against an older runtime's API surface.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));

const engineMajor = Number(pkg.engines.node.match(/>=\s*(\d+)/)[1]);
const majorOf = (range) => Number(String(range).match(/(\d+)/)[1]);

test('@types/node range in package.json matches the engines.node minimum major', () => {
  assert.equal(majorOf(pkg.devDependencies['@types/node']), engineMajor);
});

test('@types/node resolved in package-lock.json matches the engines.node minimum major', () => {
  assert.equal(majorOf(lock.packages['node_modules/@types/node'].version), engineMajor);
});
