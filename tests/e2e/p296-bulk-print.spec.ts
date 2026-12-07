import { test, expect, Page } from '@playwright/test';
import { emptyState, loadAppWithState, switchTab, todayIso, recentTs, noSeedIM, readStoredState, toolbarMore, SepState } from './fixtures';

/*
 * P296: bulk printing of invoices (owner, 7 Dec 2026: "bulk printing option for invoices"). The Register's selection bar
 * prints the ticked invoices in one preview, and the More menu prints every Created invoice in the view. The preview lets
 * the copies be chosen (Original, Duplicate, Triplicate), the same for every invoice of the batch, and remembers the
 * choice. Made-up clients and parts (HR-10).
 */

const g = (page: Page, expr: string) => page.evaluate(x => (0, eval)(x), expr);

const ADDR = { add1: 'A-1 Test Road', add2: 'Adityapur', add3: '', state: 'JHARKHAND', stateCode: '20' };
const KG_CLIENT = { id: 1, name: 'DELTA AUTO', billingMode: 'weight', gstType: 'intra', gstin: '20ABCDE1234F1Z5', address: '', isActive: true,
  rates: [{ ratePerKg: 13, ratePerPiece: null, effectiveFrom: '2020-04-01' }], itemRates: [] };

function inv(num: number, over: Record<string, unknown> = {}) {
  const n = String(num).padStart(5, '0');
  return {
    id: 'INV-' + num, invoiceNumber: n, displayNumber: 'SEP/TEST-' + n, date: todayIso(),
    status: 'active', invoiceState: 'created', dispatchedAt: null, deliveredAt: null, filedAt: null,
    clientId: 1, clientName: 'DELTA AUTO', clientGSTIN: '', clientAddress: ADDR, gstType: 'intra',
    items: [{ partNumber: 'QX1', desc: 'Sample', hsn: '998873', unit: 'KG', qty: 10, rate: 13, amount: 130, nosQty: null }],
    taxableValue: 130, cgstPer: 9, cgstAmt: 11.7, sgstPer: 9, sgstAmt: 11.7, igstPer: 0, igstAmt: 0,
    grandTotal: 153.4, amountInWords: '', challanNo: '', challanDate: '', poNumber: '', poDate: '', despatchDate: '',
    transport: '', remarks: '', linkedIMIds: [], createdAt: recentTs(), updatedAt: recentTs(),
    ...over,
  };
}

function book(invoices: unknown[]): SepState {
  const s = emptyState();
  s.incomingMaterial = noSeedIM();
  s.clients = [KG_CLIENT] as never;
  s.invoices = invoices;
  s.invNextNum = 99;
  return s;
}

async function load(page: Page, state: SepState, copies?: number[]) {
  await page.addInitScript(c => {
    localStorage.setItem('sep_inv_view_prefs', JSON.stringify({ clientId: '', month: '', search: '', state: '' }));
    if (c) localStorage.setItem('sep_inv_print_copies', JSON.stringify(c));
  }, copies || null);
  await loadAppWithState(page, state);
  await switchTab(page, 'pageRegister');
}

/* Each printed copy's head: [invoice number, copy label], in the order they print. */
async function printed(page: Page) {
  return page.locator('#invPrintBody .inv-pi-copy-label').evaluateAll(els => els.map(e =>
    [(e.querySelector('.inv-pi-copy-inv') as HTMLElement).textContent!.replace('Invoice SEP/TEST-', ''), (e.lastElementChild as HTMLElement).textContent]));
}

async function tick(page: Page, ids: string[]) {
  await page.locator('[data-action="invRegToggleSelect"]').first().click();
  for (const id of ids) await page.locator(`input[data-action="invRegToggleInv"][data-id="${id}"]`).first().check();
}

const ALL3 = ['ORIGINAL FOR RECIPIENT', 'DUPLICATE FOR TRANSPORTER', 'TRIPLICATE FOR SUPPLIER'];

