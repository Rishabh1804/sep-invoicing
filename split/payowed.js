/* ===== OWED TO A HAND: an amount the shop owes, put to a pay period =====
   Owner, 10 Dec 2026, of a monthly hand paid short in October by a slip made by hand: "had [an amount] due to be paid from us and that
   needs to be added. His total pay was bonus + oct pay but he was paid [that] less due to a manual error". Pay knew earnings and
   payments, and a balance carried only where a month's earnings and its payment were both on record: a bonus is in neither, so
   the short payment could not show anywhere.

   - **A record of its own** (`S.payOwed: [{id, staffId, date, forMonth, amount, reason, at, by, voidedAt?, voidReason?, voidBy?}]`),
     never a kind of payment: every reader of `S.staffPayments` counts what is not an advance as money paid.
   - **It is put to a period**: `date` is the first day of the hand's period it is added to (the month for a monthly hand, the pay
     week for a weekly one), and Pay's own period row adds it to what is due there (`payPeriodRow`'s `owed`). So the due, the slip,
     the hand's history and the balance carried all read it from one place: left unpaid, it carries as any balance does.
   - **What it is for** (`forMonth`, optional) and **why** (`reason`, required) are said wherever it is: Pay's row, the slip.
   - **Voided with a reason, never deleted** (the voids permission); recording one is a payment's door (`payments`). */

function payOwedList() {
  if (!Array.isArray(S.payOwed)) S.payOwed = [];
  return S.payOwed;
}
/* What is owed to a hand in one of their periods: the entries put to a day in it, voided ones left out. */
function payOwedFor(w, from, to) {
  if (!w) return [];
  var id = String(w.id);
  return payOwedList().filter(function(o) { return !o.voidedAt && String(o.staffId) === id && o.date >= from && o.date <= to; });
}
function payOwedSum(list) { return gstRound((list || []).reduce(function(s, o) { return s + (Number(o.amount) || 0); }, 0)); }
/* "Owed from October 2026": what the entry is for, in the words a slip and Pay's row use. */
function payOwedLabel(o) {
  return 'Owed' + (o && /^\d{4}-\d{2}$/.test(o.forMonth || '') ? ' from ' + _monthLabel(o.forMonth) : '');
}

