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

async function load(page: Page) {
  await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, staff: [], attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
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
  '10:10 AM NOVA RING PICKLING  52+10×64(20×5)=213 NOS 11:40 AM 170×210×5=95 NOS',
  '160×160×5=45NOS',
  '-----VAT 2----',
  'PICKLING TIME 10:10 AM NOVA ',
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
      ['pickled', '10:10', null, 'vat-a1', 11, 'RING 52+10X64(20X5)', '20X5', 213, 'NOS', 9, ''],
      ['pickled', '11:40', null, 'vat-a1', 11, '170X210X5', '', 95, 'NOS', 9, ''],
      ['pickled', '11:40', null, 'vat-a1', 11, '160X160X5', '', 45, 'NOS', 10, 'carried'],
      // VAT 2, under its heading: the line is the heading's; the last load on a line, written with no unit, is a load.
      ['pickled', '10:10', null, 'vat-a2', 11, '52X64(20X5)', '20X5', 180, 'NOS', 13, ''],
      ['pickled', '10:10', null, 'vat-a2', 11, '48X57(20X5)', '20X5', 265, 'NOS', 14, ''],
      ['pickled', '10:10', null, 'vat-a2', 11, '44X61(25X5)', '25X5', 150, 'NOS', 14, 'unit'],
      // The barrel: the first out has nothing above it or under it (said); the in's load came out at the out alone after it.
      ['plated', '11:15', '12:20', 'barrel', 13, 'T PIN', '', 61, 'KG', 4, ''],
    ]);
    expect(got[0].notes).toEqual([
      '1: Out at 11:05 AM with no batch written on it or under it: what came out is listed in an earlier message and is counted from neither. Add it by hand',
      '6: Loaded at 12:40 PM. Counted when it is unloaded', '7: Loaded at 12:40 PM: counted when it is unloaded']);
  });

  test('the clock-first line alone is a pickling message; a line that only starts with a clock is not', async ({ page }) => {
    await load(page);
    const alone = await ev(page, `(${READ})(${JSON.stringify(head + ['---VAT A 1---', '10:10 AM NOVA RING PICKLING 52×64(20×5)=180 NOS'].join('\n'))})`) as any;
    expect([alone[0].kind, alone[0].items.map((i: any[]) => [i[1], i[3], i[4], i[5], i[7]])]).toEqual(['pickling', [['10:10', 'vat-a1', 11, 'RING 52X64(20X5)', 180]]]);
    // "PICKLING TIME" written out reads as it always did; a bare count after a gauge is the count wherever the load stands.
    const plain = await ev(page, `(${READ})(${JSON.stringify(head + ['NOVA CLAMPS', '44×61(25×5)=150', 'PICKLING TIME 10:10 AM'].join('\n'))})`) as any;
    expect(plain[0].items.map((i: any[]) => [i[1], i[4], i[5], i[7], i[8], i[10]])).toEqual([['10:10', 11, '44X61(25X5)', 150, 'NOS', 'unit']]);
    expect(await ev(page, `prodClockFirst('10:10 AM POWER CUT')`)).toBe(null);
    expect(await ev(page, `prodClockFirst('PICKLING TIME 10:10 AM NOVA')`)).toBe(null);
  });
});
