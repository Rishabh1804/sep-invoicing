import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, todayIso, type SepState } from './fixtures';

// P292: the supervisor's message of 2 Dec 2026, the vats' pickling and the barrel's out and in written in one message. Read whole
// as the barrel's list, every pickled load had been a batch plated on the barrel. With it: an out written alone closes the loads
// listed under the in above it; a second client named mid-line; two figures in one unit on one load. The last test holds what the
// chain's three Governors found on the first cut (2 Dec 2026).
// Made-up names, clients, parts and figures: the repo is public.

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
  { id: 14, name: 'ORBIT FORGE CORPORATION', billingMode: 'kg', gstType: 'intra', gstin: '', address: '' },
  // A name of two words, whose first word another client's name holds too: alone, that word names neither.
  { id: 15, name: 'FORGE WORKS LTD', billingMode: 'kg', gstType: 'intra', gstin: '', address: '' },
];
const STAFF = [
  { id: 1, name: 'Alfa Oraon', comp: 'monthly', dayRate: 520, area: 'vat-a1', onFloor: true, active: true },
  { id: 2, name: 'Bravo Munda', comp: 'hourly', hourRate: 50, area: 'vat-a2', onFloor: true, active: true },
];
// Two sizes the book has only ever had from one client: a load of either with no client written is read as that client's.
const IM = [...noSeedIM(), { id: 'IM-P292', challanNo: 'ZZ-1', challanDate: D.iso, clientId: 11, clientName: 'NOVA CLAMPS PVT. LTD.', vehicleNo: '',
  items: [{ partNumber: '52X64', desc: 'RING', qty: 100, unit: 'NOS' }, { partNumber: '48X57', desc: 'RING', qty: 100, unit: 'NOS' }], receivedDate: D.iso, notes: '', createdAt: 1 }];

async function load(page: Page) {
  await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, staff: STAFF, attendance: {}, incomingMaterial: IM } as unknown as SepState);
}

const VATS = [
  'VAT A 2 PICKLING TIME 7:20 AM  ORBIT FORGE QX1-213 NOS',
  'ZEPHYR WORKS',
  'SHIM 35 KG',
  'LYRA QX7-45 NOS',
  'PICKLING TIME 10:10 AM ORBIT QX21-QX22=317 NOS',
  '------------------------------------',
  'VAT A 1 PICKLING TIME 7:20 AM 52×64(20×5)=180 NOS',
  '48×57(20×5)=265 NOS 44×61(25×5)=150 NOS PICKLING TIME 10:10AM NOVA RING 170×5=95 NOS',
];
const BARREL = [
  '-----BERRAL-----',
  'OUT TIME 77 ZT 33 KG+21 ZT + 4 PIN=41 KG KESTREL 8:15 AM',
  '---IN TIME 8:25 AM----',
  'NOVA LATCH 140 NOS 28 KG +COLLAR 90×40×2=350 NOS',
  '--OUT TIME 9:35 AM--',
  '-----IN TIME 9:45 AM--',
  'KESTREL 26 KG T PIN LYRA WEDGE 61 KG ORBIT FORGE QX9-420 NOS',
];
const head = `${D.dmy}, 12:05 pm - Supervisor: `;
const READ = `function(t) { return parseProdPaste(t, prodCtx()).map(function(m) { return { kind: m.kind, notes: (m.read.notes || []).map(function(x) { return x.n + ': ' + x.text; }),
  items: m.read.items.map(function(i) { return [i.kind, i.time || null, i.to || null, i.kind === 'pickled' ? i.dest || null : i.line || null, i.clientId, i.part, i.gauge || '', i.qty, i.unit, i.n,
    i.issues.filter(function(x) { return x.tone !== 'info'; }).map(function(x) { return x.code; }).join(',')]; }) }; }); }`;

