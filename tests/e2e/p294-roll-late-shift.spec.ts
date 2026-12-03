import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, todayIso, type SepState } from './fixtures';

// P294: the staggered shifts on a roll (2 Dec 2026). The out-time roll writes "IN TIME- 2:00 PM" over the late shift's hands, and
// "NAME--ABSENT" for a hand the morning's roll had named. The in-time was read as one more out-time (13 hours for 8), and
// pasted with the morning's roll the absent hand stayed present. Made-up names: the repo is public.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);

function when(offset: number): { dmy: string; iso: string } {
  const d = new Date(todayIso() + 'T00:00:00');
  d.setDate(d.getDate() + offset);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0'), yy = String(d.getFullYear()).slice(2);
  return { dmy: `${dd}/${mm}/${yy}`, iso: `${d.getFullYear()}-${mm}-${dd}` };
}
const D = when(-2);

const STAFF = [
  { id: 1, name: 'Alfa Oraon', comp: 'monthly', dayRate: 520, area: 'vat-a1', onFloor: true, active: true },
  { id: 2, name: 'Bravo Munda', comp: 'hourly', hourRate: 50, area: 'vat-a2', onFloor: true, active: true },
  { id: 3, name: 'Charlie Soren', comp: 'hourly', hourRate: 50, area: 'pickling-vat', onFloor: true, active: true },
  { id: 4, name: 'Delta Hembrom', comp: 'monthly', dayRate: 520, area: 'vat-a2', onFloor: true, active: true },
  { id: 5, name: 'Echo Tudu', comp: 'hourly', hourRate: 50, area: 'pickling-vat', onFloor: true, active: true },
  { id: 6, name: 'Ravi Test', comp: 'hourly', hourRate: 50, area: 'vat-a1', onFloor: true, active: true },
];