test('the selection bar prints the ticked invoices in one preview, in number order, three copies each, and marks them Printed', async ({ page }) => {
  await load(page, book([inv(3), inv(1), inv(2), inv(4)]));
  await tick(page, ['INV-3', 'INV-1']);
  const btn = page.locator('#regSelBar [data-action="invRegBulkPrint"]');
  await expect(btn).toHaveText('Print (2)');
  await btn.click();
  await expect(page.locator('#invPrintView')).toHaveClass(/inv-print-view-active/);
  expect(await printed(page)).toEqual([...ALL3.map(l => ['00001', l]), ...ALL3.map(l => ['00003', l])]);
  // One page break between copies, none after the last.
  await expect(page.locator('#invPrintBody .inv-print-invoice')).toHaveCount(6);
  await expect(page.locator('#invPrintBody .inv-print-invoice.inv-pi-page-break')).toHaveCount(5);
  await expect(page.locator('#invPrintCopies')).toBeVisible();
  await expect(page.locator('#invPrintCopies [data-action="invPrintCopy"][aria-pressed="true"]')).toHaveCount(3);

  await page.evaluate(() => { (window as any).print = () => {}; });
  await page.locator('#invPrintView [data-action="invPrint"]').click();
  const s = await readStoredState(page);
  const st = (id: string) => s.invoices.find((i: any) => i.id === id).invoiceState;
  expect([st('INV-1'), st('INV-3'), st('INV-2'), st('INV-4')]).toEqual(['printed', 'printed', 'created', 'created']);
});

test('the copies are chosen in the preview, redraw at once, are remembered, and the last one cannot be taken off', async ({ page }) => {
  await load(page, book([inv(1), inv(2)]));
  await tick(page, ['INV-1', 'INV-2']);
  await page.locator('#regSelBar [data-action="invRegBulkPrint"]').click();
  await page.locator('#invPrintCopies [data-copy="1"]').click();
  await page.locator('#invPrintCopies [data-copy="2"]').click();
  await expect(page.locator('#invPrintCopies [data-copy="1"]')).toHaveAttribute('aria-pressed', 'false');
  expect(await printed(page)).toEqual([['00001', ALL3[0]], ['00002', ALL3[0]]]);
  // Original is the only copy left: taking it off is refused, and the preview still prints it.
  await page.locator('#invPrintCopies [data-copy="0"]').click();
  await expect(page.locator('#invPrintCopies [data-copy="0"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await printed(page)).toEqual([['00001', ALL3[0]], ['00002', ALL3[0]]]);
  expect(await page.evaluate(() => localStorage.getItem('sep_inv_print_copies'))).toBe('[0]');
  // Closed and opened again, the choice holds.
  await g(page, 'closePrintPreview()');
  await expect(page.locator('#invPrintCopies')).toBeHidden();
  await page.locator('#regSelBar [data-action="invRegBulkPrint"]').click();
  expect(await printed(page)).toEqual([['00001', ALL3[0]], ['00002', ALL3[0]]]);
});

test('a cancelled invoice ticked with the others is left out of the batch', async ({ page }) => {
  await load(page, book([inv(1), inv(2, { status: 'cancelled', invoiceState: 'created' }), inv(3)]), [0]);
  await g(page, `showPrintPreviewMany(['INV-1', 'INV-2', 'INV-3'])`);
  expect(await printed(page)).toEqual([['00001', ALL3[0]], ['00003', ALL3[0]]]);
});

test('Print all not printed takes every Created invoice in the view, and only those', async ({ page }) => {
  await load(page, book([inv(1), inv(2, { invoiceState: 'printed' }), inv(3), inv(4, { invoiceState: 'dispatched', dispatchedAt: recentTs() }),
    inv(5, { status: 'cancelled' })]), [0]);
  await toolbarMore(page, 'Print all not printed');
  await expect(page.locator('#invPrintView')).toHaveClass(/inv-print-view-active/);
  expect(await printed(page)).toEqual([['00001', ALL3[0]], ['00003', ALL3[0]]]);
});

test('a single invoice still prints its three copies, with no copy choice shown', async ({ page }) => {
  await load(page, book([inv(1)]), [0]);
  await g(page, `showPrintPreview('INV-1')`);
  expect(await printed(page)).toEqual(ALL3.map(l => ['00001', l]));
  await expect(page.locator('#invPrintCopies')).toBeHidden();
});
