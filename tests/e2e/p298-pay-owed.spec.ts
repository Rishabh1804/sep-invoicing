import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { answerAsk, emptyState, loadAppWithState, noSeedIM, switchTab, todayIso, type SepState } from './fixtures';

// P298 (owner, 10 Dec 2026): an amount owed to a hand that no wage line holds (a monthly hand paid short by a slip made by hand,
// the bonus with it) is recorded on Pay, put to the hand's period, and added to what is due there: Pay's row, the slip and the
// balance carried all read it, it says what it is for and why, and it is voided with a reason, never deleted.
// Made-up names and figures; dates are built from today.

const ev = (page: Page, js: string) => page.evaluate(src => (0, eval)(src), js);
const isoOf = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
/* The Sunday the pay week before this one opens on. */
function lastWeek(): string {
  const d = new Date(todayIso() + 'T00:00:00');
  d.setDate(d.getDate() - d.getDay() - 7);
  return isoOf(d);
}
function book(): SepState {
  const s: any = emptyState();
  s.incomingMaterial = noSeedIM();
  s.company = Object.assign({}, s.company, { name: 'TEST WORKS' });
  s.staff = [{ id: 1, name: 'Ramu Kumar', comp: 'monthly', dayRate: 480, area: 'vat-a1', onFloor: true, active: true, card: 'SEP-0001' }];
  const ws = lastWeek();
  s.attendance = {};
  for (let i = 1; i <= 6; i++) s.attendance[addDays(ws, i)] = { marks: { 1: { st: 'P', area: 'vat-a1', hours: 8, ot: 0 } }, extra: [] };
  return s;
}
const due = (page: Page, ws: string) => ev(page, `(function() { var r = payDue('${ws}').rows.find(function(x) { return x.w.id === 1; });
  return { due: r.due, earned: r.earned.total, paid: r.paid, carried: r.carried, owed: r.owed, from: r.from }; })()`) as Promise<any>;

test('an amount owed is added to the hand\'s month: Pay\'s row and the slip say it, what it is for and why, and the slip foots', async ({ page }) => {
  await loadAppWithState(page, book());
  const ws = lastWeek();
  await switchTab(page, 'pageStaff');
  await ev(page, `_attView = 'pay'; _attWeekStart = '${ws}'; renderAttendance()`);
  const before = await due(page, ws);
  expect(before.owed).toBe(0);

  const prev = (await ev(page, `payMonthStart(isoAddDays('${before.from}', -1)).slice(0, 7)`)) as string;
  await ev(page, 'payOwedOpen()');
  const dlg = page.locator('[data-pay-owed-dialog]');
  await dlg.locator('#payOwedWorker').selectOption('1');
  await dlg.locator('#payOwedAmount').fill('1234.50');
  await dlg.locator('#payOwedFor').selectOption(prev);
  // A reason is required: without one nothing is saved.
  await dlg.locator('[data-action="invPayOwedSave"]').click();
  await expect(dlg).toBeVisible();
  expect(await ev(page, 'S.payOwed.length')).toBe(0);
  await dlg.locator('#payOwedReason').fill('paid short with the bonus');
  await dlg.locator('[data-action="invPayOwedSave"]').click();
  await expect(dlg).toHaveCount(0);

  const rec: any = await ev(page, 'S.payOwed[0]');
  expect(rec).toMatchObject({ staffId: 1, amount: 1234.5, forMonth: prev, reason: 'paid short with the bonus', date: before.from });
  const after = await due(page, ws);
  expect(after.owed).toBe(1234.5);
  expect(after.due).toBe(Math.round((before.due + 1234.5) * 100) / 100);

  // Pay's row says it, and the list under the due card holds it with Void.
  const monthWords = (await ev(page, `_monthLabel('${prev}')`)) as string;
  await page.locator('[data-pay-row="1"] summary').click();
  await expect(page.locator('[data-pay-row="1"]')).toContainText('Owed from ' + monthWords);
  await expect(page.locator('[data-pay-row="1"]')).toContainText('paid short with the bonus');
  await expect(page.locator(`[data-pay-owed="${rec.id}"]`)).toContainText('Owed from ' + monthWords);

  // The slip: the line under Earned, and earned and owed less paid, plus what carries, is what is due.
  await page.locator('[data-action="invPsOpen"]').click();
  await page.locator('[data-ps-dialog] [data-action="invPsPrint"]').click();
  const slip = page.locator('#invPrintBody [data-ps-slip="1"]');
  await expect(slip.locator('[data-ps-owed]')).toContainText('Owed from ' + monthWords);
  await expect(slip.locator('[data-ps-owed]')).toContainText('paid short with the bonus');
  const num = async (sel: string) => Number((await slip.locator(sel).textContent())!.replace(/[^\d.]/g, ''));
  expect(await num('[data-ps-gross]')).toBe(after.earned);
  expect(await num('[data-ps-due]')).toBe(after.due);
  expect(Math.round((after.earned + after.owed - after.paid + after.carried) * 100) / 100).toBe(after.due);
  await ev(page, 'closePrintPreview()');

  // Voided with a reason: kept on the record, no longer due.
  await page.locator(`[data-pay-owed="${rec.id}"] [data-action="invPayOwedVoid"]`).click();
  await answerAsk(page, 'ok', 'entered twice');
  const voided: any = await ev(page, 'S.payOwed[0]');
  expect(voided.voidReason).toBe('entered twice');
  expect(voided.voidedAt).toBeTruthy();
  expect((await due(page, ws)).due).toBe(before.due);
});

test('left unpaid, an amount owed carries to the next month as any balance does', async ({ page }) => {
  await loadAppWithState(page, book());
  const ws = lastWeek();
  const r: any = await ev(page, `(function() {
    var w = staffById(1), from = payDue('${ws}').mFrom, prev = payMonthStart(isoAddDays(from, -1));
    S.labour.payCarryFrom = prev.slice(0, 7);
    S.payOwed = [{ id: 'OWE-1', staffId: 1, date: prev, forMonth: '', amount: 500, reason: 'a bonus not paid', at: 1 }];
    var before = payCarried(w, from, payLabMemo()).amount;
    S.payOwed[0].voidedAt = 2;
    var voided = payCarried(w, from, payLabMemo()).amount;
    return { before: before, voided: voided };
  })()`);
  expect(r.before).toBe(500);
  expect(r.voided).toBe(0);
});
