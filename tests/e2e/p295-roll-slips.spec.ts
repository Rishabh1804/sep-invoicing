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
  await loadAppWithState(page, { ...emptyState(), clients: [{ id: 11, name: 'NOVA CLAMPS PVT. LTD.', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' },
    { id: 12, name: 'MORNING STAR FASTENERS', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' }],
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
    const said = got.issues.filter((i: any) => i[0] === 'amber' && i[1] === 'dateslip' && /is far from the day it was sent/.test(i[2]));
    expect(said.length).toBe(1);
    expect(said[0][2]).toContain(`"${M.dmy}"`);
    // The work under it goes to the day sent too.
    const work = await ev(page, `(${WORK})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '2:50 pm', roll))})`) as any;
    expect(work[0].date).toBe(D.iso);
    expect(work[0].items.map((i: any) => i[0])).toEqual([D.iso]);
    // Pasted with no WhatsApp line, there is no day sent to set it against: the date written stands.
    const bare = await ev(page, `(${PLAN})(${JSON.stringify(roll.join('\n'))})`) as any;
    expect(bare.days.map((d: any) => d.iso)).toEqual([M.iso]);
    expect(bare.issues.some((i: any) => i[1] === 'dateslip')).toBe(false);
    // A day written within the month of the day sent is read as written, as before.
    const near = await ev(page, `(${PLAN})(${JSON.stringify(wa(D.dmy.replace(/\/(\d\d)$/, '/20$1'), '2:50 pm', [`${D.dmy}/ IN TIME`].concat(roll.slice(1))))})`) as any;
    expect(near.days.map((d: any) => d.iso)).toEqual([D.iso]);
    expect(near.issues.some((i: any) => i[1] === 'dateslip')).toBe(false);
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

  // The QA chain of 4 Dec 2026 (Castor, Vulcanus): each finding's test.
  const ON = D.dmy.replace(/\/(\d\d)$/, '/20$1');
  const OPEN = `function(t) { var ing = msgIngest(relaySplit(t), 'paste'), recs = ing.added.map(function(x) { return typeof x === 'string' ? msgById(x) : x; });
    var scrim = mcOpen({ ids: recs.map(function(r) { return r.id; }) });
    return { rows: _mc.list.map(function(r) { return [r.kind, r.def, r.ambers]; }), drawn: Array.prototype.map.call(scrim.querySelectorAll('[data-mc-amber]'), function(e) { return e.textContent; }) }; }`;
  const SAVE = `function(t) { var msgs = relaySplit(t); var rv = { text: t, msgs: msgs, choices: {} }; relayApplyPlan(rv, relayPlan(rv)); }`;
  const IN6 = [`${D.dmy}/ IN TIME`, '---6:00AM---', '--VAT A 1--', '1) ALFA', '2) BRAVO', '---IN TIME 8:30 AM---', '--VAT A 2--', '01) DELTA'];
  const OUT2 = [`${D.dmy}/ OUT TIME`, '---2:00 PM---', '1) BRAVO', '---OUT TIME 5:00 PM---', '03) DELTA'];

  test('the early hand is said on the daily route: the in-time roll saved, the out-time roll pasted after it, and the other way about', async ({ page }) => {
    await load(page);
    const day = await ev(page, `formatDate(${JSON.stringify(D.iso)})`);
    const say = `Alfa Oraon came in at 6 AM on ${day} and the out-time roll does not name them: read as out at 5 PM, 11 hours. If they left with an earlier block, correct the day.`;
    await ev(page, `(${SAVE})(${JSON.stringify(wa(ON, '10:30 am', IN6))})`);
    expect(await ev(page, `S.attendance[${JSON.stringify(D.iso)}].marks[1].hours`)).toBe(11);
    const later = await ev(page, `(${OPEN})(${JSON.stringify(wa(ON, '9:30 pm', OUT2))})`) as any;
    expect(later.rows).toEqual([['out', false, [say]]]);
    expect(later.drawn).toEqual([say]);
    // The out-time roll saved first, the in-time roll after it: said on the in-time roll's row.
    await page.reload();
    await page.waitForSelector('body.inv-booted', { state: 'attached' });
    await load(page);
    await ev(page, `(${SAVE})(${JSON.stringify(wa(ON, '9:30 pm', OUT2))})`);
    const after = await ev(page, `(${OPEN})(${JSON.stringify(wa(ON, '10:30 am', IN6))})`) as any;
    expect(after.rows).toEqual([['in', false, [say]]]);
  });

  test('an in-time roll that ends with its own out-times says its early hand too', async ({ page }) => {
    await load(page);
    const lines = IN6.concat(['--OUT TIME-2:00 PM--', '01) BRAVO', '---OUT TIME 5:00 PM---', '02) DELTA']);
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa(ON, '2:50 pm', lines))})`) as any;
    expect(got.days[0].rows).toEqual([['Alfa', 'P', 360, 1020, 11], ['Bravo', 'P', 360, 840, 8], ['Delta', 'P', 510, 1020, 8]]);
    expect(got.issues.filter((i: any) => i[1] === 'earlyout').length).toBe(1);
  });

  test('a slipped date is never read onto a day not yet come; a far date with no day near is said; a second day\'s line moves with the roll; the roll waits for its tick', async ({ page }) => {
    await load(page);
    // The day after the day sent, written a month back (two, where that month lacks the day): the nearest such day is tomorrow.
    const next = new Date(sent.getFullYear(), sent.getMonth(), sent.getDate() + 1);
    let far = new Date(next.getFullYear(), next.getMonth() - 1, next.getDate());
    if (far.getDate() !== next.getDate()) far = new Date(next.getFullYear(), next.getMonth() - 2, next.getDate());
    const F = dmyOf(far);
    const ahead = await ev(page, `(${PLAN})(${JSON.stringify(wa(ON, '2:50 pm', [`${F.dmy}/ IN TIME`, '---IN TIME 8:30 AM---', '01) ALFA']))})`) as any;
    expect(ahead.days.map((d: any) => d.iso)).toEqual([F.iso]);
    const farSaid = ahead.issues.filter((i: any) => i[1] === 'dateslip');
    expect(farSaid.length).toBe(1);
    expect(farSaid[0][2]).toContain('read as written');
    // A second day's line in the slipped month goes with the roll's day.
    const prev = dmyOf(new Date(sent.getFullYear(), sent.getMonth() - 1, sent.getDate() - 1));
    const prevRead = dmyOf(new Date(sent.getFullYear(), sent.getMonth(), sent.getDate() - 1));
    const two = [`${M.dmy}/ IN TIME`, '---IN TIME 8:30 AM---', '01) ALFA', `${prev.dmy}/ Sunday`, '---IN TIME 8:30 AM---', '01) DELTA', '-----WORK-----', 'NOVA CLAMPS RING 90 NOS'];
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa(ON, '2:50 pm', two))})`) as any;
    expect(got.days.map((d: any) => d.iso)).toEqual([prevRead.iso, D.iso]);
    const work = await ev(page, `(${WORK})(${JSON.stringify(wa(ON, '2:50 pm', two))})`) as any;
    expect(work[0].items.map((i: any) => i[0])).toEqual([prevRead.iso]);
    // On Messages the slipped roll says its date on its row and is not ticked.
    const mc = await ev(page, `(${OPEN})(${JSON.stringify(wa(ON, '2:50 pm', [`${M.dmy}/ IN TIME`, '---IN TIME 8:30 AM---', '01) ALFA']))})`) as any;
    expect(mc.rows.length).toBe(1);
    expect(mc.rows[0][1]).toBe(false);
    expect(mc.rows[0][2].length).toBe(1);
    expect(mc.rows[0][2][0]).toContain('is far from the day it was sent');
  });

  test('a numbered line under WORK that opens EXTRA is no EXTRA of the hands', async ({ page }) => {
    await load(page);
    const lines = [`${D.dmy}/ OUT TIME`, '---OUT TIME 5:00 PM---', '01) ALFA', '-----WORK-----', '1) EXTRA 300 NOS'];
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa(ON, '9:35 pm', lines))})`) as any;
    expect(got.days[0].extras).toEqual([]);
  });

  test('the unit alone on the line below, a kg wrap, a clock at a line\'s end, and a work line that opens with a slot\'s word', async ({ page }) => {
    await load(page);
    const roll = (work: string[]) => wa(ON, '9:35 pm', [`${D.dmy}/ OUT TIME`, '---OUT TIME 5:00 PM---', '01) ALFA', '-----WORK----'].concat(work));
    const items = async (work: string[]) => ((await ev(page, `(${WORK})(${JSON.stringify(roll(work))})`)) as any)[0].items.map((i: any) => [i[1], i[2], i[3], i[4]]);
    // The unit alone under the last figure: its load keeps the unit, and no part named for the unit is read.
    expect(await items(['NOVA CLAMPS RING 240 NOS SLEEVE 300 ', 'NOS'])).toEqual([[11, 'RING', 240, 'NOS'], [11, 'SLEEVE', 300, 'NOS']]);
    // Weight wraps as count does.
    expect(await items(['NOVA CLAMPS BOLT 45', 'KG NOVA CLAMPS STUD 30 KG'])).toEqual([[11, 'BOLT', 45, 'KG'], [11, 'STUD', 30, 'KG']]);
    // A figure that has its unit takes none from the line below.
    expect((await items(['NOVA CLAMPS RING 240 NOS', 'KG NOVA CLAMPS STUD 30 KG']))[0]).toEqual([11, 'RING', 240, 'NOS']);
    // A line ending in a clock ends in no count: nothing is borrowed, and no load is made of the clock.
    const clock = await items(['NOVA CLAMPS BOLT 150 KG 9:30', 'PCS NOVA CLAMPS STUD 500']);
    expect(clock[0]).toEqual([11, 'BOLT', 150, 'KG']);
    expect(clock.some((r: any) => r[2] === 30)).toBe(false);
    // The unit read from the line below is said on its load.
    const said = await ev(page, `(function(t) { return parseProdPaste(t, prodCtx()).filter(function(m) { return m.kind === 'roll'; })[0].read.items.map(function(i) { return i.issues.filter(function(x) { return x.code === 'unitbelow'; }).map(function(x) { return x.text; }); }); })(${JSON.stringify(roll(['NOVA CLAMPS RING 240 NOS SLEEVE 300 ', 'NOS']))})`) as any;
    expect(said).toEqual([[], ['The unit of 300 is read from the line below it.']]);
    // A client whose name opens with a slot's word, its unit wrapped: work, not the heading of a shift.
    expect(await items(['NOVA CLAMPS RING 100 NOS', 'MORNING STAR 14 CD 310', 'NOS NOVA CLAMPS SLEEVE 250 NOS'])).toEqual([[11, 'RING', 100, 'NOS'], [12, '14 CD', 310, 'NOS'], [11, 'SLEEVE', 250, 'NOS']]);
  });

  test('Cipher\'s three: a ruled night heading under WORK heads its hands; "Out time 5 PM ALL" is everyone\'s out; the early hand is said once', async ({ page }) => {
    await load(page);
    // A heading the supervisor ruled, a figure in it and no AM or PM, after the work: a heading still, its hands on the night.
    const night = [`${D.dmy}/ OUT TIME`, '---OUT TIME 5:00 PM---', '01) ALFA', '-----WORK-----', 'NOVA CLAMPS RING 90 NOS', '---NIGHT 10 TO 6---', '01) DELTA'];
    const n = await ev(page, `(${PLAN})(${JSON.stringify(wa(ON, '9:35 pm', night))})`) as any;
    const delta = n.days[0].rows.find((r: any) => r[0] === 'Delta');
    expect(delta[2]).toBeGreaterThanOrEqual(1200);   // in from the evening, never the 8:30 shift
    const nw = await ev(page, `(${WORK})(${JSON.stringify(wa(ON, '9:35 pm', night))})`) as any;
    expect(nw[0].items.map((i: any) => [i[2], i[3]])).toEqual([['RING', 90]]);
    // The in-time roll's own out-time says ALL: nobody is asked about.
    const all = await ev(page, `(${PLAN})(${JSON.stringify(wa(ON, '2:50 pm', IN6.concat(['OUT TIME 5:00 PM ALL......'])))})`) as any;
    expect(all.issues.some((i: any) => i[1] === 'earlyout')).toBe(false);
    expect(all.days[0].rows[0]).toEqual(['Alfa', 'P', 360, 1020, 11]);
    // In-time roll saved, out-time roll saved (said there), then the evening's out-time roll: not said again.
    await ev(page, `(${SAVE})(${JSON.stringify(wa(ON, '10:30 am', IN6))})`);
    await ev(page, `(${SAVE})(${JSON.stringify(wa(ON, '5:30 pm', OUT2))})`);
    const third = await ev(page, `(${OPEN})(${JSON.stringify(wa(ON, '10:05 pm', [`${D.dmy}/ OUT TIME`, '---OUT TIME 10:00 PM---', '01) DELTA']))})`) as any;
    expect(third.rows).toEqual([['out', true, []]]);
  });
});
