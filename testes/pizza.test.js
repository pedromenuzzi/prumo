import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fatiaEm } from '../js/geometria.js';

const graus = g => g * Math.PI / 180;
test('pizza: o ângulo do toque leva à fatia certa, na ordem do relógio', () => {
  const partes = [50, 25, 25];
  assert.equal(fatiaEm(partes, graus(1)), 0); assert.equal(fatiaEm(partes, graus(179)), 0); assert.equal(fatiaEm(partes, graus(181)), 1);
  assert.equal(fatiaEm(partes, graus(269)), 1); assert.equal(fatiaEm(partes, graus(271)), 2); assert.equal(fatiaEm(partes, graus(359)), 2);
  assert.equal(fatiaEm([10], graus(200)), 0);
});
test('pizza: uma fatia fina pode ser acertada com o dedo, sem roubar o resto da vizinha', () => {
  const partes = [66, 33, 1], folga = graus(6); // a última ocupa os 3,6 graus finais
  assert.equal(fatiaEm(partes, graus(354.5)), 1); assert.equal(fatiaEm(partes, graus(354.5), folga), 2);
  assert.equal(fatiaEm(partes, graus(2), folga), 2); assert.equal(fatiaEm(partes, graus(12), folga), 0); assert.equal(fatiaEm(partes, graus(340), folga), 1);
});
