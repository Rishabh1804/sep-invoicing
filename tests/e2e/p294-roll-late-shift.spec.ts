import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, todayIso, type SepState } from './fixtures';

// P294: a late shift on a roll (3 Dec 2026). The out-time roll writes an in-time alone ("IN TIME- 3:00 PM") over the late shift's
// hands, and "NAME--ABSENT" for a hand the morning's roll had named. The in-time was read as one more out-time (fourteen hours
// for eight), and pasted with the morning's roll the absent hand stayed present. Every name, clock and line here is made up:
// the repository is public.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);

function when(offset: number): { dmy: string; iso: string } {
  const d = new Date(todayIso() + 'T00:00:00');
  d.setDate(d.getDate() + offset);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0'), yy = String(d.getFullYear()).slice(2);
  return { dmy: `${dd}/${mm}/${yy}`, iso: `${d.getFullYear()}-${mm}-${dd}` };
}
const D = when(-2), N = when(-1);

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

const IN = [`${D.dmy}/ IN TIME`, '---6:00AM---', '--VAT A 2--', '1) BRAVO', '---IN TIME 8:30 AM---', '--VAT A 1--', '01) ALFA', '02) RAVI 3:00 PM', '--VAT A 2--', '03) DELTA'];
const OUT = [`${D.dmy}/ OUT TIME`, '---3:00 PM---', '1) BRAVO', '---IN TIME- 3:00 PM---', 'CHARLIE', 'ECHO', '---OUT TIME 5:00 PM---', '2) ALFA', '3) RAVI--ABSENT',
  '---OUT TIME 11:00 PM---', '--VAT A 2--', '4) DELTA', 'EXTRA 4 HOURS', '---PICKLING 1&2---', '5) CHARLIE', '6) ECHO'];
const wa = (at: string, lines: string[]) => `${D.dmy}, ${at} - Supervisor: ${lines.join('\n')}`;

// The plan the rolls would write for the day, nothing applied: [name, mark, in, out, hours, overtime], and what it says.
const planOn = (iso: string) => `function(t) { var msgs = relaySplit(t).filter(function(m) { var k = relayKind(m.text); return k === 'in' || k === 'out'; });
  var plan = relayPlan({ text: t, msgs: msgs, choices: {} }), day = plan.days.filter(function(d) { return d.iso === ${JSON.stringify(iso)}; })[0];
  return { rows: day.rows.map(function(r) { return [r.w.name.split(' ')[0], r.next.st, r.next.inMin, r.next.outMin, r.next.hours, r.next.ot]; }).sort(),
    amber: plan.issues.filter(function(i) { return i.tone === 'amber'; }).map(function(i) { return i.text; }),
    info: plan.issues.filter(function(i) { return i.tone === 'info'; }).map(function(i) { return i.text; }) }; }`;
const PLAN = planOn(D.iso);
// The work written under a roll: [time, to, client, part, count].
const WORK = `function(t) { return parseProdPaste(t, prodCtx())[0].read.items.map(function(i) { return [i.time || null, i.to || null, i.clientId == null ? null : i.clientId, i.part, i.qty]; }); }`;
const W = ['-----WORK----', 'NOVA CLAMPS RING 180 NOS'];
const roll = (lines: string[]) => wa('9:35 pm', [`${D.dmy}/ OUT TIME`].concat(lines));