test.describe('P292: the vats’ pickling and the barrel’s out and in, in one message', () => {
  test('each part is read by its own reader: the vats’ loads pickled at their times on their lines, the barrel’s batches by its out and in', async ({ page }) => {
    await load(page);
    const got = await ev(page, `(${READ})(${JSON.stringify(head + VATS.concat(BARREL).join('\n'))})`) as any;
    expect(got.length).toBe(1);
    expect(got[0].items).toEqual([
      // VAT A2: the line and the time on the first load's line head the loads under them, to the next time.
      ['pickled', '07:20', null, 'vat-a2', 14, 'QX1', '', 213, 'NOS', 1, ''],
      ['pickled', '07:20', null, 'vat-a2', null, 'SHIM', '', 35, 'KG', 3, 'client'],
      ['pickled', '07:20', null, 'vat-a2', 12, 'QX7', '', 45, 'NOS', 4, ''],
      ['pickled', '10:10', null, 'vat-a2', 14, 'QX21-QX22', '', 317, 'NOS', 5, ''],
      // VAT A1, under a rule: no client is written, and none is carried from the line above. Two sizes are the one client's by
      // the book; the third, beside them on its line, is read as that client's and said.
      ['pickled', '07:20', null, 'vat-a1', 11, '52X64(20X5)', '20X5', 180, 'NOS', 7, 'readas'],
      ['pickled', '07:20', null, 'vat-a1', 11, '48X57(20X5)', '20X5', 265, 'NOS', 8, 'readas'],
      ['pickled', '07:20', null, 'vat-a1', 11, '44X61(25X5)', '25X5', 150, 'NOS', 8, 'beside'],
      ['pickled', '10:10', null, 'vat-a1', 11, 'RING 170X5', '', 95, 'NOS', 8, ''],
      // The barrel: the first out's batches on its own line, their client after the last figure, the clock at the line's end.
      ['plated', null, '08:15', 'barrel', 13, '77 ZT', '', 33, 'KG', 10, ''],
      ['plated', null, '08:15', 'barrel', 13, '21 ZT + 4 PIN', '', 41, 'KG', 10, ''],
      // The loads listed under an in came out at the out written alone after them: a run from the in to the out.
      ['plated', '08:25', '09:35', 'barrel', 11, 'LATCH', '', 140, 'NOS', 12, ''],
      ['plated', '08:25', '09:35', 'barrel', 11, 'COLLAR 90X40X2', '', 350, 'NOS', 12, ''],
    ]);
    // What went in last has no out yet: listed, counted when it is unloaded. The barrel's heading and the rule are no load.
    expect(got[0].notes).toEqual(['14: Loaded at 9:45 AM. Counted when it is unloaded', '15: Loaded at 9:45 AM: counted when it is unloaded']);
    // The barrel's part alone reads as it did before, and a message with no pickling time above the barrel's heading is the barrel's.
    const alone = await ev(page, `(${READ})(${JSON.stringify(head + BARREL.join('\n'))})`) as any;
    expect(alone[0].items.map((i: any[]) => [i[4], i[5], i[7]])).toEqual([[13, '77 ZT', 33], [13, '21 ZT + 4 PIN', 41], [11, 'LATCH', 140], [11, 'COLLAR 90X40X2', 350]]);
  });

  test('an out written alone closes what the in above it lists; a second client mid-line heads a batch of its own; an out with a batch under it reads as before', async ({ page }) => {
    await load(page);
    // The last in, closed: after a client's count with no part, the words up to the next client's name are that count's part.
    const closed = await ev(page, `(${READ})(${JSON.stringify(head + BARREL.concat(['--OUT TIME 10:55 AM--']).join('\n'))})`) as any;
    expect(closed[0].items.slice(4)).toEqual([
      ['plated', '09:45', '10:55', 'barrel', 13, 'T PIN', '', 26, 'KG', 7, ''],
      ['plated', '09:45', '10:55', 'barrel', 12, 'WEDGE', '', 61, 'KG', 7, ''],
      ['plated', '09:45', '10:55', 'barrel', 14, 'QX9', '', 420, 'NOS', 7, ''],
    ]);
    expect(closed[0].notes).toEqual([]);
    // A list that writes its times over its batches: the batch under an out is that out's, and what the in lists stays listed.
    const over = await ev(page, `(${READ})(${JSON.stringify(head + ['BERRAL OUT TIME 8:15 AM KESTREL 310 NOS', 'IN TIME 8:25 AM', 'NOVA LATCH 40 KG', 'OUT TIME 9:35 AM', 'LYRA 77 ZT 25 KG'].join('\n'))})`) as any;
    expect(over[0].items.map((i: any[]) => [i[1], i[2], i[4], i[5], i[7]])).toEqual([[null, '08:15', 13, '', 310], [null, '09:35', 12, '77 ZT', 25]]);
    expect(over[0].notes).toEqual(['2: Loaded at 8:25 AM. Counted when it is unloaded', '3: Loaded at 8:25 AM: counted when it is unloaded']);
    // The dated batch list, which is not the barrel's out and in: what it lists as loaded stays listed, whatever is under it.
    const dated = await ev(page, `(${READ})(${JSON.stringify(head + [`${D.dmy}/ BERRAL PRODUCTION`, 'KESTREL 77 ZT 33 KG 8:15 AM UNLOAD', '----------------', 'LOADING TIME 8:25 AM', 'NOVA LATCH 40 KG', '9:35 AM UNLOAD'].join('\n'))})`) as any;
    expect(dated[0].items.map((i: any[]) => [i[2], i[4], i[5], i[7]])).toEqual([['08:15', 13, '77 ZT', 33]]);
  });

  test('two figures in one unit on one load are said, on Production’s review and on a roll’s row in Messages, and the roll then waits for its tick', async ({ page }) => {
    await load(page);
    const roll = `${D.dmy}, 9:05 am - Supervisor: ${D.dmy}/ OUT TIME\n------5:00 PM------\n1) ALFA\n2) BRAVO\n-----WORK----\n---VAT A1---\nNOVA CLAMPS RING 915 NOS 2640 NOS`;
    const say = 'Two figures in the same unit on one load (915 and 2640 NOS): only the first is counted. If the second is a load of its own, add it.';
    const work = await ev(page, `(${READ})(${JSON.stringify(roll)})`) as any;
    expect(work[0].items.map((i: any[]) => [i[5], i[7], i[10]])).toEqual([['RING', 915, 'twocounts,linehint']]);
    // A count and its weight are one load's two figures, and nothing is said.
    const pair = await ev(page, `(${READ})(${JSON.stringify(roll.replace('2640 NOS', '31 KG'))})`) as any;
    expect(pair[0].items.map((i: any[]) => [i[5], i[7], i[10]])).toEqual([['RING', 915, 'linehint']]);
    const defs = await ev(page, `(function(){ mcConf = function() { return 0.95; };
      msgIngest(relaySplit(${JSON.stringify(roll)}), 'paste');
      var rec = msgStore().filter(function(m) { return /OUT TIME/.test(m.text); })[0], a = mcRead(rec);
      var b = mcRead({ id: 'x', text: rec.text.replace('2640 NOS', '31 KG'), sentOn: rec.sentOn, sentAt: rec.sentAt, sentBy: rec.sentBy, kind: rec.kind });
      return [[a.work, a.ambers, a.def], [b.work, b.ambers, b.def]]; })()`);
    expect(defs).toEqual([[1, [say], false], [1, [], true]]);
    // Messages' total for a production message leaves the second figure out as well: the row had added it beside the amber.
    const sum = await ev(page, `(function(){
      msgIngest(relaySplit(${JSON.stringify(`${D.dmy}, 4:05 pm - Supervisor: ${D.dmy}/ BERRAL PRODUCTION\nKESTREL T PIN 26 KG 61 KG 8:15 AM UNLOAD\nLYRA WEDGE 140 NOS 28 KG 9:35 AM UNLOAD`)}), 'paste');
      var r = mcRead(msgStore().filter(function(m) { return /BERRAL PRODUCTION/.test(m.text); })[0]);
      return [r.sum.KG, r.sum.NOS, r.ambers.length]; })()`);
    expect(sum).toEqual([54, 140, 1]);
  });

  test('what the chain found: a new line drops the client above it; a load with words of its own is asked; the mid-line name is a run of words; an out with nothing to close is said', async ({ page }) => {
    await load(page);
    const short = async (lines: string[]) => { const r = await ev(page, `(${READ})(${JSON.stringify(head + lines.join('\n'))})`) as any; return { items: r[0].items.map((i: any[]) => [i[3], i[4], i[5], i[7], i[10]]), notes: r[0].notes }; };
    // One time a vat, the first vat's client written on a load line: the second vat's own time line had taken that client with
    // nothing said, and the load under it as carried. Its size is the book's other client's; the size under it is asked.
    expect((await short(['VAT A 2 PICKLING TIME 7:20 AM', 'ORBIT FORGE QX1-213 NOS', 'VAT A 1 PICKLING TIME 7:20 AM 52×64(20×5)=180 NOS', '44×61(25×5)=150 NOS'])).items)
      .toEqual([['vat-a2', 14, 'QX1', 213, ''], ['vat-a1', 11, '52X64(20X5)', 180, 'readas'], ['vat-a1', null, '44X61(25X5)', 150, 'client']]);
    // The same with a load on the time's own line and no size the book knows: asked, never the client above.
    expect((await short(['VAT A 2 PICKLING TIME 7:20 AM', 'ORBIT FORGE QX1-213 NOS', 'VAT A 1 PICKLING TIME 7:20 AM 44×61(25×5)=150 NOS'])).items)
      .toEqual([['vat-a2', 14, 'QX1', 213, ''], ['vat-a1', null, '44X61(25X5)', 150, 'client']]);
    // Beside a size the book gives to one client, a load with words of its own is asked: they may name a client the book does not hold.
    expect((await short(['VAT A 1 PICKLING TIME 7:20 AM 52×64(20×5)=180 NOS ZEPHYR SHIM 35 KG'])).items)
      .toEqual([['vat-a1', 11, '52X64(20X5)', 180, 'readas'], ['vat-a1', null, 'ZEPHYR SHIM', 35, 'client']]);
    // The barrel's part ends at any pickling time, a vat written on it or not.
    expect((await short(['VAT A 2 PICKLING TIME 7:20 AM ORBIT FORGE QX1-213 NOS', '-----BERRAL-----', 'OUT TIME 77 ZT 33 KG KESTREL 8:15 AM', 'PICKLING TIME 10:10 AM LYRA QX7-45 NOS'])).items)
      .toEqual([['vat-a2', 14, 'QX1', 213, ''], ['vat-a2', 12, 'QX7', 45, ''], ['barrel', 13, '77 ZT', 33, '']]);
    // Mid-line: a name of two words; a word two clients' names share names neither, and that is said; a joining word is no part;
    // one word between two counts is the second count's part, as before, with nothing said.
    const mid = async (rest: string) => (await short(['BERRAL OUT TIME 8:15 AM KESTREL 26 KG ' + rest])).items.map((i: any[]) => i.slice(1));
    expect(await mid('T PIN FORGE WORKS WEDGE 61 KG')).toEqual([[13, 'T PIN', 26, ''], [15, 'WEDGE', 61, '']]);
    expect(await mid('T PIN ZEPHYR FORGE WEDGE 61 KG')).toEqual([[13, '', 26, ''], [13, 'T PIN ZEPHYR FORGE WEDGE', 61, 'between']]);
    expect(await mid('LAST LYRA WEDGE 61 KG')).toEqual([[13, '', 26, ''], [12, 'WEDGE', 61, '']]);
    expect(await mid('WEDGE 61 KG')).toEqual([[13, '', 26, ''], [13, 'WEDGE', 61, '']]);
    // An out alone with nothing above it to close and nothing under it: said, to add by hand. A name alone under an in keeps no
    // note once the out has counted its loads.
    expect((await short(['-----BERRAL-----', '--OUT TIME 9:35 AM--', '---IN TIME 9:45 AM---', 'NOVA LATCH 140 NOS'])).notes).toEqual([
      '2: Out at 9:35 AM with no batch written on it or under it: what came out is listed in an earlier message and is counted from neither. Add it by hand',
      '3: Loaded at 9:45 AM. Counted when it is unloaded', '4: Loaded at 9:45 AM: counted when it is unloaded']);
    const named = await short(['-----BERRAL-----', 'OUT TIME 77 ZT 33 KG KESTREL 8:15 AM', '---IN TIME 8:25 AM----', 'NOVA', 'LATCH 140 NOS', '--OUT TIME 9:35 AM--']);
    expect(named.items).toEqual([['barrel', 13, '77 ZT', 33, ''], ['barrel', 11, 'LATCH', 140, '']]);
    expect(named.notes).toEqual([]);
  });

  test('what the final pass found: a client that is written is kept; a date at the head is both parts’ day; an odd line under an in is read, never a throw', async ({ page }) => {
    await load(page);
    const short = async (lines: string[]) => { const r = await ev(page, `(${READ})(${JSON.stringify(head + lines.join('\n'))})`) as any; return r[0].items.map((i: any[]) => [i[3], i[4], i[5], i[7], i[10]]); };
    // A client written with the time, or alone on the line above it, is the client of the load on the time's own line, whatever
    // the book says of the size: the first fold's owner check had read the book's client there and said "No client written".
    expect(await short(['LYRA PICKLING TIME 7:20 AM 52×64(20×5)=180 NOS'])).toEqual([[null, 12, '52X64(20X5)', 180, '']]);
    expect(await short(['PICKLING TIME LYRA 7:20 AM 52×64(20×5)=180 NOS'])).toEqual([[null, 12, '52X64(20X5)', 180, '']]);
    expect(await short(['LYRA', 'VAT A 1 PICKLING TIME 7:20 AM 52×64(20×5)=180 NOS'])).toEqual([['vat-a1', 12, '52X64(20X5)', 180, '']]);
    // On a new line too: the client on its own line over the new line's time is kept, and the loads under it carry it, said.
    expect(await short(['VAT A 2 PICKLING TIME 7:20 AM', 'ORBIT FORGE QX1-213 NOS', 'LYRA', 'VAT A 1 PICKLING TIME 7:40 AM QX7-45 NOS', 'QX8-50 NOS']))
      .toEqual([['vat-a2', 14, 'QX1', 213, ''], ['vat-a1', 12, 'QX7', 45, ''], ['vat-a1', 12, 'QX8', 50, 'carried']]);
    // A client written with a time whose own load stood on that line has had a load read under it: the next vat's time starts
    // afresh (its loads are asked), and with no vat written a size the book has from another client is that client's, said.
    expect(await short(['VAT A 2 PICKLING TIME ORBIT FORGE 7:20 AM QX1-213 NOS', 'VAT A 1 PICKLING TIME 7:40 AM QX7-45 NOS', 'QX8-50 NOS']))
      .toEqual([['vat-a2', 14, 'QX1', 213, ''], ['vat-a1', null, 'QX7', 45, 'client'], ['vat-a1', null, 'QX8', 50, 'client']]);
    expect(await short(['ORBIT FORGE PICKLING TIME 7:20 AM QX1-213 NOS', 'PICKLING TIME 7:40 AM 52×64(20×5)=180 NOS']))
      .toEqual([[null, 14, 'QX1', 213, ''], [null, 11, '52X64(20X5)', 180, 'readas']]);
    // Only a client left open by a load above is checked: with no line written, a size the book has from another is that one's, said.
    expect(await short(['PICKLING TIME 7:20 AM', 'ORBIT FORGE QX1-213 NOS', 'PICKLING TIME 7:40 AM 52×64(20×5)=180 NOS']))
      .toEqual([[null, 14, 'QX1', 213, ''], [null, 11, '52X64(20X5)', 180, 'readas']]);
    // `beside` never where another client is written on the line; the mid-line name never a read-as, nor a firm word alone.
    expect(await short(['VAT A 1 PICKLING TIME 7:20 AM 52×64(20×5)=180 NOS 44×61(25×5)=150 NOS LYRA QX7-45 NOS']))
      .toEqual([['vat-a1', 11, '52X64(20X5)', 180, 'readas'], ['vat-a1', null, '44X61(25X5)', 150, 'client'], ['vat-a1', 12, 'QX7', 45, '']]);
    expect(await short(['BERRAL OUT TIME 8:15 AM KESTREL 26 KG T PIN LYRAA WEDGE 61 KG'])).toEqual([['barrel', 13, '', 26, ''], ['barrel', 13, 'T PIN LYRAA WEDGE', 61, 'between']]);
    expect(await short(['BERRAL OUT TIME 8:15 AM KESTREL 26 KG T PIN INDUSTRIES WEDGE 61 KG'])).toEqual([['barrel', 13, '', 26, ''], ['barrel', 13, 'T PIN INDUSTRIES WEDGE', 61, 'between']]);
    // A second in before any out: the first in's loads stay listed, the out counts the second's.
    expect(await short(['-----BERRAL-----', 'IN TIME 8:25 AM', 'NOVA LATCH 140 NOS', 'IN TIME 9:45 AM', 'LYRA WEDGE 61 KG', 'OUT TIME 10:55 AM'])).toEqual([['barrel', 12, 'WEDGE', 61, '']]);
    // A date at the message's head is the day of the pickled loads and of the barrel's batches alike.
    const dated = await ev(page, `parseProdPaste(${JSON.stringify(head + ['01/01/26', 'VAT A 2 PICKLING TIME 7:20 AM ORBIT FORGE QX1-213 NOS', '-----BERRAL-----', 'OUT TIME 77 ZT 33 KG KESTREL 8:15 AM'].join('\n'))}, prodCtx())[0].read.items.map(function(i) { return [i.kind, i.date]; })`);
    expect(dated).toEqual([['pickled', '2026-01-01'], ['plated', '2026-01-01']]);
    // A line under an in is read now: one whose words after a count in barrels begin with a bracket is asked, where it threw.
    const odd = await ev(page, `(function(){ try { var m = parseProdPaste(${JSON.stringify(head + ['BERRAL PRODUCTION', 'KESTREL 77 ZT 33 KG 8:15 AM UNLOAD', '----------------', 'LOADING TIME 8:25 AM', 'KESTREL 2 BERRAL + (ZEPHYR) 65 KG', '9:35 AM UNLOAD'].join('\n'))}, prodCtx())[0]; return [m.read.items.length, m.read.notes.length]; } catch (e) { return 'threw: ' + e.message; } })()`);
    expect(odd).toEqual([1, 2]);
  });
});
