import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, todayIso, type SepState } from './fixtures';

// P295: four slips on the rolls of 3 and 4 Dec 2026. A roll headed with the month before the one it was sent in read onto
// that month's day, a day already paid, with nothing said; an EXTRA numbered like a hand ("07) EXTRA 4 HOURS") read as a name
// not on the roster and left out; an early hand the out-time roll does not name read out at 5 PM with nothing said; a roll's
// work wrapped by the phone ("…=260 / NOS 44×61…", "150 NOS36×50…") read three loads as parts named "NOS …" and lost a load.
// Every name, clock and line here is made up: the repository is public.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);

function dmyOf(d: Date): { dmy: string; iso: string } {
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0'), yy = String(d.getFullYear()).slice(2);
  return { dmy: `${dd}/${mm}/${yy}`, iso: `${d.getFullYear()}-${mm}-${dd}` };
}
// The day sent: two days back, moved earlier to a day of the month every month has, so the month before holds it too.
const sent = (() => { const d = new Date(todayIso() + 'T00:00:00'); d.setDate(d.getDate() - 2); while (d.getDate() > 28) d.setDate(d.getDate() - 1); return d; })();
const D = dmyOf(sent);
const M = dmyOf(new Date(sent.getFullYear(), sent.getMonth() - 1, sent.getDate()));   // the same day a month back

const STAFF = [
  { id: 1, name: 'Alfa Oraon', comp: 'monthly', dayRate: 520, area: 'vat-a1', onFloor: true, active: true },
  { id: 2, name: 'Bravo Munda', comp: 'hourly', hourRate: 50, area: 'vat-a2', onFloor: true, active: true },
  { id: 3, name: 'Charlie Soren', comp: 'hourly', hourRate: 50, area: 'pickling-vat', onFloor: true, active: true },
  { id: 4, name: 'Delta Hembrom', comp: 'monthly', dayRate: 520, area: 'vat-a2', onFloor: true, active: true },
];

