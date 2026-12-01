import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, todayIso, type SepState } from './fixtures';

// P291: messages copied on the phone, as the owner pasted them on 1 Dec 2026: "[dd/mm, h:mm am] Name: text", no year. A paste of
// them had read as one message. With it: a roll's line about the next day, and a gauge whose bracket is written with "+".
// Made-up names, clients and figures: the repo is public.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);

function when(offset: number): { dm: string; dmy: string; iso: string } {
  const d = new Date(todayIso() + 'T00:00:00');
  d.setDate(d.getDate() + offset);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0'), yy = String(d.getFullYear()).slice(2);
  return { dm: `${dd}/${mm}`, dmy: `${dd}/${mm}/${yy}`, iso: `${d.getFullYear()}-${mm}-${dd}` };
}
const D = when(-1);

const CLIENTS = [
  { id: 11, name: 'NOVA CLAMPS PVT. LTD.', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' },
  { id: 13, name: 'KESTREL INDUSTRIES', billingMode: 'kg', gstType: 'intra', gstin: '', address: '' },
];
const STAFF = [
  { id: 1, name: 'Alfa Oraon', comp: 'monthly', dayRate: 520, area: 'vat-a1', onFloor: true, active: true },
  { id: 2, name: 'Bravo Munda', comp: 'hourly', hourRate: 50, area: 'vat-a2', onFloor: true, active: true },
  { id: 3, name: 'Charlie Soren', comp: 'hourly', hourRate: 50, area: 'pickling-vat', onFloor: true, active: true },
];

async function load(page: Page) {
  await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, staff: STAFF, attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
}

test.describe('P291: messages copied on the phone', () => {
  test('a paste of "[dd/mm, time] Name:" lines is its messages, each with its day, minute and sender', async ({ page }) => {
    await load(page);
    const chat = [
      `[${D.dm}, 8:12 am] Pickler: NOVA CLAMPS\nRING 52×64(20×5)--300 NOS\nFor VAT A1\nPICKLING TIME 7:45 AM`,
      `[${D.dm}, 8:19 am] Pickler: KESTREL\nBOLT--80 kg\nFOR BARREL\nPICKLING TIME 8:00AM`,
      `[${D.dm}, 11:05 am] Supervisor: ${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\n2) BRAVO`,
    ].join('\n');
    const split = await ev(page, `relaySplit(${JSON.stringify(chat)}).map(function(m) { return [m.sentBy, m.sentOn, m.sentAt, m.text.split('\\n')[0]]; })`);
    expect(split).toEqual([['Pickler', D.iso, 492, 'NOVA CLAMPS'], ['Pickler', D.iso, 499, 'KESTREL'], ['Supervisor', D.iso, 665, `${D.dmy}/ IN TIME`]]);
    const prod = await ev(page, `parseProdPaste(${JSON.stringify(chat)}, prodCtx()).map(function(m) { return [m.kind, m.sentOn, m.sentAt, m.read.items.map(function(i) { return [i.clientId, i.part, i.qty, i.time, i.dest || null]; })]; })`);
    expect(prod).toEqual([
      ['pickling', D.iso, 492, [[11, 'RING 52X64(20X5)', 300, '07:45', 'vat-a1']]],
      ['pickling', D.iso, 499, [[13, 'BOLT', 80, '08:00', 'barrel']]],
      ['roll', D.iso, 665, []],
    ]);
    // The year is this one, or the last where that day has not come yet; a day that can only be a month is read month first; a
    // bracket that is no clock is left alone. Stock reads its sender and day from the same line.
    expect(await ev(page, `relayWaYear('[25/12, 9:00 am] A: x', '2027-01-03')`)).toBe('25/12/2026, 9:00 am - A: x');
    expect(await ev(page, `relayWaYear('[02/01, 9:00 am] A: x', '2027-01-03')`)).toBe('02/01/2027, 9:00 am - A: x');
    expect(await ev(page, `relayWaYear('[12/25, 9:00 am] A: x', '2027-01-03')`)).toBe('25/12/2026, 9:00 am - A: x');
    expect(await ev(page, `relayWaYear('[note] RING: 20', '2027-01-03')`)).toBe('[note] RING: 20');
    const st = await ev(page, `(function(){ var p = parseStockMessage(${JSON.stringify(`[${D.dm}, 10:05 am] Supervisor: ${D.dmy}/ CHEMICAL STOCK\n1) ACID 60 LTR`)}); return [p.sentBy, p.sentOn, p.lines.length]; })()`);
    expect(st).toEqual(['Supervisor', D.iso, 1]);
    // Pasted into Messages, they are three messages.
    expect(await ev(page, `(function(){ msgIngest(relaySplit(${JSON.stringify(chat)}), 'paste'); return S.messages.map(function(m) { return m.kind; }).sort(); })()`)).toEqual(['in', 'pickling', 'pickling']);
  });

  test('a roll’s line about the next day is a note, never a slot heading; a gauge written with + is read and said', async ({ page }) => {
    await load(page);
    const roll = `${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\n2) BRAVO\nNEXT DAY A SHIFT & GENERAL SHIFT\n3) CHARLIE`;
    const r = await ev(page, `(function(){ var r = parseRelayRoll(${JSON.stringify(roll)}, relayRoster({}), ${JSON.stringify(D.iso)}, { sentAt: 700 });
      var d = r.days[${JSON.stringify(D.iso)}];
      return { note: r.lines.filter(function(l) { return /NEXT DAY/.test(l.raw || ''); }).map(function(l) { return [l.role, l.read]; }),
        slots: [1, 2, 3].map(function(id) { return d.people[id] ? d.people[id].inSlot : null; }), notes: d.notes }; })()`) as any;
    expect(r.note).toEqual([['note', 'A note about the next day']]);
    expect(r.slots).toEqual([360, 360, 360]);
    expect(r.notes).toEqual(['NEXT DAY A SHIFT & GENERAL SHIFT']);
    const g = await ev(page, `parseProdPaste(${JSON.stringify(`${D.dmy}, 8:19 am - Pickler: NOVA CLAMPS\nRING 52+10×64(20+5)--140 NOS\nBOLT (100+50)--150 NOS\nPICKLING TIME 8:00AM`)}, prodCtx())[0].read.items.map(function(i) { return [i.part, i.gauge, i.qty, i.issues.map(function(x) { return x.code; })]; })`);
    expect(g).toEqual([['RING 52+10X64(20X5)', '20X5', 140, ['gaugeplus']], ['BOLT (100+50)', '', 150, []]]);
  });
});
