import test from 'node:test';
import assert from 'node:assert/strict';
import { choose, pickVersion, versions } from '../src/coldstorage.js';
import { budget, fit } from '../src/machine.js';
import { safe } from '../src/ui.js';

const oid = 'a'.repeat(64), f = (path, size = 5e9) => ({ path, size, lfs: { oid } });

test('keeps runnable files and skips helper files', () => {
  const v = versions([f('M-Q4_K_M.gguf'), f('mmproj-M-F16.gguf'), f('README.md'), f('../x-Q4_0.gguf'), f('.h/y-Q4_0.gguf'), { path: 'n-Q8_0.gguf', size: 1 }]);
  assert.deepEqual(v.map(x => x.name), ['M-Q4_K_M']);
});
test('joins split files and drops incomplete sets', () => {
  const v = versions([f('q/M-Q8_0-00002-of-00002.gguf', 2), f('q/M-Q8_0-00001-of-00002.gguf', 1), f('N-Q4_0-00001-of-00003.gguf')]);
  assert.equal(v.length, 1); assert.equal(v[0].bytes, 3); assert.match(v[0].files[0].path, /00001/);
});
test('picks the common quantization, then a smaller one when memory is short', () => {
  const v = versions([f('M-Q8_0.gguf', 10e9), f('M-Q4_K_M.gguf', 6e9), f('M-Q2_K.gguf', 3e9)]);
  assert.equal(pickVersion(v, 16e9).quant, 'Q4_K_M');
  assert.equal(pickVersion(v, 6e9).quant, 'Q2_K');
  assert.equal(pickVersion(v, 16e9, 'q8_0').quant, 'Q8_0');
  assert.equal(pickVersion(v, 16e9, 'Q5_K_M'), null);
});
test('a partial name prefers a model that fits', () => {
  const list = [{ id: 'a/Big-9B', fit: 'big' }, { id: 'b/Small-9B', fit: 'good' }];
  assert.equal(choose(list, '9b').id, 'b/Small-9B');
  assert.equal(choose(list, 'A/big-9b').id, 'a/Big-9B');
  assert.equal(choose(list, 'nothing'), null);
});
test('memory fit and terminal safety', () => {
  assert.equal(fit(20e9, budget(24 * 2 ** 30)), 'big');
  assert.equal(safe('a\x1b[2Jb\nc'), 'a[2Jb\nc');
});
