import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emptyState, loadAppWithState, noSeedIM, readStoredState, switchTab, type SepState } from './fixtures';

// P290: a client not invoiced through the app. Ticked "Not invoiced in the app" on its card, its work is read and counted on the
// floor, and it is never offered for an invoice or a challan. Made-up names (HR-10).
// Made-up names and figures: the repo is public.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);
const CLIENTS = [
  { id: 1, name: 'NOVA CLAMPS PVT. LTD.', gstin: '20ABCDE1234F1Z5', billingMode: 'weight', gstType: 'intra', isActive: true, rates: [], itemRates: [] },
  { id: 2, name: 'KILO TRADERS', gstin: '', billingMode: 'weight', gstType: 'intra', isActive: true, rates: [], itemRates: [], noInvoice: true },
];

test.describe('P290: a client not invoiced through the app', () => {
  test('ticked on its card, said in the list; never offered for an invoice or a challan; read and counted on the floor', async ({ page }) => {
    await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, staff: [], attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
    // Ticked on the card and saved.
    await ev(page, 'openClientEdit(1)');
    await expect(page.locator('#ceditNoInvoice')).not.toBeChecked();
    await page.locator('#ceditNoInvoice').check();
    await page.locator('[data-action="invSaveClient"]').click();
    await expect(page.locator('.inv-scrim-dialog')).toHaveCount(0);
    expect((await readStoredState(page)).clients.find((x: any) => x.id === 1).noInvoice).toBe(true);
    // Unticked, it is a client like any other again.
    await ev(page, 'openClientEdit(1)');
    await page.locator('#ceditNoInvoice').uncheck();
    await page.locator('[data-action="invSaveClient"]').click();
    await expect(page.locator('.inv-scrim-dialog')).toHaveCount(0);
    expect((await readStoredState(page)).clients.find((x: any) => x.id === 1).noInvoice).toBeFalsy();
    // Never offered for an invoice: the client search finds the other, and a form set to it by any road does not save.
    expect(await ev(page, `(function(){ invoiceForm.clientId = 2; return validateInvoiceKeyed().map(function(e){ return e.key + ':' + e.text; }); })()`))
      .toContain('client:This client is set Not invoiced in the app: untick it in its client card to invoice it');
    // An invoice raised before the client was ticked still takes its edit and its reissue.
    expect(await ev(page, `(function(){ invoiceForm.clientId = 2; invoiceForm.editingId = 'INV-OLD'; var a = validateInvoiceKeyed().some(function(e){ return /set Not invoiced/.test(e.text); });
      invoiceForm.editingId = null; invoiceForm.reissue = { displayNumber: 'X/1' }; var b = validateInvoiceKeyed().some(function(e){ return /set Not invoiced/.test(e.text); }); invoiceForm.reissue = null; return [a, b]; })()`)).toEqual([false, false]);
    // Its pickled loads are never "with no open challan", and a challan photo is never read as its.
    expect(await ev(page, `prodLoadNoChallan({ id: 'P1', kind: 'pickled', date: isoAddDays(localDateStr(), -5), clientId: 2, part: 'WASHER', qty: 35, unit: 'KG' })`)).toBe(false);
    expect(await ev(page, `prodLoadNoChallan({ id: 'P2', kind: 'pickled', date: isoAddDays(localDateStr(), -5), clientId: 1, part: 'WASHER', qty: 35, unit: 'KG' })`)).toBe(true);
    expect(await ev(page, `_scanFindClient('KILO TRADERS')`)).toBe(null);
    // Read on the floor: the pickling hand's load is its, asked nothing.
    const m = await ev(page, `parseProdPaste(${JSON.stringify('01/01/2026, 11:42 am - Pickler: KILO TRADERS\nWASHER--35 Kg\nPickling time 11:15 am\nFor VAT A2')}, prodCtx())[0].read.items.map(function(i){ return [i.clientId, i.part, i.qty, i.issues.filter(function(x){ return x.tone === 'red'; }).length]; })`);
    expect(m).toEqual([[2, 'WASHER', 35, 0]]);
  });

  test('the invoice and the challan client searches leave it out; the client list says what it is', async ({ page }) => {
    await loadAppWithState(page, { ...emptyState(), clients: CLIENTS, staff: [], attendance: {}, incomingMaterial: noSeedIM() } as unknown as SepState);
    // The invoice's client search, typed: the client set not invoiced is not offered.
    await switchTab(page, 'pageCreate');
    await page.locator('#invClientSearch').fill('KILO');
    await expect(page.locator('#invClientResults')).not.toContainText('KILO TRADERS');
    await page.locator('#invClientSearch').fill('NOVA');
    await expect(page.locator('#invClientResults')).toContainText('NOVA CLAMPS');
    // The challan's client search, typed: nor here.
    await switchTab(page, 'pageIM');
    await page.locator('[data-action="invShowAddChallan"]').first().click();
    await page.locator('#imChallanClientSearch').fill('KILO');
    await expect(page.locator('[data-action="invSelectChallanClient"]')).toHaveCount(0);
    await page.locator('#imChallanClientSearch').fill('NOVA');
    await expect(page.locator('[data-action="invSelectChallanClient"]')).toHaveCount(1);
    await switchTab(page, 'pageClients');
    await expect(page.locator('#pageClients')).toContainText('Not invoiced');
  });
});
