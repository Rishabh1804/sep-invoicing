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
      `[${D.dm}, 8:19 am] Pickler: KESTREL\nBOLT--55 kg\nFOR BARREL\nPICKLING TIME 8:00AM`,
      `[${D.dm}, 11:05 am] Supervisor: ${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\n2) BRAVO`,
    ].join('\n');
    const split = await ev(page, `relaySplit(${JSON.stringify(chat)}).map(function(m) { return [m.sentBy, m.sentOn, m.sentAt, m.text.split('\\n')[0]]; })`);
    expect(split).toEqual([['Pickler', D.iso, 492, 'NOVA CLAMPS'], ['Pickler', D.iso, 499, 'KESTREL'], ['Supervisor', D.iso, 665, `${D.dmy}/ IN TIME`]]);
    const prod = await ev(page, `parseProdPaste(${JSON.stringify(chat)}, prodCtx()).map(function(m) { return [m.kind, m.sentOn, m.sentAt, m.read.items.map(function(i) { return [i.clientId, i.part, i.qty, i.time, i.dest || null]; })]; })`);
    expect(prod).toEqual([
      ['pickling', D.iso, 492, [[11, 'RING 52X64(20X5)', 300, '07:45', 'vat-a1']]],
      ['pickling', D.iso, 499, [[13, 'BOLT', 55, '08:00', 'barrel']]],
      ['roll', D.iso, 665, []],
    ]);
    // The year is this one, or the last where that day has not come yet; a day that can only be a month is read month first; a
    // bracket that is no clock is left alone. Stock reads its sender and day from the same line.
    expect(await ev(page, `relayWaYear('[25/12, 9:00 am] A: x', '2027-01-03')`)).toBe('25/12/2026, 9:00 am - A: x');
    expect(await ev(page, `relayWaYear('[02/01, 9:00 am] A: x', '2027-01-03')`)).toBe('02/01/2027, 9:00 am - A: x');
    expect(await ev(page, `relayWaYear('[12/25, 9:00 am] A: x', '2027-01-03')`)).toBe('25/12/2026, 9:00 am - A: x');
    expect(await ev(page, `relayWaYear('[note] RING: 20', '2027-01-03')`)).toBe('[note] RING: 20');
    const st = await ev(page, `(function(){ var p = parseStockMessage(${JSON.stringify(`[${D.dm}, 10:05 am] Supervisor: ${D.dmy}/ CHEMICAL STOCK\n1) ACID 35 LTR`)}); return [p.sentBy, p.sentOn, p.lines.length]; })()`);
    expect(st).toEqual(['Supervisor', D.iso, 1]);
    // Pasted into Messages, they are three messages.
    expect(await ev(page, `(function(){ msgIngest(relaySplit(${JSON.stringify(chat)}), 'paste'); return S.messages.map(function(m) { return m.kind; }).sort(); })()`)).toEqual(['in', 'pickling', 'pickling']);
  });

  test('a year the message writes for its own day is kept, on a device a day or two behind', async ({ page }) => {
    await load(page);
    // A day still ahead of the device's is last year's; not where the message's head dates that day to this year.
    expect(await ev(page, `relayWaYear('[03/12, 11:00 am] A: 03/12/26/ IN TIME', '2026-12-01')`)).toBe('03/12/2026, 11:00 am - A: 03/12/26/ IN TIME');
    expect(await ev(page, `relayWaYear('[03/12, 11:00 am] A: RING--20 NOS', '2026-12-01')`)).toBe('03/12/2025, 11:00 am - A: RING--20 NOS');
    expect(await ev(page, `relayWaYear('[25/12, 9:00 am] A: 25/12/26/ OUT TIME', '2027-01-03')`)).toBe('25/12/2026, 9:00 am - A: 25/12/26/ OUT TIME');
    // A head that writes last year for a day already come (a slip on New Year's Day) leaves the sent day to the device: the roll's
    // own year-slip rule then says it.
    expect(await ev(page, `relayWaYear('[01/01, 9:00 am] A: 01/01/26/ IN TIME', '2027-01-02')`)).toBe('01/01/2027, 9:00 am - A: 01/01/26/ IN TIME');
    // 29 February copied in a year that has none is last year's.
    expect(await ev(page, `relayWaYear('[29/02, 9:00 am] A: x', '2029-03-05')`)).toBe('29/02/2028, 9:00 am - A: x');
  });

  test('a roll’s line about the next day is a note, never a slot heading; names under it are the next day’s, said once', async ({ page }) => {
    await load(page);
    const read = (roll: string) => ev(page, `(function(){ var r = parseRelayRoll(${JSON.stringify(roll)}, relayRoster({}), ${JSON.stringify(D.iso)}, { sentAt: 700 });
      var d = r.days[${JSON.stringify(D.iso)}];
      return { lines: r.lines.map(function(l) { return [String(l.raw || '').trim(), l.role, l.read]; }),
        people: [1, 2, 3].map(function(id) { var p = d.people[id]; return p ? [p.status || (p.absent ? 'A' : 'P'), p.inSlot == null ? null : p.inSlot] : null; }),
        notes: d.notes, extra: d.extra, restOut: d.restOut == null ? null : d.restOut, amber: r.issues.filter(function(x) { return x.tone === 'amber' && /next day/i.test(x.text); }).length }; })()`) as Promise<any>;
    // The line last in the roll, as it was sent: a note; the hands above it keep their slot; nothing said.
    let r = await read(`${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\n2) BRAVO\n3) CHARLIE\nNEXT DAY GENERAL SHIFT ONLY`);
    expect(r.lines.filter((l: any[]) => /NEXT DAY/.test(l[0])).map((l: any[]) => [l[1], l[2]])).toEqual([['note', 'A note about the next day']]);
    expect(r.people.map((p: any[]) => p && p[1])).toEqual([360, 360, 360]);
    expect(r.notes).toEqual(['NEXT DAY GENERAL SHIFT ONLY']);
    expect(r.amber).toBe(0);
    // Names under it, at the roll's foot below the absent list: the next day's. A hand in that morning stays present (he had read
    // absent, with nothing said); a hand named only there is not booked; one amber says so.
    r = await read(`${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\n2) BRAVO\nWEEKLY ABSENT\n1) CHARLIE\nNEXT DAY GENERAL SHIFT ONLY\n1) ALFA\n2) CHARLIE`);
    expect(r.people.map((p: any[]) => p && p[1])).toEqual([360, 360, null]);
    expect(r.lines.slice(-2).map((l: any[]) => [l[1], l[2]])).toEqual([['note', 'Under the next day’s line: not booked for this day'], ['note', 'Under the next day’s line: not booked for this day']]);
    expect(r.amber).toBe(1);
    // The roll's next slot heading ends it: the hands under that heading are this day's.
    r = await read(`${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\nTOMORROW GENERAL SHIFT ONLY\n1) BRAVO\n------8:30 AM------\n1) CHARLIE`);
    expect(r.people.map((p: any[]) => p && p[1])).toEqual([360, null, 510]);
    expect(r.amber).toBe(1);
    // Nothing under it is this day's: an EXTRA books no block (it had been booked to the crew above the line, which is pay), an
    // "all out" sets no out-time, and a line's heading does not end it (the next day's hands by their lines).
    r = await read(`${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\nNEXT DAY GENERAL SHIFT ONLY\n----VAT A 2----\n1) BRAVO\nEXTRA 3 HOURS\nALL OUT 6 PM`);
    expect(r.people.map((p: any[]) => p && p[1])).toEqual([360, null, null]);
    expect(r.extra).toEqual([]);
    expect(r.restOut).toBeNull();
    expect(r.lines.slice(-4).map((l: any[]) => l[1])).toEqual(['note', 'note', 'note', 'note']);
    expect(r.amber).toBe(1);
    // A heading that writes a clock with its night or hold is this roll's own heading, not a note.
    r = await read(`${D.dmy}/ IN TIME\n------6:00 AM------\n1) ALFA\n---NEXT DAY 6:00 AM NIGHT HOLD---\n1) BRAVO`);
    expect(r.lines.filter((l: any[]) => /NEXT DAY/.test(l[0])).map((l: any[]) => l[1])).toEqual(['head']);
    expect(r.amber).toBe(0);
  });

  test('a gauge written with + is read only straight after a size of two figures, and said; any other is said and left; a sum is a sum', async ({ page }) => {
    await load(page);
    const items = (body: string) => ev(page, `parseProdPaste(${JSON.stringify(`${D.dmy}, 8:19 am - Pickler: NOVA CLAMPS\n${body}\nPICKLING TIME 8:00AM`)}, prodCtx())[0].read.items.map(function(i) { return [i.part, i.gauge, i.qty, i.issues.filter(function(x) { return /^gauge/.test(x.code); }).map(function(x) { return [x.code, x.text]; })]; })`) as Promise<any[]>;
    const left = [['gaugeleft', '"(20+5)" is not read as a gauge. If it is the part’s gauge, correct the part to 20×5.']];
    expect(await items('RING 52+10×64(20+5)--140 NOS\nRING 52×64 (20+5)--140 NOS')).toEqual([
      ['RING 52+10X64(20X5)', '20X5', 140, [['gaugeplus', 'The gauge is written (20+5): read as 20×5.']]],
      ['RING 52X64 (20X5)', '20X5', 140, [['gaugeplus', 'The gauge is written (20+5): read as 20×5.']]]]);
    // No size before it: said, never read. A sum with no size before it (the count after it, or three figures) is a sum, not said;
    // after a size a bracket that adds up to the count may still be a small lot's gauge, so it is said. After the count, the same.
    expect(await items('RING(20+5)--140 NOS\nBOLT (120+50)--170 NOS\nBOLT (50+5)--55 NOS\nRING 52×64 (20+5)--25 NOS\nRING 52×64--140 NOS (20+5)')).toEqual([
      ['RING(20+5)', '', 140, left],
      ['BOLT (120+50)', '', 170, []],
      ['BOLT (50+5)', '', 55, []],
      ['RING 52X64 (20+5)', '', 25, left],
      ['RING 52X64', '', 140, left]]);
    // A line that writes its gauge keeps it; a size of three figures and a thread have no gauge bracket to rewrite, spaced or not.
    expect(await items('RING 52×64(20×5)--300 NOS (10+2) REWORK\nPLATE 260×45×4 (20+5)--140 NOS\nPLATE 260 X 45 X 40 (20+5)--140 NOS\nSHAFT M9X1.1X37 (20+5)--140 KG\nSHAFT M11X35 (20+5)--140 KG\nSHAFT M11 X 35(20+5)--140 KG')).toEqual([
      ['RING 52X64(20X5)', '20X5', 300, []],
      ['PLATE 260X45X4 (20+5)', '', 140, left],
      ['PLATE 260 X 45 X 40 (20+5)', '', 140, left],
      ['SHAFT M9X1.1X37 (20+5)', '', 140, left],
      ['SHAFT M11X35 (20+5)', '', 140, left],
      ['SHAFT M11 X 35(20+5)', '', 140, left]]);
  });

  test('Messages’ confirm row says a gauge the reader rewrote, on a production message and on a roll’s work, and neither is ticked unseen', async ({ page }) => {
    await load(page);
    const roll = `${D.dmy}, 9:05 am - Supervisor: ${D.dmy}/ OUT TIME\n------5:00 PM------\n1) ALFA\n2) BRAVO\n-----WORK----\n---VAT A1---\nNOVA CLAMPS RING 52×64(20+5)=120 NOS`;
    await ev(page, `(function(){ msgIngest(relaySplit(${JSON.stringify(`${D.dmy}, 8:19 am - Pickler: NOVA CLAMPS\nRING 52+10×64(20+5)--140 NOS\nFor VAT A1\nPICKLING TIME 8:00AM\n${D.dmy}, 8:40 am - Pickler: NOVA CLAMPS\nRING 52×64(20×5)--90 NOS\nFor VAT A1\nPICKLING TIME 8:30AM\n` + roll)}), 'zip', 'IMP-P291'); saveState(); mcOpen({ importId: 'IMP-P291' }); })()`);
    await expect(page.locator('[data-mc]')).toBeVisible();
    // A day's production is one folded row with one tick for all of it: the day that holds the rewrite opens on its own, and its
    // summary counts what is to check.
    const rows = page.locator('[data-mc-row][data-kind="pickling"]');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('[data-mc-group][data-kind="pickling"] [data-mc-sum]')).toContainText('1 reading to check');
    const slip = rows.filter({ hasText: '140 NOS' }), plain = rows.filter({ hasText: '90 NOS' });
    await expect(slip.locator('[data-mc-amber]')).toHaveText(['The gauge is written (20+5): read as 20×5.']);
    await expect(slip.locator('[data-action="invMsgMcReview"]')).toHaveCount(1);
    await expect(plain.locator('[data-mc-amber]')).toHaveCount(0);
    await expect(plain.locator('[data-action="invMsgMcReview"]')).toHaveCount(0);
    // The work under a roll is saved with the roll: its rewritten gauge is said on the roll's row, and the roll waits for its tick
    // (a roll this sure is ticked from the start otherwise).
    const out = page.locator('[data-mc-row][data-kind="out"]');
    await expect(out).toContainText('Work: 1 load, saved with the roll');
    await expect(out.locator('[data-mc-amber]')).toHaveText(['The gauge is written (20+5): read as 20×5.']);
    // Read as from a sender the sorter is sure of: the roll with the rewrite is not ticked from the start, the same roll written right is.
    const defs = await ev(page, `(function(){ mcConf = function() { return 0.95; };
      var rec = msgStore().filter(function(m) { return /OUT TIME/.test(m.text); })[0], a = mcRead(rec);
      var b = mcRead({ id: 'x', text: rec.text.replace('(20+5)', '(20×5)'), sentOn: rec.sentOn, sentAt: rec.sentAt, sentBy: rec.sentBy, kind: rec.kind });
      return [[a.work, a.ambers.length, a.def], [b.work, b.ambers.length, b.def]]; })()`);
    expect(defs).toEqual([[1, 1, false], [1, 0, true]]);
  });
});
