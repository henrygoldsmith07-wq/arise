// App-CSV import: dates are a trust boundary. An impossible date emitted here
// is rejected later at the store's date-only gate, silently losing the row.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseAppCsv, rowsToHistory } from '../src/lib/appCsvImport.js';

const byId = { squat: true, 'bench-press': true };
const csv = (date, extra = '') => `Date,Exercise,Weight,Reps${extra}\n${date},Squat,100,5\n`;
const dates = (text) => parseAppCsv(text, { byId }).rows.map((r) => r.dateISO);

describe('app CSV import — date-only trust boundary', () => {
  it('keeps a real ISO date', () => {
    assert.deepEqual(dates(csv('2026-11-16')), ['2026-11-16']);
  });

  it('refuses an impossible ISO date instead of emitting it', () => {
    const parsed = parseAppCsv(csv('2026-02-31'), { byId });
    assert.deepEqual(parsed.rows, []);
    assert.equal(parsed.skipped, 1);
  });

  it('resolves a component above 12 as the day, not the month', () => {
    assert.deepEqual(dates(csv('10/23/2026')), ['2026-10-23']);
    assert.deepEqual(dates(csv('23/10/2026')), ['2026-10-23']);
  });

  it('keeps the historical day-first reading when both components are ambiguous', () => {
    assert.deepEqual(dates(csv('10/11/2026')), ['2026-11-10']);
  });

  it('skips an impossible calendar date rather than normalising it elsewhere', () => {
    const parsed = parseAppCsv(csv('31/02/2026'), { byId });
    assert.deepEqual(parsed.rows, []);
    assert.equal(parsed.skipped, 1);
  });

  it('reports skip count when good and bad rows arrive together', () => {
    const text = 'Date,Exercise,Weight,Reps\n2026-11-16,Squat,100,5\n10/23/2026,Squat,100,5\n31/02/2026,Squat,100,5\n';
    const parsed = parseAppCsv(text, { byId });
    assert.deepEqual(parsed.rows.map((r) => r.dateISO), ['2026-11-16', '2026-10-23']);
    assert.equal(parsed.skipped, 1);
    assert.deepEqual(rowsToHistory(parsed.rows).map((h) => h.dateISO), ['2026-10-23', '2026-11-16']);
  });
});

describe('app CSV import — written dates, column units and blank cells', () => {
  it('reads a textual date as the day written, even in British Summer Time', () => {
    const prev = process.env.TZ;
    process.env.TZ = 'Europe/London';
    try {
      assert.deepEqual(dates(csv('16 Jul 2026')), ['2026-07-16']);
      assert.deepEqual(dates(csv('"Jul 16, 2026"')), ['2026-07-16']);
      assert.deepEqual(dates(csv('2026/07/16')), ['2026-07-16']);
      assert.deepEqual(dates(csv('16-Jul-2026')), ['2026-07-16']);
    } finally {
      if (prev === undefined) delete process.env.TZ;
      else process.env.TZ = prev;
    }
  });

  it('rejects an impossible textual date instead of rolling it into another day', () => {
    for (const bad of ['31 Feb 2026', '"Feb 31, 2026"', '2026/02/31', '31-Feb-2026']) {
      const parsed = parseAppCsv(csv(bad), { byId });
      assert.deepEqual(parsed.rows, [], bad);
      assert.equal(parsed.skipped, 1, bad);
    }
  });

  it('converts pounds when the weight column header declares lbs', () => {
    for (const header of ['weight_lbs', 'weight (lbs)', 'lbs', 'pounds']) {
      const text = `date,exercise,${header},reps\n2026-08-01,Bench Press,225,5`;
      const parsed = parseAppCsv(text, { byId });
      assert.equal(parsed.rows[0].sets[0].weightKg, 102.1, header);
    }
    const kg = parseAppCsv('date,exercise,weight_kg,reps\n2026-08-01,Bench Press,100,5', { byId });
    assert.equal(kg.rows[0].sets[0].weightKg, 100);
    const cell = parseAppCsv('date,exercise,weight_lbs,reps\n2026-08-01,Bench Press,100 kg,5', { byId });
    assert.equal(cell.rows[0].sets[0].weightKg, 100, 'a unit in the cell wins over the header');
  });

  it('skips a row with neither reps nor load instead of importing a 0-rep set', () => {
    const parsed = parseAppCsv('date,exercise,weight,reps\n2026-11-16,Squat,,', { byId });
    assert.deepEqual(parsed.rows, []);
    assert.equal(parsed.skipped, 1);
  });

  it('keeps blank reps and load blank instead of turning them into 0', () => {
    const parsed = parseAppCsv('date,exercise,weight,reps\n2026-11-16,Squat,100,\n2026-11-16,Bench Press,,8', { byId });
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].sets[0].reps, null);
    assert.equal(parsed.rows[0].sets[0].weightKg, 100);
    assert.equal(parsed.rows[1].sets[0].reps, 8);
    assert.equal(parsed.rows[1].sets[0].weightKg, null);
    const history = rowsToHistory(parsed.rows);
    assert.equal(history[0].blocks[0].sets[0].reps, '');
    assert.equal(history[0].blocks[1].sets[0].weightKg, 0);
  });
});