async function load(page: Page) {
  await loadAppWithState(page, { ...emptyState(), clients: [{ id: 11, name: 'NOVA CLAMPS PVT. LTD.', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' }],
    staff: STAFF, attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
}

const wa = (on: string, at: string, lines: string[]) => `${on}, ${at} - Supervisor: ${lines.join('\n')}`;
const PLAN = `function(t) { var msgs = relaySplit(t).filter(function(m) { var k = relayKind(m.text); return k === 'in' || k === 'out'; });
  var plan = relayPlan({ text: t, msgs: msgs, choices: {} });
  return { days: plan.days.map(function(d) { return { iso: d.iso, rows: d.rows.map(function(r) { return [r.w.name.split(' ')[0], r.next.st, r.next.inMin, r.next.outMin, r.next.hours]; }).sort(),
      extras: d.extras.map(function(x) { return [x.row.kind, x.row.hours]; }) }; }),
    issues: plan.issues.map(function(i) { return [i.tone, i.code || null, i.text]; }) }; }`;
const WORK = `function(t) { return parseProdPaste(t, prodCtx()).filter(function(m) { return m.kind === 'roll'; }).map(function(m) {
  return { date: m.read.date, items: m.read.items.map(function(i) { return [i.date, i.clientId == null ? null : i.clientId, i.part, i.qty, i.unit,
    i.issues.some(function(x) { return /No unit written/.test(x.text); })]; }) }; }); }`;

test.describe('P295: four slips on the rolls', () => {
  test('a roll dated a month from the day it was sent is read on the day sent, and said; pasted bare it keeps its date', async ({ page }) => {
    await load(page);
    const roll = [`${M.dmy}/ IN TIME`, '---IN TIME 8:30 AM---', '--VAT A 1--', '01) ALFA', '-----WORK-----', 'NOVA CLAMPS RING 180 NOS'];
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '2:50 pm', roll))})`) as any;
    expect(got.days.map((d: any) => d.iso)).toEqual([D.iso]);
    const said = got.issues.filter((i: any) => i[0] === 'amber' && /a month from the day it was sent/.test(i[2]));
    expect(said.length).toBe(1);
    expect(said[0][2]).toContain(`"${M.dmy}"`);
    // The work under it goes to the day sent too.
    const work = await ev(page, `(${WORK})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '2:50 pm', roll))})`) as any;
    expect(work[0].date).toBe(D.iso);
    expect(work[0].items.map((i: any) => i[0])).toEqual([D.iso]);
    // Pasted with no WhatsApp line, there is no day sent to set it against: the date written stands.
    const bare = await ev(page, `(${PLAN})(${JSON.stringify(roll.join('\n'))})`) as any;
    expect(bare.days.map((d: any) => d.iso)).toEqual([M.iso]);
    expect(bare.issues.some((i: any) => /a month from the day it was sent/.test(i[2]))).toBe(false);
    // A day written within the month of the day sent is read as written, as before.
    const near = await ev(page, `(${PLAN})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '2:50 pm', [`${D.dmy}/ IN TIME`].concat(roll.slice(1))))})`) as any;
    expect(near.days.map((d: any) => d.iso)).toEqual([D.iso]);
    expect(near.issues.some((i: any) => /a month from/.test(i[2]))).toBe(false);
  });

  test('an EXTRA numbered like a hand is the EXTRA of its block, and said', async ({ page }) => {
    await load(page);
    const lines = [`${D.dmy}/ OUT TIME`, '---OUT TIME 10:00 PM---', '--VAT A 1--', '01) ALFA', '02) DELTA', '03) EXTRA 4 HOURS'];
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '9:35 pm', lines))})`) as any;
    expect(got.issues.filter((i: any) => i[0] === 'red')).toEqual([]);
    expect(got.issues.some((i: any) => i[0] === 'info' && i[2] === '"03) EXTRA 4 HOURS" is numbered like a hand: read as the EXTRA of the block it sits in.')).toBe(true);
    expect(got.days[0].extras.map((x: any) => x[1])).toEqual([4]);
    // Written unnumbered, the same EXTRA, and nothing said of a number.
    const plain = await ev(page, `(${PLAN})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '9:35 pm', lines.slice(0, 5).concat('EXTRA 4 HOURS')))})`) as any;
    expect(plain.days[0].extras).toEqual(got.days[0].extras);
    expect(plain.days[0].rows).toEqual(got.days[0].rows);
    expect(plain.issues.some((i: any) => /numbered like a hand/.test(i[2]))).toBe(false);
  });

  test('an early hand the out-time roll does not name is read out at 5 PM, as before, and said', async ({ page }) => {
    await load(page);
    const on = D.dmy.replace(/\/(\d\d)$/, '/20$1');
    const IN = [`${D.dmy}/ IN TIME`, '---6:00AM---', '--VAT A 1--', '1) ALFA', '2) BRAVO', '---IN TIME 8:30 AM---', '--VAT A 2--', '01) DELTA'];
    const OUT = (alfa: boolean) => [`${D.dmy}/ OUT TIME`, '---2:00 PM---', '1) BRAVO'].concat(alfa ? ['2) ALFA'] : [], ['---OUT TIME 5:00 PM---', '03) DELTA']);
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa(on, '10:30 am', IN) + '\n' + wa(on, '9:30 pm', OUT(false)))})`) as any;
    expect(got.days[0].rows).toEqual([['Alfa', 'P', 360, 1020, 11], ['Bravo', 'P', 360, 840, 8], ['Delta', 'P', 510, 1020, 8]]);
    const early = got.issues.filter((i: any) => i[1] === 'earlyout');
    expect(early.map((i: any) => i[2])).toEqual([`Alfa Oraon came in at 6 AM on ${await ev(page, `formatDate(${JSON.stringify(D.iso)})`)} and the out-time roll does not name them: read as out at 5 PM, 11 hours. If they left with an earlier block, correct the day.`]);
    // Named on the out-time roll, nothing is said; with no out-time roll at all, the in-time roll alone says nothing either.
    const named = await ev(page, `(${PLAN})(${JSON.stringify(wa(on, '10:30 am', IN) + '\n' + wa(on, '9:30 pm', OUT(true)))})`) as any;
    expect(named.days[0].rows[0]).toEqual(['Alfa', 'P', 360, 840, 8]);
    expect(named.issues.some((i: any) => i[1] === 'earlyout')).toBe(false);
    const alone = await ev(page, `(${PLAN})(${JSON.stringify(wa(on, '10:30 am', IN))})`) as any;
    expect(alone.issues.some((i: any) => i[1] === 'earlyout')).toBe(false);
  });

  test('a roll\'s work wrapped by the phone reads each load once, with its unit', async ({ page }) => {
    await load(page);
    const lines = [`${D.dmy}/ OUT TIME`, '---OUT TIME 5:00 PM---', '01) ALFA', '-----WORK----', 'NOVA CLAMPS RING',
      '52×64(20×5)=140 NOS 48×57(20×5)=260', 'NOS 44×61( 20×5)=380 NOS 40×55(20×5)=150 NOS36×50(20×5)=410 NOS 30×45(20×5)=170 NOS'];
    const got = await ev(page, `(${WORK})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '9:35 pm', lines))})`) as any;
    expect(got[0].items.map((i: any) => [i[2], i[3], i[4], i[5]])).toEqual([
      ['RING 52X64(20X5)', 140, 'NOS', false],
      ['RING 48X57(20X5)', 260, 'NOS', false],
      ['RING 44X61( 20X5)', 380, 'NOS', false],
      ['RING 40X55(20X5)', 150, 'NOS', false],
      ['RING 36X50(20X5)', 410, 'NOS', false],
      ['RING 30X45(20X5)', 170, 'NOS', false],
    ]);
    expect(got[0].items.every((i: any) => i[1] === 11)).toBe(true);
  });
});
