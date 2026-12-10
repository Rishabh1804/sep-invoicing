import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, switchTab, todayIso, type SepState } from './fixtures';

// P297: the app had grown slow on the owner's book (9 Dec 2026: "it takes a while to load and the change between the tabs
// slow + home page takes a while to load"). The to-do list was worked out again at every move between screens (the screens'
// red counts ask for it) and seven times as the app started; half of each run was "pickled with no open challan", which
// scanned every challan of the book for every pickled load. The list is now shared by the parts of one piece of work (a
// screen's draw and its counts) and worked out again for the next, and the rule reads the challan lines indexed once.
// Both must still follow a save at once.

const CLIENTS = [{ id: 11, name: 'NOVA CLAMPS PVT. LTD.', billingMode: 'piece', gstType: 'intra', gstin: '', address: '' }];
const g = (page: Page, expr: string) => page.evaluate(e => (0, eval)(e), expr);
const iso = (k: number) => { const d = new Date(todayIso() + 'T00:00:00'); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/* The day n working days (Sundays out) before today, the way the rules count. */
function wdBack(n: number) {
  for (let j = 1; j < 30; j++) {
    let c = 0;
    for (let k = -j + 1; k <= 0; k++) if (new Date(iso(k) + 'T00:00:00').getDay() !== 0) c++;
    if (c === n) return iso(-j);
  }
  throw new Error('no day');
}
/* A challan of the part, open, dated after the load: no challan of the part was open on the load's day. */
const laterChallan = (date: string) => ({ id: 'C1', challanNo: 'C1', challanDate: date, clientId: 11, clientName: CLIENTS[0].name, receivedDate: date, createdAt: 1,
  items: [{ id: 'C1-0', partNumber: 'CLAMP 165X83 (40X6)', desc: 'CLAMP 165X83 (40X6)', hsn: '998873', unit: 'NOS', qty: 500, rate: 1, amount: 500, nosQty: 500, invoiced: false, invoiceId: null }] });
const pickled = (date: string) => ({ id: 'E1', kind: 'pickled', date, time: '10:00', clientId: 11, part: 'CLAMP 165X83', gauge: '40X6', qty: 200, unit: 'NOS', at: 1, src: 'paste', basis: 'pickling' });

async function load(page: Page) {
  const day = wdBack(2);
  await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, incomingMaterial: [laterChallan(todayIso())],
    production: { entries: [pickled(day)], pastes: [], photos: [], imports: [], learn: { clients: {}, parts: {} } } } as SepState);
}
const raised = (page: Page) => g(page, `todoAppAll().filter(function(t){ return t.rule === 'prodPickledNoChallan'; }).map(function(t){ return t.key; })`);

test.describe('P297: the to-do list worked out once a piece of work', () => {
  test("Home's draw works the list out once, however many of its parts ask; the next draw works it out again", async ({ page }) => {
    await load(page);
    expect(await raised(page)).toEqual(['prodPickledNoChallan:11']);
    // Count the rule's runs from here on.
    await g(page, `(function(){ window.__runs = 0; var f = TODO_RULE_FNS.prodPickledNoChallan;
      TODO_RULE_FNS.prodPickledNoChallan = function(){ window.__runs++; return f.apply(this, arguments); }; })()`);
    expect(await g(page, `(function(){ renderHome(); return window.__runs; })()`)).toBe(1);
    // A rule that reads more than the book (here, swapped out) is read again by the next piece of work.
    await g(page, `TODO_RULE_FNS.prodPickledNoChallan = function(){ return []; }`);
    expect(await raised(page)).toEqual([]);
  });

  test('a save is read at once: the challan dated back in place clears the load, forward again raises it', async ({ page }) => {
    await load(page);
    expect(await raised(page)).toEqual(['prodPickledNoChallan:11']);
    expect(await g(page, `todoApp(['prodPickledNoChallan']).length`)).toBe(1);
    // The challan changed in place, not a challan added: only the save says the book moved.
    await g(page, `(function(){ S.incomingMaterial[0].challanDate = '${iso(-25)}'; saveState(); })()`);
    expect(await raised(page)).toEqual([]);
    expect(await g(page, `todoApp(['prodPickledNoChallan']).length`)).toBe(0);
    await g(page, `(function(){ S.incomingMaterial[0].challanDate = '${todayIso()}'; saveState(); })()`);
    expect(await raised(page)).toEqual(['prodPickledNoChallan:11']);
  });
});
