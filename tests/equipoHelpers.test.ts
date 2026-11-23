import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFieldDiffs,
  parseAnyDate,
  getAgeInfo,
  getAgeString,
  calculateCustodyDuration,
  isPedroCarrasco,
  getAvatarStyles,
  getBrandThumbnail,
} from '../src/pages/equipos/equipoHelpers';

describe('Funciones de apoyo de Equipos', () => {
  test('computeFieldDiffs detecta solo los campos que cambiaron', () => {
    const diffs = computeFieldDiffs(
      { marca: 'Dell', modelo: 'Latitude', ram: '8GB' },
      { marca: 'Dell', modelo: 'Latitude 5440', ram: '' }
    );
    assert.deepEqual(diffs.map(d => d.campo), ['modelo', 'ram']);
    assert.equal(diffs[0].valorAnterior, 'Latitude');
    assert.equal(diffs[1].valorNuevo, '(Vacío)');
    assert.deepEqual(computeFieldDiffs(null, { marca: 'X' }), []);
  });

  test('parseAnyDate entiende los formatos de fecha usados en el inventario', () => {
    const dmy = parseAnyDate('15/03/2024')!;
    assert.equal(dmy.getFullYear(), 2024); assert.equal(dmy.getMonth(), 2); assert.equal(dmy.getDate(), 15);
    const ymd = parseAnyDate('2024-03-15')!;
    assert.equal(ymd.getMonth(), 2); assert.equal(ymd.getDate(), 15);
    assert.equal(parseAnyDate({ seconds: 0 }), null); // seconds = 0 se considera vacío
    assert.equal(parseAnyDate({ seconds: 86400 })!.getTime(), 86400 * 1000);
    assert.equal(parseAnyDate({ toDate: () => new Date(1000) })!.getTime(), 1000);
    assert.equal(parseAnyDate(''), null);
    assert.equal(parseAnyDate('no es fecha'), null);
    assert.equal(parseAnyDate(null), null);
  });

  test('getAgeInfo clasifica la antigüedad por color y usa la mejor fecha disponible', () => {
    const yearsAgo = (y: number) => new Date(Date.now() - y * 365.25 * 864e5).toISOString().slice(0, 10);
    assert.equal(getAgeInfo({ fechaCompra: yearsAgo(1.5) }).colorCategory, 'green');
    assert.equal(getAgeInfo({ fechaCompra: yearsAgo(3.5) }).colorCategory, 'yellow');
    assert.equal(getAgeInfo({ fechaCompra: yearsAgo(5) }).colorCategory, 'red');
    assert.equal(getAgeInfo({ fechaFactura: yearsAgo(2) }).sourceLabel, 'fecha de factura');
    assert.equal(getAgeInfo({}).text, 'Sin fecha registrada');
    assert.equal(getAgeString({}), null);
    assert.match(getAgeString({ fechaCompra: yearsAgo(2) })!, /años de antigüedad/);
  });

  test('calculateCustodyDuration describe el tiempo de resguardo', () => {
    assert.equal(calculateCustodyDuration('2023-01-10', '2024-03-10'), '1 año y 2 meses');
    assert.equal(calculateCustodyDuration('2024-01-01', '2024-01-06'), '5 días');
    assert.equal(calculateCustodyDuration(undefined), null);
    assert.equal(calculateCustodyDuration('fecha mala'), null);
  });

  test('isPedroCarrasco ignora mayúsculas y acentos', () => {
    assert.equal(isPedroCarrasco('PEDRO CARRASCO Pérez'), true);
    assert.equal(isPedroCarrasco('Pédro Carrasco'), true);
    assert.equal(isPedroCarrasco('Ana López'), false);
    assert.equal(isPedroCarrasco(null), false);
  });

  test('getAvatarStyles y getBrandThumbnail devuelven valores por defecto seguros', () => {
    assert.match(getAvatarStyles('ana'), /indigo/);
    assert.match(getAvatarStyles('1abc'), /slate/);
    assert.match(getBrandThumbnail('Lenovo ThinkPad'), /1588872657578/);
    assert.match(getBrandThumbnail(''), /1603302576837/);
  });
});
