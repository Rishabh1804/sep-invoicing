import { test, expect } from '@playwright/test';
import { emptyState, loadAppWithState, switchTab, todayIso, recentTs, noSeedIM, toolbarMore, SepState } from './fixtures';

// P296 (desktop): the Register's table carries the same bulk print: its selection bar's Print (N), and Print all not printed
// under More. Made-up client and part (HR-10).

function inv(num: number, over: Record<string, unknown> = {}) {
  const n = String(num).padStart(5, '0');
  return { id: 'INV-' + num, invoiceNumber: n, displayNumber: 'SEP/TEST-' + n, date: todayIso(), status: 'active', invoiceState: 'created',
    clientId: 1, clientName: 'DELTA AUTO', clientGSTIN: '', clientAddress: { add1: 'A-1 Test Road', add2: '', add3: '', state: 'JHARKHAND', stateCode: '20' },
    gstType: 'intra', items: [{ partNumber: 'QX1', desc: 'Sample', hsn: '998873', unit: 'KG', qty: 10, rate: 13, amount: 130, nosQty: null }],
    taxableValue: 130, cgstPer: 9, cgstAmt: 11.7, sgstPer: 9, sgstAmt: 11.7, igstPer: 0, igstAmt: 0, grandTotal: 153.4,
    linkedIMIds: [], createdAt: recentTs(), updatedAt: recentTs(), ...over };
}

test('the table’s selection bar and More both print a batch', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const s = emptyState();
  s.incomingMaterial = noSeedIM();
  s.clients = [{ id: 1, name: 'DELTA AUTO', billingMode: 'weight', gstType: 'intra', gstin: '', address: '', isActive: true,
    rates: [{ ratePerKg: 13, ratePerPiece: null, effectiveFrom: '2020-04-01' }], itemRates: [] }] as never;
  s.invoices = [inv(1), inv(2, { invoiceState: 'printed' }), inv(3)];
  s.invNextNum = 99;
  await page.addInitScript(() => {
    localStorage.setItem('sep_inv_view_prefs', JSON.stringify({ clientId: '', month: '', search: '', state: '' }));
    localStorage.setItem('sep_inv_print_copies', '[0]');
  });
  await loadAppWithState(page, s as SepState);
  await switchTab(page, 'pageRegister');
  for (const id of ['INV-2', 'INV-3']) await page.locator(`#regMaster input[data-action="invRegToggleInv"][data-id="${id}"]`).check();
  await page.locator('#regSelBar [data-action="invRegBulkPrint"]').click();
  await expect(page.locator('#invPrintBody .inv-pi-copy-inv')).toHaveText(['Invoice SEP/TEST-00002', 'Invoice SEP/TEST-00003']);
  await page.evaluate(() => (0, eval)('closePrintPreview()'));
  await toolbarMore(page, 'Print all not printed');
  await expect(page.locator('#invPrintBody .inv-pi-copy-inv')).toHaveText(['Invoice SEP/TEST-00001', 'Invoice SEP/TEST-00003']);
});