/* ---------- Recording one: the hand, how much, what it is for, why ---------- */
var _payOwedWs = null;   // the pay week on screen when the dialog opened: the hand's period it is put to is read off it
function payOwedOpen() {
  if (!grdGate('payments', 'record an amount owed', payOwedOpen)) return;   // P1 (guard.js)
  var ws = _attWeekStart || attWeekStartOf(localDateStr()), d = payDue(ws);
  _payOwedWs = ws;
  var f = function(id, label, control) { return '<div class="inv-field"><label class="inv-field-label" for="' + id + '">' + label + '</label>' + control + '</div>'; };
  var months = typeof psMonths === 'function' ? psMonths() : [];
  var monthName = _monthLabel(d.mFrom.slice(0, 7));
  dialogOpen('<div class="inv-dialog" role="dialog" aria-modal="true" aria-labelledby="payOwedTitle" data-pay-owed-dialog>' + dialogHeadHtml('<span id="payOwedTitle">Record an amount owed</span>') +
    '<div class="inv-panel-body"><p class="inv-note">Money the shop owes a hand that no wage line holds: paid short by mistake, a bonus not yet paid. It is added to what is due ' +
      'for a monthly hand in ' + escHtml(monthName) + ', for a weekly hand in week ' + attPayWeekNumber(ws) + ', and carries until it is paid.</p>' +
    f('payOwedWorker', 'Worker', '<select class="inv-select" id="payOwedWorker"><option value="">Select&hellip;</option>' +
      d.rows.map(function(r) { return '<option value="' + escHtml(String(r.w.id)) + '">' + escHtml(r.w.name) + '</option>'; }).join('') + '</select>') +
    '<div class="inv-fields">' + f('payOwedAmount', 'Amount', '<input class="inv-input inv-input-num" id="payOwedAmount" type="number" step="0.01" min="0" inputmode="decimal">') +
    f('payOwedFor', 'Owed from', '<select class="inv-select" id="payOwedFor"><option value="">No particular month</option>' +
      months.map(function(m) { return '<option value="' + m + '">' + escHtml(_monthLabel(m)) + '</option>'; }).join('') + '</select>') + '</div>' +
    f('payOwedReason', 'Why is it owed?', '<input class="inv-input" id="payOwedReason" placeholder="e.g. paid short with the bonus">') + '</div>' +
    '<div class="inv-dialog-foot"><button class="inv-btn inv-btn-secondary" data-action="invCloseOverlay">Cancel</button>' +
      '<button class="inv-btn inv-btn-primary" data-action="invPayOwedSave">Add to what is due</button></div></div>', { dismiss: true });
}
function payOwedSave() {
  var val = function(id) { return String((document.getElementById(id) || {}).value || '').trim(); };
  var w = staffById(val('payOwedWorker')), amount = gstRound(parseFloat(val('payOwedAmount')) || 0), reason = val('payOwedReason'), forMonth = val('payOwedFor');
  if (!w) { showToast('Pick a worker', 'error'); return; }
  if (!(amount > 0)) { showToast('Enter an amount', 'error'); return; }
  if (!reason) { showToast('Say why it is owed', 'error'); return; }
  if (!grdGate('payments', 'record an amount owed')) return;   // P1 (guard.js)
  var ws = _payOwedWs || _attWeekStart || attWeekStartOf(localDateStr());
  var date = payIsWeekly(w) ? ws : payMonthStart(ws);
  payOwedList().push({ id: 'OWE-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), staffId: w.id, date: date,
    forMonth: /^\d{4}-\d{2}$/.test(forMonth) ? forMonth : '', amount: amount, reason: reason.slice(0, 300), at: Date.now(),
    by: typeof grdUserId === 'function' ? grdUserId() : null });
  closeTopOverlay();
  saveState();
  renderAttendance();
  showToast(formatCurrency(amount) + ' owed to ' + w.name + ', added to ' + (payIsWeekly(w) ? 'week ' + attPayWeekNumber(ws) : _monthLabel(date.slice(0, 7))));
}
async function payOwedVoid(id) {
  var o = payOwedList().find(function(x) { return x.id === id; });
  if (!o || o.voidedAt) return;
  if (!grdOk('voids') && !(await guardAsk('voids', 'void an amount owed'))) return;   // P1 (guard.js)
  var reason = await uiPrompt({ title: 'Void this amount owed', body: 'It is kept on the record, not deleted, and stops counting in what is due.',
    label: 'Why is it void?', okLabel: 'Void', required: true, requiredText: 'A void needs a reason.' });
  if (reason == null || o.voidedAt) return;
  reason = reason.trim();
  if (!reason) { showToast('A void needs a reason', 'error'); return; }
  o.voidedAt = Date.now();
  o.voidReason = reason;
  o.voidBy = typeof grdUserId === 'function' ? grdUserId() : null;
  saveState();
  renderAttendance();
  showToast('Amount owed voided');
}

/* ---------- Pay's list: what is owed in the week and month on screen, each with Void ---------- */
function payOwedListHtml(d) {
  var list = payOwedList().filter(function(o) {
    var w = staffById(o.staffId);
    return payIsWeekly(w) ? o.date >= d.weekStart && o.date <= d.sat : o.date >= d.mFrom && o.date <= d.mTo;
  }).sort(function(a, b) { return (b.at || 0) - (a.at || 0); });
  if (!list.length) return '';
  return '<div class="inv-row-group">Owed to hands in these periods</div>' + list.map(function(o) {
    var w = staffById(o.staffId);
    return _payRow(escHtml(w ? w.name : 'Removed worker'),
      escHtml(payOwedLabel(o)) + '</span><span class="inv-row-meta inv-row-wrap">' + escHtml(o.voidedAt ? 'void: ' + (o.voidReason || '') : o.reason || ''),
      '<span class="inv-num">' + payMoney(Number(o.amount) || 0) + '</span>' +
        (o.voidedAt ? '' : '<button class="inv-btn inv-btn-ghost inv-btn-sm" data-action="invPayOwedVoid" data-id="' + escHtml(o.id) + '">Void</button>'),
      ' data-pay-owed="' + escHtml(o.id) + '"', o.voidedAt ? 'inv-row-muted' : '');
  }).join('');
}

function payOwedAction(action, btn) {
  switch (action) {
    case 'invPayOwedOpen': payOwedOpen(); return true;
    case 'invPayOwedSave': payOwedSave(); return true;
    case 'invPayOwedVoid': payOwedVoid(btn.dataset.id); return true;
  }
  return false;
}
