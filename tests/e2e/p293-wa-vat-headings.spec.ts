import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, todayIso, type SepState } from './fixtures';

// P293: the supervisor's afternoon message of 2 Dec 2026: the barrel's out and in first, then each vat under its own heading.
// The barrel's part ran on through the vats' headings, a clock written before the client was no pickling time, and the last load on
// a line written with no unit was dropped. Made-up names, clients, parts and figures: the repo is public.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);

function when(offset: number): { dmy: string; iso: string } {
  const d = new Date(todayIso() + 'T00:00:00');
  d.setDate(d.getDate() + offset);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0'), yy = String(d.getFullYear()).slice(2);
  return { dmy: `${dd}/${mm}/${yy}`, iso: `${d.getFullYear()}-${mm}-${dd}` };
}
const D = when(-2);

const CLIENTS = [
  { id: 11, name: 'NOVA CLAMPS PVT. LTD.', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' },
  { id: 12, name: 'LYRA TOOLS', billingMode: 'kg', gstType: 'intra', gstin: '', address: '' },
  { id: 13, name: 'KESTREL INDUSTRIES', billingMode: 'kg', gstType: 'intra', gstin: '', address: '' },
];

const STAFF = [
  { id: 1, name: 'Alfa Oraon', comp: 'monthly', dayRate: 520, area: 'vat-a1', onFloor: true, active: true },
  { id: 2, name: 'Bravo Munda', comp: 'hourly', hourRate: 50, area: 'vat-a2', onFloor: true, active: true },
];

async function load(page: Page) {
  await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, staff: STAFF, attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
}

const MSG = [
  'BERRAL OUT TIME ',
  '11:05 AM ',
  '--IN TIME 11:15 AM--',
  'KESTREL T PIN 61 KG',
  '--OUT TIME 12:20 PM--',
  'IN TIME 12:40 PM',
  'LYRA WEDGE 26 KG',
  '-----VAT A 1-------',
  '9:50 AM NOVA RING PICKLING  52+10×64(20×5)=213 NOS 11:40 AM 310×130×7=95 NOS',
  '275×145×7=45NOS',
  '-----VAT 2----',
  'PICKLING TIME 9:50 AM NOVA ',
  '52×64(20×5) 180 NOS',
  '48×57(20×5)=265 NOS 44×61(25×5)=150',
];
const head = `${D.dmy}, 4:20 pm - Supervisor: `;
const READ = `function(t) { return parseProdPaste(t, prodCtx()).map(function(m) { return { kind: m.kind, notes: (m.read.notes || []).map(function(x) { return x.n + ': ' + x.text; }),
  items: m.read.items.map(function(i) { return [i.kind, i.time || null, i.to || null, i.kind === 'pickled' ? i.dest || null : i.line || null, i.clientId, i.part, i.gauge || '', i.qty, i.unit, i.n,
    i.issues.filter(function(x) { return x.tone !== 'info'; }).map(function(x) { return x.code; }).join(',')]; }) }; }); }`;

test.describe('P293: the barrel’s out and in, then each vat under its heading', () => {
  test('the barrel’s part ends at a vat’s heading; a clock written before the client is the pickling time; a second clock heads the loads after it', async ({ page }) => {
    await load(page);
    const got = await ev(page, `(${READ})(${JSON.stringify(head + MSG.join('\n'))})`) as any;
    expect(got.length).toBe(1);
    expect(got[0].items).toEqual([
      // VAT A 1, under its heading: the clock first, the client and its family, PICKLING with no TIME; then a second clock.
      ['pickled', '09:50', null, 'vat-a1', 11, 'RING 52+10X64(20X5)', '20X5', 213, 'NOS', 9, ''],
      ['pickled', '11:40', null, 'vat-a1', 11, '310X130X7', '', 95, 'NOS', 9, ''],
      ['pickled', '11:40', null, 'vat-a1', 11, '275X145X7', '', 45, 'NOS', 10, 'carried'],
      // VAT 2, under its heading: the line is the heading's; the last load on a line, written with no unit, is a load.
      ['pickled', '09:50', null, 'vat-a2', 11, '52X64(20X5)', '20X5', 180, 'NOS', 13, ''],
      ['pickled', '09:50', null, 'vat-a2', 11, '48X57(20X5)', '20X5', 265, 'NOS', 14, ''],
      ['pickled', '09:50', null, 'vat-a2', 11, '44X61(25X5)', '25X5', 150, 'NOS', 14, 'unit'],
      // The barrel: the first out has nothing above it or under it (said); the in's load came out at the out alone after it.
      ['plated', '11:15', '12:20', 'barrel', 13, 'T PIN', '', 61, 'KG', 4, ''],
    ]);
    expect(got[0].notes).toEqual([
      '1: Out at 11:05 AM with no batch written on it or under it: what came out is listed in an earlier message and is counted from neither. Add it by hand',
      '6: Loaded at 12:40 PM. Counted when it is unloaded', '7: Loaded at 12:40 PM: counted when it is unloaded']);
  });

  test('the clock-first line alone is a pickling message; a line that only starts with a clock is not', async ({ page }) => {
    await load(page);
    const alone = await ev(page, `(${READ})(${JSON.stringify(head + ['---VAT A 1---', '9:50 AM NOVA RING PICKLING 52×64(20×5)=180 NOS'].join('\n'))})`) as any;
    expect([alone[0].kind, alone[0].items.map((i: any[]) => [i[1], i[3], i[4], i[5], i[7]])]).toEqual(['pickling', [['09:50', 'vat-a1', 11, 'RING 52X64(20X5)', 180]]]);
    // "PICKLING TIME" written out reads as it always did; a bare count after a gauge is the count wherever the load stands.
    const plain = await ev(page, `(${READ})(${JSON.stringify(head + ['NOVA CLAMPS', '44×61(25×5)=150', 'PICKLING TIME 9:50 AM'].join('\n'))})`) as any;
    expect(plain[0].items.map((i: any[]) => [i[1], i[4], i[5], i[7], i[8], i[10]])).toEqual([['09:50', 11, '44X61(25X5)', 150, 'NOS', 'unit']]);
    expect(await ev(page, `prodClockFirst('9:50 AM POWER CUT')`)).toBe(null);
    expect(await ev(page, `prodClockFirst('PICKLING TIME 9:50 AM NOVA')`)).toBe(null);
  });

  test('what the chain found, in the clock-first line: a weight is no clock; AM or PM is no client; RE PICKLING; a vat after a count; a family is a figure’s part', async ({ page }) => {
    await load(page);
    const rd = async (lines: string[]) => (await ev(page, `(${READ})(${JSON.stringify(head + lines.join('\n'))})`) as any)[0];
    // "12.50 KG" after a count is that load's weight, never 12:50: the load after it keeps the line's time.
    let m = await rd(['---VAT A 1---', '9:50 AM NOVA RING PICKLING 52×64(20×5)=180 NOS 12.50 KG 48×57(20×5)=90 NOS']);
    expect(m.items.map((i: any[]) => [i[1], i[3], i[5], i[7]])).toEqual([['09:50', 'vat-a1', 'RING 52X64(20X5)', 180], ['09:50', 'vat-a1', 'RING 48X57(20X5)', 90]]);
    // No client written: the PM is the clock's. It had been taken as the client's name, and 12:15 PM read as half past midnight.
    expect(await ev(page, `prodClockFirst('12:15 PM PICKLING 52×64(20×5)=180 NOS')`)).toEqual(['PICKLING TIME 12:15 PM 52×64(20×5)=180 NOS']);
    m = await rd(['---VAT A 1---', '12:15 PM PICKLING 52×64(20×5)=180 NOS']);
    expect(m.items.map((i: any[]) => [i[1], i[3], i[7]])).toEqual([['12:15', 'vat-a1', 180]]);
    expect(await ev(page, `prodClockFirst('9:50 AM NOVA RING RE-PICKLING 52×64(20×5)=180 NOS')`)).toEqual(['RE PICKLING TIME NOVA RING 9:50 AM 52×64(20×5)=180 NOS']);
    // "RE PICKLING" with no client before it: RE is the rework's, never the client's name. The load is rework.
    expect(await ev(page, `prodClockFirst('9:50 AM RE PICKLING 52×64(20×5)=180 NOS')`)).toEqual(['RE PICKLING TIME 9:50 AM 52×64(20×5)=180 NOS']);
    expect(await ev(page, `parseProdPaste(${JSON.stringify(head + '---VAT A 1---\n9:50 AM RE PICKLING 52×64(20×5)=180 NOS')}, prodCtx())[0].read.items.map(function(i) { return [i.qty, !!i.rework]; })`)).toEqual([[180, true]]);
    // A second clock after a count with no unit, or after a comma: the cut still falls before it.
    m = await rd(['---VAT A 1---', '9:50 AM NOVA RING PICKLING 52×64(20×5)=180 11:40 AM 48×57(20×5)=90 NOS']);
    expect(m.items.map((i: any[]) => [i[1], i[5], i[7], i[10]])).toEqual([['09:50', 'RING 52X64(20X5)', 180, 'unit'], ['11:40', '48X57(20X5)', 90, '']]);
    m = await rd(['---VAT A 1---', '9:50 AM NOVA RING PICKLING 52×64(20×5)=180 NOS, 11:40 AM 48×57(20×5)=90 NOS']);
    expect(m.items.map((i: any[]) => [i[1], i[5], i[7]])).toEqual([['09:50', 'RING 52X64(20X5)', 180], ['11:40', '48X57(20X5)', 90]]);
    // A vat written after a count, before the second clock, is that count's; the second clock's load keeps its own.
    m = await rd(['9:50 AM NOVA RING PICKLING 52×64(20×5)=180 NOS VAT A 1 11:40 AM 48×57(20×5)=90 NOS VAT 2']);
    expect(m.items.map((i: any[]) => [i[1], i[3], i[5], i[7]])).toEqual([['09:50', 'vat-a1', 'RING 52X64(20X5)', 180], ['11:40', 'vat-a2', '48X57(20X5)', 90]]);
    // A figure alone after the word: the family written before it is its part (the known form the same).
    m = await rd(['---VAT 2---', '9:50 AM KESTREL T PIN PICKLING 245 NOS']);
    expect(m.items.map((i: any[]) => [i[1], i[3], i[4], i[5], i[7]])).toEqual([['09:50', 'vat-a2', 13, 'T PIN', 245]]);
    m = await rd(['---VAT 2---', 'PICKLING TIME KESTREL T PIN 9:50 AM 245 NOS']);
    expect(m.items.map((i: any[]) => [i[4], i[5], i[7]])).toEqual([[13, 'T PIN', 245]]);
  });

  test('what the chain found, in how a message is sorted and cut: a roll stays a roll, a slot log a slot log; a roll’s work is not cut at a clock; the barrel’s out after a vat', async ({ page }) => {
    await load(page);
    const roll = `${D.dmy}/ IN TIME 6:00 AM\n1) ALFA\n2:00 PM BRAVO PICKLING\n-----WORK----\n---VAT A1---\nNOVA CLAMPS RING 180 NOS`;
    expect(await ev(page, `[relayKind(${JSON.stringify(roll)}), prodKind(${JSON.stringify(roll)})]`)).toEqual(['in', 'roll']);
    // No count after the word or under it: an area's heading in a roll's fragment, a hand written under a clock.
    expect(await ev(page, `[prodKind('------8:30 AM PICKLING 1&2------\\n01) ALFA\\n02) BRAVO'), prodKind('2:00 PM BRAVO PICKLING\\n01) ALFA\\nNOVA RING 180 NOS')].indexOf('pickling')`)).toBe(-1);
    expect(await ev(page, `prodKind('5 pm - 8 pm - NOVA RING 52x64 - 400 nos VAT A1\\n8:10 PM NOVA RING PICKLING 48×57(20×5)=90 NOS')`)).toBe('runs');
    expect(await ev(page, `prodKind('TODAY USE\\nTANK CLEAN\\n20.00 KG HCL PICKLING TANK')`)).toBe('other');
    // A clock and the word after a count on any other line, a roll's work among them, is no cut.
    expect(await ev(page, `prodLoadCuts('NOVA RING 180 NOS 2:00 PM BRAVO PICKLING').length`)).toBe(1);
    // "--OUT TIME--" under a vat's part is the barrel's again: it closes the batch its in listed.
    const got = await ev(page, `(${READ})(${JSON.stringify(head + ['BERRAL OUT TIME 8:15 AM KESTREL T PIN 61 KG', '--IN TIME 8:25 AM--', 'LYRA WEDGE 26 KG', '---VAT A 1---',
      '9:50 AM NOVA RING PICKLING 52×64(20×5)=180 NOS', '--OUT TIME 11:35 AM--'].join('\n'))})`) as any;
    expect(got[0].items.map((i: any[]) => [i[0], i[1], i[2], i[3], i[5], i[7]])).toEqual([
      ['pickled', '09:50', null, 'vat-a1', 'RING 52X64(20X5)', 180], ['plated', null, '08:15', 'barrel', 'T PIN', 61], ['plated', '08:25', '11:35', 'barrel', 'WEDGE', 26]]);
  });

  test('what the chain found, in a load with no unit: one size and its gauge only; a size left after the count is said; the guess is said on Messages’ row', async ({ page }) => {
    await load(page);
    const rd = async (lines: string[]) => (await ev(page, `(${READ})(${JSON.stringify(head + lines.join('\n'))})`) as any)[0];
    const rows = (m: any) => m.items.map((i: any[]) => [i[5], i[7], i[10]]);
    // The count after a space, after nothing, before a dot, before the time on its line; the gauge written with "=".
    for (const last of ['44×61(25×5) 150', '44×61(25×5)150', '44×61(25×5)=150.', '44×61=25×5=150'])
      expect(rows(await rd(['NOVA CLAMPS', `52×64(20×5)=120 NOS ${last}`, 'PICKLING TIME 9:50 AM']))).toEqual([['52X64(20X5)', 120, ''], ['44X61(25X5)', 150, 'unit']]);
    expect(rows(await rd(['NOVA CLAMPS', '52×64(20×5)=120 NOS 44×61(25×5)=150 PICKLING TIME 9:50 AM']))).toEqual([['52X64(20X5)', 120, ''], ['44X61(25X5)', 150, 'unit']]);
    // Two loads with no unit on one line: the first count is never read into the part. Asked, as before.
    let m = await rd(['NOVA CLAMPS', '52×64(20×5)=120 44×61(25×5)=150', 'PICKLING TIME 9:50 AM']);
    expect(m.items.map((i: any[]) => i[7])).toEqual([null]);
    // A bracket of words, or a figure that is a size's thickness after a load written by its name, is no count of its own.
    expect(rows(await rd(['NOVA CLAMPS', 'RING 52×64 (REWORK) 2', 'PICKLING TIME 9:50 AM'])).map((r: any[]) => r[1])).toEqual([null]);
    expect(rows(await rd(['NOVA CLAMPS', 'RING 600 NOS 290×115-4', 'PICKLING TIME 9:50 AM']))).toEqual([['RING', 600, 'unread']]);
    // What no cut takes as a load is said: a line written after the bare count, two bare loads at the end.
    expect(rows(await rd(['NOVA CLAMPS', '52×64(20×5)=120 NOS 44×61(25×5)=150 VAT A 2', 'PICKLING TIME 9:50 AM']))).toEqual([['52X64(20X5)', 120, 'unread']]);
    expect(rows(await rd(['NOVA CLAMPS', '52×64(20×5)=120 NOS 44×61(25×5)=150 48×57(20×5)=80', 'PICKLING TIME 9:50 AM']))).toEqual([['52X64(20X5)', 120, 'unread']]);
    // The opening day's reader: the last load with no unit is a load; any other figure after the last count is said.
    m = await rd(['OPENING TIME 7:10 AM VAT A 1', 'NOVA RING', '52×64(20×5)=120 NOS 44×61(25×5)=150', 'KESTREL T PIN 600 NOS 290×115-4']);
    expect(rows(m)).toEqual([['RING 52X64(20X5)', 120, ''], ['RING 44X61(25X5)', 150, 'unit'], ['T PIN', 600, '']]);
    expect(m.notes).toEqual(['4: Written after the last count and not read: "290X115-4". If it is a load, add it by hand']);
    // Under an incoming block, a load on the pickling time's own line is said.
    m = await rd(['INCOMING MATERIAL TIME 6:30 AM', 'NOVA CLAMPS', 'RING 300 NOS', '9:50 AM NOVA RING PICKLING 52×64(20×5)=180 NOS']);
    expect(m.notes).toEqual(['4: A load written on the pickling time’s own line under an incoming block is not read: add it by hand']);
    // A load before the time on its line whose figure stands after the clock: the unit is written, and the size keeps its thickness.
    expect(rows(await rd(['NOVA CLAMPS', '290×115-4 PICKLING TIME 9:50 AM 400 NOS']))).toEqual([['290X115-4', 400, '']]);
    // Any other figure written before the time is the load's second figure, never part of its name; two in one unit are said.
    const both = `function(t) { return parseProdPaste(t, prodCtx())[0].read.items.map(function(i) { return [i.part, i.qty, i.unit, i.qty2, i.unit2,
      i.issues.filter(function(x) { return x.tone !== 'info'; }).map(function(x) { return x.code; }).join(',')]; }); }`;
    const two = async (line: string) => await ev(page, `(${both})(${JSON.stringify(head + line)})`);
    // Its unit is the reader's guess, and is said.
    expect(await two('KESTREL T PIN-45.260 PICKLING TIME 9:50 AM 300 NOS')).toEqual([['T PIN', 300, 'NOS', 45.26, 'KG', 'unit']]);
    expect(await two('KESTREL T PIN--300 PICKLING TIME 9:50 AM 45.260 KG')).toEqual([['T PIN', 45.26, 'KG', 300, 'NOS', 'unit']]);
    expect(await two('NOVA CLAMPS\n52×64(20×5)=90 PICKLING TIME 9:50 AM 400 NOS')).toEqual([['52X64(20X5)', 400, 'NOS', 90, 'NOS', 'unit,twocounts']]);
    expect(await two('NOVA CLAMPS\n290×115-4.5 PICKLING TIME 9:50 AM 400 NOS')).toEqual([['290X115', 400, 'NOS', 4.5, 'KG', 'unit']]);
    // A size left after the figure that stands after the clock is said, as in the known form.
    expect((await two('NOVA CLAMPS\n290×115-4 PICKLING TIME 9:50 AM 400 NOS 52×64') as any[])[0][5]).toBe('unread');
    expect(await two('NOVA CLAMPS\n290×115-4 PICKLING TIME 9:50 AM 400 NOS 26 KG')).toEqual([['290X115-4', 400, 'NOS', 26, 'KG', '']]);
    // The barrel's reader takes the words after a client's count as the part: read, so never said as not read.
    m = await rd(['BERRAL OUT TIME 8:15 AM KESTREL 26 KG LATCH M19X55']);
    expect(rows(m)).toEqual([['LATCH M19X55', 26, '']]);
    // On Messages: the guess is said on the row, and a roll whose work holds one waits for its tick.
    const say = 'No unit written: 150 read as pieces.';
    const defs = await ev(page, `(function(){ mcConf = function() { return 0.95; };
      var roll = ${JSON.stringify(`${D.dmy}, 9:05 am - Supervisor: ${D.dmy}/ OUT TIME\n------5:00 PM------\n1) ALFA\n2) BRAVO\n-----WORK----\n---VAT A1---\nNOVA CLAMPS RING 52×64(20×5)=120 NOS 44×61(25×5)=150`)};
      msgIngest(relaySplit(roll), 'paste');
      var rec = msgStore().filter(function(m) { return /OUT TIME/.test(m.text); })[0], a = mcRead(rec);
      var b = mcRead({ id: 'x', text: rec.text.replace('=150', '=150 NOS'), sentOn: rec.sentOn, sentAt: rec.sentAt, sentBy: rec.sentBy, kind: rec.kind });
      msgIngest(relaySplit(${JSON.stringify(head + MSG.join('\n'))}), 'paste');
      var p = mcRead(msgStore().filter(function(m) { return /BERRAL OUT TIME/.test(m.text); })[0]);
      var u = mcRead({ id: 'y', text: rec.text.replace(/NOVA CLAMPS RING.*$/, 'NOVA CLAMPS RING 600 NOS 290×115-4'), sentOn: rec.sentOn, sentAt: rec.sentAt, sentBy: rec.sentBy, kind: rec.kind });
      return [[a.work, a.ambers, a.def], [b.work, b.ambers, b.def], p.ambers, [u.work, u.ambers, u.def]]; })()`);
    expect(defs).toEqual([[2, [say], false], [2, [], true], [say], [1, ['Written after the count and not read: "290X115-4". If it is a load, add it by hand.'], false]]);
  });
});