test.describe('P294: a late shift on a roll', () => {
  test('an in-time alone among an out-time roll\'s headings is the in-time of the hands under it, until the next heading', async ({ page }) => {
    await load(page);
    const got = await ev(page, `(${PLAN})(${JSON.stringify(wa('9:35 pm', OUT))})`) as any;
    expect(got.rows).toEqual([
      ['Alfa', 'P', 510, 1020, 8, 0],
      // The early shift, out at 3 PM. With no in-time roll in this paste its in is the general shift's.
      ['Bravo', 'P', 510, 900, 6, 0],
      // The late shift: in at 3 PM, out at 11 PM, eight hours. It had read 8:30 AM to 11 PM, fourteen.
      ['Charlie', 'P', 900, 1380, 8, 0],
      ['Delta', 'P', 510, 1380, 14, 6],
      ['Echo', 'P', 900, 1380, 8, 0],
      ['Ravi', 'A', null, null, 0, 0],
    ]);
    expect(got.info).toContain('"IN TIME- 3:00 PM" among the out-times: the hands under it came in at 3 PM.');
    expect(got.amber).toEqual([]);
    // The work written under the roll reads as it did before the hands' rule (the heading's clock its end): the rule is the
    // hands', and moves no time of the work.
    expect(await ev(page, `(${WORK})(${JSON.stringify(wa('9:35 pm', OUT.concat(W)))})`)).toEqual([[null, '15:00', 11, 'RING', 180]]);
    // A heading that writes both ends is a night's block with its own out, not an in-time alone: its hands and its work read as before.
    const night = wa('7:10 am', [`${D.dmy}/ OUT TIME 5:30 PM ALL`, '-----------', `${D.dmy}/ NIGHT`, 'IN TIME 7:00 PM OUT TIME 5:00 AM', '1) BRAVO'].concat(W));
    expect(await ev(page, `(${WORK})(${JSON.stringify(night)})`)).toEqual([['19:00', '05:00', 11, 'RING', 180]]);
    const nightPlan = await ev(page, `(${PLAN})(${JSON.stringify(night)})`) as any;
    expect(nightPlan.rows).toEqual([['Bravo', 'P', 1140, 1740, 10, 0]]);
    expect(nightPlan.info).toEqual([]);
  });

  test('an absent on the out-time roll undoes a present on the in-time roll, whichever is read first, and says so; a night\'s presence is not undone', async ({ page }) => {
    await load(page);
    const say = `Ravi Test is present on the in-time roll and absent on the out-time roll of ${await ev(page, `formatDate(${JSON.stringify(D.iso)})`)}: read as absent. If that is wrong, mark the day by hand.`;
    for (const paste of [wa('8:40 am', IN) + '\n' + wa('9:35 pm', OUT), wa('9:35 pm', OUT) + '\n' + wa('8:40 am', IN)]) {
      const got = await ev(page, `(${PLAN})(${JSON.stringify(paste)})`) as any;
      expect(got.rows).toEqual([
        ['Alfa', 'P', 510, 1020, 8, 0],
        ['Bravo', 'P', 360, 900, 9, 0],
        ['Charlie', 'P', 900, 1380, 8, 0],
        ['Delta', 'P', 510, 1380, 14, 6],
        ['Echo', 'P', 900, 1380, 8, 0],
        ['Ravi', 'A', null, null, 0, 0],
      ]);
      expect(got.amber).toEqual([say]);
    }
    // The in-time roll alone is as it was: its own "IN TIME 8:30 AM" heading is the 8:30 shift, and the line with a time is kept.
    const alone = await ev(page, `(${PLAN})(${JSON.stringify(wa('8:40 am', IN))})`) as any;
    expect(alone.rows).toEqual([['Alfa', 'P', 510, 1020, 8, 0], ['Bravo', 'P', 360, 1020, 11, 0], ['Delta', 'P', 510, 1020, 8, 0], ['Ravi', 'P', 510, 900, 6, 0]]);
    expect(alone.amber).toEqual([]);
    // Within the out-time roll the last line on a hand decides: absent, then named under a later out-time, he is present.
    const morning = wa('8:40 am', [`${D.dmy}/ IN TIME 8:30 AM`, '1) ALFA', '2) RAVI']);
    const back = await ev(page, `(${PLAN})(${JSON.stringify(morning + '\n' + roll(['---OUT TIME 5:00 PM---', '1) ALFA', '2) RAVI--ABSENT', '---OUT TIME 11:00 PM---', '3) RAVI']))})`) as any;
    expect(back.rows).toEqual([['Alfa', 'P', 510, 1020, 8, 0], ['Ravi', 'P', 510, 1380, 14, 0]]);
    expect(back.amber).toEqual([]);
    // A night's roll of its own names the hand, and the day's out-time roll writes him absent: the absent is of the day shift.
    // He keeps his night, as he did, and nothing is said.
    const nightRoll = wa('7:10 am', [`${D.dmy}/ NIGHT`, 'IN TIME 7:00 PM OUT TIME 5:00 AM', '1) RAVI']), dayOut = roll(['---OUT TIME 5:00 PM---', '1) ALFA', '2) RAVI--ABSENT']);
    for (const paste of [nightRoll + '\n' + dayOut, dayOut + '\n' + nightRoll]) {
      const got = await ev(page, `(${PLAN})(${JSON.stringify(paste)})`) as any;
      expect(got.rows).toEqual([['Alfa', 'P', 510, 1020, 8, 0], ['Ravi', 'P', 1140, 1740, 10, 0]]);
      expect(got.amber).toEqual([]);
    }
  });

  test('the in-times end at the next heading, a clock alone among them; only a heading of hands, read as a time, is one; the work reads each as it did', async ({ page }) => {
    await load(page);
    const work = (lines: string[]) => ev(page, `(${WORK})(${JSON.stringify(roll(lines))})`);
    const plan = async (lines: string[]) => await ev(page, `(${PLAN})(${JSON.stringify(roll(lines))})`) as any;
    // A clock alone after the in-time is an out, as every heading of an out-time roll is: the hand under it had read in at 11 PM
    // with no out, and the late hand out at that heading's start.
    const T1 = ['---5:15 PM---', '2) ALFA', '---IN TIME- 3:00 PM---', 'CHARLIE', '---11:00 PM---', '4) DELTA', '5) CHARLIE'];
    expect((await plan(T1)).rows).toEqual([['Alfa', 'P', 510, 1035, 8, 0], ['Charlie', 'P', 900, 1380, 8, 0], ['Delta', 'P', 510, 1380, 14, 6]]);
    expect(await work(T1.concat(W))).toEqual([[null, '23:00', 11, 'RING', 180]]);
    // The work takes the in-time heading as it did: its clock the end, whatever heading stands above it.
    expect(await work(['---5:15 PM---', '2) ALFA', '---IN TIME- 3:00 PM---', 'CHARLIE', 'ECHO'].concat(W))).toEqual([[null, '15:00', 11, 'RING', 180]]);
    // A second in-time alone is the hands' too.
    const T5 = ['---IN TIME- 3:00 PM---', 'CHARLIE', '---IN TIME- 6:00 PM---', 'ECHO', '---OUT TIME 11:00 PM---', '4) DELTA', '5) CHARLIE', '6) ECHO'];
    expect((await plan(T5)).rows).toEqual([['Charlie', 'P', 900, 1380, 8, 0], ['Delta', 'P', 510, 1380, 14, 6], ['Echo', 'P', 1080, 1380, 5, 0]]);
    expect(await work(T5.concat(W))).toEqual([[null, '18:00', 11, 'RING', 180]]);
    // A client written above the in-time heading is not carried to a load under it: it is asked, as before.
    expect(await work(['---5:15 PM---', '2) ALFA', 'NOVA CLAMPS', 'RING 180 NOS', '---IN TIME- 3:00 PM---', 'CHARLIE', 'RING 180 NOS']))
      .toEqual([[null, '17:15', 11, 'RING', 180], [null, '15:00', null, 'RING', 180]]);
    // A night's heading with one clock is the night's, never an in-time alone.
    const M2 = ['---5:15 PM---', '2) ALFA', '---IN TIME 8:00 PM NIGHT HOLD---', '1) BRAVO'];
    expect(await work(M2.concat(W))).toEqual([['20:00', '06:00', 11, 'RING', 180]]);
    const m2 = await plan(M2);
    expect(m2.rows).toEqual([['Alfa', 'P', 510, 1035, 8, 0], ['Bravo', 'P', 1200, 1800, 10, 0]]);
    expect(m2.info).toEqual([]);
    // An in-time among the roll's work is the work's (a barrel's), no heading of hands: the block written under the work keeps its out.
    const W1 = ['---5:15 PM---', '1) ALFA', '-----WORK----', 'BERRAL OUT TIME 12:35 PM NOVA CLAMPS RING 40 KG', '---IN TIME 1:20 PM---', 'NOVA CLAMPS RING 30 KG', '---8:00 PM---', '3) DELTA'];
    const w1 = await plan(W1);
    expect(w1.rows).toEqual([['Alfa', 'P', 510, 1035, 8, 0], ['Delta', 'P', 510, 1200, 11, 3]]);
    expect(w1.info).toEqual([]);
    // Under a WORK heading that holds a figure no work section opens: a barrel's in-time there is taken as the hands', and is
    // said; a hand named straight under it has no out, said by name. (Before the rule he read out at that clock, unsaid.)
    const W2 = ['---5:15 PM---', '1) ALFA', '---WORK V A 1---', 'BERRAL OUT TIME 12:35 PM NOVA CLAMPS RING 40 KG', '---IN TIME 1:20 PM---', 'NOVA CLAMPS RING 30 KG', '3) DELTA'];
    const w2 = await plan(W2);
    expect(w2.rows).toEqual([['Alfa', 'P', 510, 1035, 8, 0], ['Delta', 'P', 800, null, 0, 0]]);
    expect(w2.info).toEqual(['"IN TIME 1:20 PM" among the out-times: the hands under it came in at 1:20 PM.']);
    expect(w2.amber.length).toBe(1);
    expect(w2.amber[0]).toContain('Delta Hembrom came in at 1:20 PM');
    // The in-times end at another day's line too: the next day's block under it reads as it did (a clock beside a name the
    // hand's out, as on any out-time roll), and the late hand keeps his eight hours.
    const K5 = roll(['---OUT TIME 5:00 PM---', '1) ALFA', '---IN TIME- 3:00 PM---', 'CHARLIE 11:00 PM', `${N.dmy}/ SECOND DAY`, '1) DELTA 6:10 AM', '2) ECHO']);
    expect((await ev(page, `(${PLAN})(${JSON.stringify(K5)})`) as any).rows).toEqual([['Alfa', 'P', 510, 1020, 8, 0], ['Charlie', 'P', 900, 1380, 8, 0]]);
    expect((await ev(page, `(${planOn(N.iso)})(${JSON.stringify(K5)})`) as any).rows).toEqual([['Delta', 'P', 510, 1810, 21, 13], ['Echo', 'P', 510, 1020, 8, 0]]);
    // Noon written as an in-time is the work's midnight, as an out-time roll's "12 PM" always was.
    expect(await work(['---IN TIME- 12:00 PM---', 'CHARLIE', '---OUT TIME 11:00 PM---', '5) CHARLIE'].concat(W))).toEqual([[null, '00:00', 11, 'RING', 180]]);
    // A heading the reader does not take as a time is not said to be one.
    const t2 = await plan(['---INTIME 3:00 PM---', 'CHARLIE', '---OUT TIME 11:00 PM---', '5) CHARLIE']);
    expect(t2.rows).toEqual([['Charlie', 'P', 510, 1380, 14, 0]]);
    expect(t2.info).toEqual([]);
  });

  test('a late hand with no out-time has no hours until one is written, and a late in-time against a morning\'s is said: both by name', async ({ page }) => {
    await load(page);
    const day = await ev(page, `formatDate(${JSON.stringify(D.iso)})`);
    // The late hand is not named again under an out-time: the general shift's 5 PM is not his out. He had read two hours, unsaid.
    const t6 = await ev(page, `(${PLAN})(${JSON.stringify(roll(['---IN TIME- 3:00 PM---', 'CHARLIE', '---OUT TIME 11:00 PM---', '1) DELTA']))})`) as any;
    expect(t6.rows).toEqual([['Charlie', 'P', 900, null, 0, 0], ['Delta', 'P', 510, 1380, 14, 6]]);
    expect(t6.amber).toEqual([`Charlie Soren came in at 3 PM on ${day} and no out-time is written for them on the roll: 0 hours until one is. Correct the day after saving.`]);
    // "Everyone out at 5" written on the roll is an out for him as for anyone.
    const all = await ev(page, `(${PLAN})(${JSON.stringify(roll(['---IN TIME- 3:00 PM---', 'CHARLIE', 'ALL OUT 5 PM']))})`) as any;
    expect(all.rows).toEqual([['Charlie', 'P', 900, 1020, 2, 0]]);
    expect(all.amber).toEqual([]);
    // The morning's roll has the hand at 8:30 and the out-time roll has him under the late in-time: the earlier stands, and is said.
    const both = wa('8:40 am', [`${D.dmy}/ IN TIME 8:30 AM`, '1) ALFA', '2) CHARLIE']) + '\n' + roll(['---IN TIME- 3:00 PM---', 'CHARLIE', '---OUT TIME 11:00 PM---', '1) CHARLIE']);
    const t8 = await ev(page, `(${PLAN})(${JSON.stringify(both)})`) as any;
    expect(t8.rows).toEqual([['Alfa', 'P', 510, 1020, 8, 0], ['Charlie', 'P', 510, 1380, 14, 0]]);
    expect(t8.amber).toEqual([`Charlie Soren is in from 8:30 AM on ${day} and under an in-time of 3 PM on the out-time roll: read from 8:30 AM. If they came at 3 PM, correct the day.`]);
  });

  test('Messages says what the rolls together say of a hand on that roll\'s row, and the roll waits for its tick: pasted together, and one after the other', async ({ page }) => {
    await load(page);
    const say = `Ravi Test is present on the in-time roll and absent on the out-time roll of ${await ev(page, `formatDate(${JSON.stringify(D.iso)})`)}: read as absent. If that is wrong, mark the day by hand.`;
    const open = `function(t) { var ing = msgIngest(relaySplit(t), 'paste'), recs = ing.added.map(function(x) { return typeof x === 'string' ? msgById(x) : x; });
      var scrim = mcOpen({ ids: recs.map(function(r) { return r.id; }) });
      return { rows: _mc.list.map(function(r) { return [r.kind, r.def, r.ambers]; }), drawn: Array.prototype.map.call(scrim.querySelectorAll('[data-mc-amber]'), function(e) { return e.textContent; }) }; }`;
    // The pair in one paste: the in-time roll comes ticked, the out-time roll says the absent and is not ticked.
    const pair = await ev(page, `(${open})(${JSON.stringify(wa('8:40 am', IN) + '\n' + wa('9:35 pm', OUT))})`) as any;
    expect(pair.rows).toEqual([['in', true, []], ['out', false, [say]]]);
    expect(pair.drawn).toEqual([say]);
    // The daily route: the morning's roll saved that morning, the out-time roll pasted that night. It wrote absent over the saved
    // present with nothing said, from a tick it came with.
    await page.reload();
    await page.waitForSelector('body.inv-booted', { state: 'attached' });
    await load(page);
    await ev(page, `(function(t) { var msgs = relaySplit(t); var rv = { text: t, msgs: msgs, choices: {} }; relayApplyPlan(rv, relayPlan(rv)); })(${JSON.stringify(wa('8:40 am', IN))})`);
    expect(await ev(page, `S.attendance[${JSON.stringify(D.iso)}].marks[6].st`)).toBe('P');
    const later = await ev(page, `(${open})(${JSON.stringify(wa('9:35 pm', OUT))})`) as any;
    expect(later.rows).toEqual([['out', false, [say]]]);
    expect(later.drawn).toEqual([say]);
    // A late hand with no out-time is said there too.
    await page.reload();
    await page.waitForSelector('body.inv-booted', { state: 'attached' });
    await load(page);
    const t6 = await ev(page, `(${open})(${JSON.stringify(roll(['---IN TIME- 3:00 PM---', 'CHARLIE', '---OUT TIME 11:00 PM---', '1) DELTA']))})`) as any;
    expect(t6.rows.length).toBe(1);
    expect(t6.rows[0][1]).toBe(false);
    expect(t6.rows[0][2].length).toBe(1);
    expect(t6.rows[0][2][0]).toContain('no out-time is written for them on the roll');
    // And a late in-time against a morning's.
    await page.reload();
    await page.waitForSelector('body.inv-booted', { state: 'attached' });
    await load(page);
    const t8 = await ev(page, `(${open})(${JSON.stringify(wa('8:40 am', [`${D.dmy}/ IN TIME 8:30 AM`, '1) ALFA', '2) CHARLIE']) + '\n' + roll(['---IN TIME- 3:00 PM---', 'CHARLIE', '---OUT TIME 11:00 PM---', '1) CHARLIE']))})`) as any;
    expect(t8.rows.map((r: any[]) => [r[0], r[1], r[2].length])).toEqual([['in', true, 0], ['out', false, 1]]);
    expect(t8.rows[1][2][0]).toContain('under an in-time of 3 PM on the out-time roll');
  });
});