async function load(page: Page) {
  await loadAppWithState(page, { ...emptyState(), clients: [{ id: 11, name: 'NOVA CLAMPS PVT. LTD.', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' }], staff: STAFF, attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
}

const IN = [`${D.dmy}/ IN TIME`, '-----6:00AM-----', '----VAT A 2----', '1) BRAVO', '--IN TIME 8:30 AM---', '-----VAT A 1-----', '01) ALFA', '02) RAVI 2:00 PM', '----VAT A 2------', '03) DELTA'];
const OUT = [`${D.dmy}/ OUT TIME`, '-----2:00 PM------', '1) BRAVO', '----IN TIME- 2:00 PM----', 'CHARLIE', 'ECHO', '----OUT TIME 5:00 PM--', '2) ALFA', '3) RAVI--ABSENT',
  '--OUT TIME 10:00 PM--', '-----VAT A 2-----', '4) DELTA', 'EXTRA 5 HOURS', '----PICKLING 1&2------', '5) CHARLIE', '6) ECHO'];
const wa = (at: string, lines: string[]) => `${D.dmy}, ${at} - Supervisor: ${lines.join('\n')}`;

// The plan the rolls would write for the day, nothing applied: [name, mark, in, out, hours, overtime], and what it says amber.
const PLAN = `function(t) { var msgs = relaySplit(t).filter(function(m) { var k = relayKind(m.text); return k === 'in' || k === 'out'; });
  var plan = relayPlan({ text: t, msgs: msgs, choices: {} }), day = plan.days.filter(function(d) { return d.iso === ${JSON.stringify(D.iso)}; })[0];
  return { rows: day.rows.map(function(r) { return [r.w.name.split(' ')[0], r.next.st, r.next.inMin, r.next.outMin, r.next.hours, r.next.ot]; }).sort(),
    amber: plan.issues.filter(function(i) { return i.tone === 'amber'; }).map(function(i) { return i.text; }),
    info: plan.issues.filter(function(i) { return i.tone === 'info'; }).map(function(i) { return i.text; }) }; }`;

test.describe('P294: the staggered shifts on a roll', () => {
  test('an in-time written inside an out-time roll is the in-time of the hands under it, until the next out-time heading', async ({ page }) => {
    await load(page);
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa('9:35 pm', OUT))})`) as any;
    expect(got.rows).toEqual([
      ['Alfa', 'P', 510, 1020, 8, 0],
      // The early shift, out at 2 PM. With no in-time roll in this paste its in is the general shift's.
      ['Bravo', 'P', 510, 840, 5, 0],
      // The late shift: in at 2 PM, out at 10 PM, eight hours. It had read 8:30 AM to 10 PM, thirteen.
      ['Charlie', 'P', 840, 1320, 8, 0],
      ['Delta', 'P', 510, 1320, 13, 5],
      ['Echo', 'P', 840, 1320, 8, 0],
      ['Ravi', 'A', null, null, 0, 0],
    ]);
    expect(got.info).toContain('"IN TIME- 2:00 PM" on an out-time roll: the hands under it came in at 2 PM.');
    expect(got.amber).toEqual([]);
    // The work written under the roll is read as it was: the in-time heading is the hands', never the time of the work.
    const WORK = ['-----WORK----', '---VAT A1---', 'NOVA CLAMPS RING 180 NOS'];
    const work = `function(t) { return parseProdPaste(t, prodCtx())[0].read.items.map(function(i) { return [i.kind, i.time || null, i.to || null, i.line || null, i.part, i.qty]; }); }`;
    const withIn = await ev(page, `(${work})(${JSON.stringify(wa('9:35 pm', OUT.concat(WORK)))})`) as any[];
    const without = await ev(page, `(${work})(${JSON.stringify(wa('9:35 pm', OUT.filter(l => !/IN TIME|^CHARLIE$|^ECHO$/.test(l)).concat(WORK)))})`) as any[];
    expect(withIn.length).toBe(1);
    expect(withIn).toEqual(without);
    // A heading that writes both ends is a night's block with its own out, not an in-time alone: its hands and its work read as before.
    const night = wa('7:10 am', [`${D.dmy}/ OUT TIME 5 :00 PM ALL`, '-----------', `${D.dmy}/ NIGHT`, 'IN TIME 6:00 PM OUT TIME 6:00 AM', '1) BRAVO', '-------WORK----------', 'NOVA CLAMPS RING 180 NOS']);
    expect(await ev(page, `(${work})(${JSON.stringify(night)})`)).toEqual([['plated', '18:00', '06:00', null, 'RING', 180]]);
    const nightPlan = await ev(page, `(${PLAN})(${JSON.stringify(night)})`) as any;
    expect(nightPlan.rows).toEqual([['Bravo', 'P', 1080, 1800, 12, 0]]);
    expect(nightPlan.info).toEqual([]);
  });

  test('an absent on the out-time roll undoes a present on the in-time roll of the same paste, whichever is read first, and says so', async ({ page }) => {
    await load(page);
    const say = 'Ravi Test is present on the in-time roll and absent on the out-time roll: read as absent. If that is wrong, mark the day by hand.';
    for (const paste of [wa('8:40 am', IN) + '\n' + wa('9:35 pm', OUT), wa('9:35 pm', OUT) + '\n' + wa('8:40 am', IN)]) {
      const got = await ev(page, `(${PLAN})(${JSON.stringify(paste)})`) as any;
      expect(got.rows).toEqual([
        ['Alfa', 'P', 510, 1020, 8, 0],
        ['Bravo', 'P', 360, 840, 8, 0],
        ['Charlie', 'P', 840, 1320, 8, 0],
        ['Delta', 'P', 510, 1320, 13, 5],
        ['Echo', 'P', 840, 1320, 8, 0],
        ['Ravi', 'A', null, null, 0, 0],
      ]);
      expect(got.amber).toEqual([say]);
    }
    // The in-time roll alone is as it was: its own "IN TIME 8:30 AM" heading is the 8:30 shift, and the line with a time is kept.
    const alone = await ev(page, `(${PLAN})(${JSON.stringify(wa('8:40 am', IN))})`) as any;
    expect(alone.rows).toEqual([['Alfa', 'P', 510, 1020, 8, 0], ['Bravo', 'P', 360, 1020, 11, 0], ['Delta', 'P', 510, 1020, 8, 0], ['Ravi', 'P', 510, 840, 5, 0]]);
    expect(alone.amber).toEqual([]);
  });
});
