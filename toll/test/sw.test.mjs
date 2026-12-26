import test from 'node:test'; import assert from 'node:assert/strict'; import {stamp} from '../tools/stamp.mjs'; import {read} from './load.mjs';
test('sw.js was stamped after the last change', () => { const s = stamp(); assert.equal(s.src, s.next, 'run: node toll/tools/stamp.mjs'); });
test('neither app deletes the other app\'s offline files', () => { assert.match(read('sw.js'), /startsWith\('mcat-'\)/); assert.match(read('toll/sw.js'), /startsWith\('toll-'\)/); });
