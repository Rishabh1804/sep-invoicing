/* ===== SHARED RENDER LAYER (Phase 4 — Tier 2) ===== */
/* A quantity as it is held: kilograms are kept to three places (pieces × kg/pc, 151.125 kg), so the third prints
   when there is one. Two places otherwise, as every invoice has always printed. */
function formatQtyHeld(q) {
  var s = formatNum(q, 3);
  return /\.\d\d0$/.test(s) ? formatNum(q, 2) : s;
}

function formatInvoiceData(inv) {
  const addr = inv.clientAddress || {};
  // The company is the book's (Settings → Business → Company): blank on a new book, never a name from the build (P279).
  const co = S.company || {};
  return {
    invoiceNumber: inv.displayNumber || '',
    date: formatDate(inv.date),
    cancelled: inv.status === 'cancelled',
    cancelledAt: inv.cancelledAt ? new Date(inv.cancelledAt).toLocaleDateString('en-IN') : null,
    // Company
    companyName: co.name || '',
    companyAdd1: co.add1 || '',
    companyAdd2: co.add2 || '',
    companyPhone: co.phone || '',
    companyMobile: co.mobile || '',
    companyEmail: co.email || '',
    companyGSTIN: co.gstin || '',
    companyState: co.state || '',
    companyStateCode: co.stateCode || '',
    // Client
    clientName: inv.clientName || '',
    clientAdd1: addr.add1 || '',
    clientAdd2: addr.add2 || '',
    clientAdd3: addr.add3 || '',
    clientGSTIN: inv.clientGSTIN || '',
    clientState: addr.state || '',
    clientStateCode: addr.stateCode || '',
    // Line items (formatted)
    items: (inv.items || []).map(function(item, idx) {
      return {
        sno: idx + 1,
        desc: item.desc || item.partNumber || '',
        partNumber: item.partNumber || '',
        hsn: item.hsn || '998873',
        qty: formatQtyHeld(item.qty),
        unit: item.unit || 'KG',
        rate: formatNum(item.rate),
        amount: formatNum(item.amount),
        nosQtyRaw: item.nosQty || null
      };
    }),
    // Totals
    taxableValue: formatCurrency(inv.taxableValue),
    gstType: inv.gstType || 'intra',
    cgstPer: inv.cgstPer || (inv.gstType === 'intra' ? 9 : 0),
    sgstPer: inv.sgstPer || (inv.gstType === 'intra' ? 9 : 0),
    igstPer: inv.igstPer || (inv.gstType === 'inter' ? 18 : 0),
    cgstAmt: formatCurrency(inv.cgstAmt),
    sgstAmt: formatCurrency(inv.sgstAmt),
    igstAmt: formatCurrency(inv.igstAmt),
    grandTotal: formatCurrency(inv.grandTotal),
    amountInWords: inv.amountInWords || numberToWords(inv.grandTotal || 0),
    // Optional
    challanNo: inv.challanNo || '',
    challanDate: inv.challanDate ? formatDate(inv.challanDate) : '',
    remarks: inv.remarks || '',
    // Bank
    bankDetails: S.bankDetails || ''
  };
}

/* ===== INVOICE PREVIEW/PRINT (Phase 4 — Tier 1) ===== */
function _buildInvoiceCopyHtml(d, inv, copyLabel) {
  var html = '';

  /* The letterhead through the disclaimer is one visual box — the blocks chain
     `border-top: none` onto each other to draw it — so it is wrapped and kept
     whole. Split across a page it opens the box and reads as a second, headless
     invoice. */
  html += '<div class="inv-pi-head-block">';

  // TAX INVOICE heading
  html += '<div class="inv-pi-title">TAX INVOICE</div>';

  // Company header / letterhead
  html += '<div class="inv-pi-header">' +
    '<div class="inv-pi-company">' + escHtml(d.companyName) + '</div>' +
    '<div class="inv-pi-address">' + escHtml(d.companyAdd1);
  if (d.companyAdd2) html += ', ' + escHtml(d.companyAdd2);
  html += '</div>';
  var contacts = [];
  if (d.companyPhone) contacts.push('Phone : ' + escHtml(d.companyPhone));
  if (d.companyMobile) contacts.push('Mobile : ' + escHtml(d.companyMobile));
  if (d.companyEmail) contacts.push('E-Mail : ' + escHtml(d.companyEmail));
  if (contacts.length) html += '<div class="inv-pi-address">' + contacts.join('  ') + '</div>';
  html += '<div class="inv-pi-tagline">SPECIALIST IN : Zinc Plating</div>' +
    '<div class="inv-pi-tagline">Bright Zinc Plating (Approved by TATA MOTORS LTD.)</div></div>';

  // GSTIN / State / State Code row
  html += '<div class="inv-pi-gstin-row">' +
    '<span>GSTIN  ' + escHtml(d.companyGSTIN) + '</span>' +
    '<span>STATE  ' + escHtml(d.companyState) + '</span>' +
    '<span>STATE CODE : ' + escHtml(d.companyStateCode) + '</span></div>';

  // Invoice meta grid
  html += '<table class="inv-pi-info-grid"><tr>' +
    '<td class="inv-pi-lbl">Invoice Number</td><td class="inv-pi-val">' + escHtml(d.invoiceNumber) + '</td>' +
    '<td class="inv-pi-lbl">Inv Dt.</td><td class="inv-pi-val">' + escHtml(d.date) + '</td>' +
    '<td class="inv-pi-lbl">Your Challan. No.</td><td class="inv-pi-val inv-pi-val-wrap">' + escHtml(d.challanNo || '') + '</td>' +
    '<td class="inv-pi-lbl">Your Challan Dt.</td><td class="inv-pi-val">' + escHtml(d.challanDate || '') + '</td></tr>';
  var poNumber = inv.poNumber || '';
  var despatchDate = inv.despatchDate ? formatDate(inv.despatchDate) : '';
  html += '<tr><td class="inv-pi-lbl">Your P.O.No.</td><td class="inv-pi-val inv-pi-val-wrap">' + escHtml(poNumber) + '</td>' +
    '<td class="inv-pi-lbl">Despatch Dt</td><td class="inv-pi-val">' + escHtml(despatchDate) + '</td>' +
    '<td colspan="4"></td></tr></table>';

  // Bill To / Ship To
  html += '<div class="inv-pi-parties">' +
    '<div class="inv-pi-party"><div class="inv-pi-party-title">Bill To</div>' +
    '<div class="inv-pi-party-name">' + escHtml(d.clientName) + '</div>';
  if (d.clientAdd1) html += '<div>' + escHtml(d.clientAdd1) + '</div>';
  if (d.clientAdd2) html += '<div>' + escHtml(d.clientAdd2) + '</div>';
  if (d.clientAdd3) html += '<div>' + escHtml(d.clientAdd3) + '</div>';
  html += '<div class="inv-pi-party-gstin">GSTIN  ' + escHtml(d.clientGSTIN || 'N/A') + '</div>' +
    '<div class="inv-pi-party-state">STATE  <strong>' + escHtml(d.clientState) + '</strong>  State Code  <strong>' + escHtml(d.clientStateCode) + '</strong></div></div>';
  html += '<div class="inv-pi-party"><div class="inv-pi-party-title">Ship To</div>' +
    '<div class="inv-pi-party-name">' + escHtml(d.clientName) + '</div>';
  if (d.clientAdd1) html += '<div>' + escHtml(d.clientAdd1) + '</div>';
  if (d.clientAdd2) html += '<div>' + escHtml(d.clientAdd2) + '</div>';
  if (d.clientAdd3) html += '<div>' + escHtml(d.clientAdd3) + '</div>';
  html += '<div class="inv-pi-party-gstin">GSTIN  ' + escHtml(d.clientGSTIN || 'N/A') + '</div>' +
    '<div class="inv-pi-party-state">STATE  <strong>' + escHtml(d.clientState) + '</strong>  State Code  <strong>' + escHtml(d.clientStateCode) + '</strong></div></div></div>';

  // Disclaimer
  html += '<div class="inv-pi-disclaimer">Please Receive the following Goods after Processing to your entire satisfaction No responsibility after Delivery</div>';

  html += '</div>';

  /* Line items table. Its column headings repeat on every page it spans; which
     invoice and which copy a page belongs to is the frame's header (below). */
  html += '<table class="inv-pi-table"><thead>' +
    '<tr>' +
    '<th>Sl.No.</th><th>Product Description</th><th>Part Number</th><th>HSN/SAC</th><th>Qty</th><th>UOM</th><th>Rate</th><th>Value</th></tr></thead><tbody>';
  d.items.forEach(function(item) {
    var descHtml = escHtml(item.desc);
    var origItem = (inv.items || [])[item.sno - 1];
    if (origItem && origItem.nosQty && origItem.nosQty > 0) {
      descHtml += '<span class="inv-pi-nos-sub">' + escHtml(origItem.nosQty) + ' NOS</span>';
    }
    html += '<tr>' +
      '<td>' + escHtml(item.sno) + '</td>' +
      '<td>' + descHtml + '</td>' +
      '<td>' + escHtml(item.partNumber) + '</td>' +
      '<td>' + escHtml(item.hsn) + '</td>' +
      '<td class="inv-pi-num">' + escHtml(item.qty) + '</td>' +
      '<td>' + escHtml(item.unit) + '</td>' +
      '<td class="inv-pi-num">' + escHtml(item.rate) + '</td>' +
      '<td class="inv-pi-num">' + escHtml(item.amount) + '</td></tr>';
  });
  html += '</tbody></table>';

  /* Totals, bank, signature and declaration are one block. They were four
     siblings, two of which avoided breaking individually — which let a page
     boundary fall between the totals and the signature that attests them. */
  html += '<div class="inv-pi-tail">';

  // Footer: delivery info + totals
  var vehicleNo = inv.transport || '';
  html += '<div class="inv-pi-footer-grid">' +
    '<div class="inv-pi-footer-left">' +
    '<div>Delivery by Tempo / Truck No.  ' + escHtml(vehicleNo) + '</div>' +
    '<div class="inv-pi-words">' + escHtml(d.amountInWords) + '</div></div>' +
    '<div class="inv-pi-footer-right"><table>';
  html += '<tr><td class="inv-pi-total-label">Product Value</td><td class="inv-pi-total-value">' + escHtml(d.taxableValue) + '</td></tr>';
  if (d.gstType === 'intra') {
    html += '<tr><td class="inv-pi-total-label">CGST  ' + d.cgstPer + '.00 %</td><td class="inv-pi-total-value">' + escHtml(d.cgstAmt) + '</td></tr>' +
      '<tr><td class="inv-pi-total-label">SGST  ' + d.sgstPer + '.00 %</td><td class="inv-pi-total-value">' + escHtml(d.sgstAmt) + '</td></tr>';
  } else {
    html += '<tr><td class="inv-pi-total-label">IGST  ' + d.igstPer + '.00 %</td><td class="inv-pi-total-value">' + escHtml(d.igstAmt) + '</td></tr>';
  }
  html += '<tr class="inv-pi-grand"><td class="inv-pi-total-label">Total Amount</td><td class="inv-pi-total-value">' + escHtml(d.grandTotal) + '</td></tr>';
  html += '</table></div></div>';

  // Bank details
  if (d.bankDetails) {
    html += '<div class="inv-pi-bank"><span class="inv-pi-bank-label">Bank Details: </span>' + escHtml(d.bankDetails) + '</div>';
  }

  // Remarks
  if (d.remarks) {
    html += '<div class="inv-pi-bank"><span class="inv-pi-bank-label">Remarks: </span>' + escHtml(d.remarks) + '</div>';
  }

  // Signature block
  html += '<div class="inv-pi-sig-grid">' +
    '<div class="inv-pi-sig-left"><div>NAME</div><div class="inv-pi-sig-bottom inv-pi-sig-label">RECEIVERS SIGNATURE</div></div>' +
    '<div class="inv-pi-sig-mid"><div>RECEIVED QUANTITY FOUND OK AS PER YOUR INVOICE QUANTITY</div><div class="inv-pi-sig-bottom"></div></div>' +
    '<div class="inv-pi-sig-right"><div>E. &amp; O.E</div><div class="inv-pi-sig-company">For ' + escHtml(d.companyName) + '</div><div class="inv-pi-sig-bottom inv-pi-sig-label">Authorised Signatory</div></div></div>';

  // Quality declaration footer
  html += '<div class="inv-pi-declaration">All processed material is inspected before dispatch. Material accepted at the time of delivery shall be deemed to have met quality requirements. Any claim for rework or replating must be accompanied by a written explanation and a delivery challan within 7 days of receipt.</div>';

  html += '</div>';

  return _invoiceFrameHtml(d, copyLabel, html);
}

/* Each copy is one table whose header and footer rows the browser repeats on
   every printed page (owner, 27 Sep 2026: the copy label printed twice on page
   one — at the top and again in a caption row over the line items, which was
   the only way a continuation page said which copy it was).
   - The header carries the invoice number and the copy label, once per page,
     at the top of every page, page one included.
   - The header and footer are also the top and bottom gutters. The page has no
     margin (a margin box is where the browser stamps its own date and title),
     so the gutters used to be padding on the copy, which applies once to the
     whole flow: a continuation page began hard against the paper edge. A band
     in a repeating row is reserved on every page.
   - The copy's content is one cell, so the frame spans every page the copy
     does, including a tail that lands alone on its own page. */
function _invoiceFrameHtml(d, copyLabel, body) {
  return '<table class="inv-pi-frame">' +
    '<thead><tr><th class="inv-pi-frame-head"><div class="inv-pi-copy-label">' +
    '<span class="inv-pi-copy-inv">Invoice ' + escHtml(d.invoiceNumber) + '</span>' +
    '<span>' + escHtml(copyLabel) + '</span></div>' +
    // A cancelled invoice printed clean, the same as a live one. The band is in the repeating header, so every page
    // of every copy carries it.
    (d.cancelled ? '<div class="inv-pi-cancelled">CANCELLED' + (d.cancelledAt ? ' on ' + escHtml(d.cancelledAt) : '') + '</div>' : '') +
    '</th></tr></thead>' +
    '<tfoot><tr><td class="inv-pi-frame-foot"></td></tr></tfoot>' +
    '<tbody><tr><td class="inv-pi-frame-body">' + body + '</td></tr></tbody></table>';
}

/* The three copies of a tax invoice (CGST rule 48): one for each party. The
   third read DUPLICATE FOR TRANSPORTER, the same as the second, until 27 Sep
   2026; the shop keeps it, so it is the supplier's. */
var INVOICE_COPIES = ['ORIGINAL FOR RECIPIENT', 'DUPLICATE FOR TRANSPORTER', 'TRIPLICATE FOR SUPPLIER'];

var _printInvId = null;   // the invoice in the preview; null for any other document
/* What another ID needs to open the document in the preview from the office's queue (owner, 28 Oct 2026, of an Office ID opening a
   pay slip's wages with Print it here: "definitely not acceptable"): the pages its own screen is on, and wages, money, a permission
   (`may`) or the owner where that screen asks them. Every preview says it (printNeed); prtSend keeps it on the job, and the queue
   opens a job only for an ID it fits (prtlight.js prtJobOpens). */
var _printNeed = null;
function printNeed(need) { _printNeed = need || null; }
/* Who issues a document is the book's company (Settings → Business → Company), and a new book starts with it blank: nothing about
   the shop is in the build (owner, 17 Nov 2026). A document that names its issuer (the invoice, the credit note, the certificate,
   the quotation, the statement) is drawn as the book holds it, the blank printing blank, and its preview says so: warn, never
   block. The paper carries no placeholder. Returns whether anything was missing. */
function printIdentityGap(what) {
  var c = (S && S.company) || {}, gap = [];
  if (!String(c.name || '').trim()) gap.push('name');
  if (!String(c.gstin || '').trim()) gap.push('GSTIN');
  if (!gap.length) return false;
  showToast('The company’s ' + gap.join(' and ') + (gap.length > 1 ? ' are' : ' is') + ' not set, so ' + what + ' prints ' + (gap.length > 1 ? 'them' : 'it') +
    ' blank: Settings → Business → Company', 'warning');
  return true;
}
function showPrintPreview(invId) {
  var inv = S.invoices.find(function(i) { return i.id === invId; });
  if (!inv) return;
  _printInvId = invId;
  _printInvIds = null;
  printCopiesShow(false);
  printNeed({ pages: ['pageRegister'] });
  var d = formatInvoiceData(inv);

  var copies = INVOICE_COPIES;
  var fullHtml = '';
  copies.forEach(function(label, ci) {
    fullHtml += '<div class="inv-print-invoice' + (ci < copies.length - 1 ? ' inv-pi-page-break' : '') + '">';
    fullHtml += _buildInvoiceCopyHtml(d, inv, label);
    fullHtml += '</div>';
  });

  document.getElementById('invPrintBody').innerHTML = fullHtml;
  document.getElementById('invPrintView').classList.add('inv-print-view-active');
  document.body.style.overflow = 'hidden';
  printFit();
  printIdentityGap('the invoice');
  // Set page title for PDF filename (Phase 6b)
  document._savedTitle = document.title;
  document.title = (inv.displayNumber || 'Invoice') + ' - ' + (inv.clientName || 'SEP');
}

/* Several invoices in one preview, one print dialog (owner, 7 Dec 2026: the Register's selection bar and "Print all not printed").
   Each invoice is its own copies in order, then the next, by invoice number; which of the three copies print is chosen in the
   preview and applies to every invoice of the batch (the device keeps the choice). A cancelled invoice is left out and the count
   is said. Print marks every Created one Printed, as a single print does (printMarkPrinted). */
var _printInvIds = null;   // the invoices of a bulk preview, in print order; null for any other document
var PRINT_COPIES_KEY = 'sep_inv_print_copies';
function printCopiesChosen() {
  var v = null;
  try { v = JSON.parse(localStorage.getItem(PRINT_COPIES_KEY) || 'null'); } catch (e) { v = null; }
  if (!Array.isArray(v)) return INVOICE_COPIES.map(function(_, i) { return i; });
  v = v.filter(function(i) { return typeof i === 'number' && i >= 0 && i < INVOICE_COPIES.length; }).sort();
  return v.length ? v : INVOICE_COPIES.map(function(_, i) { return i; });
}
function printCopiesShow(on) {
  var slot = document.getElementById('invPrintCopies');
  if (!slot) return;
  if (!on) { slot.innerHTML = ''; slot.classList.add('inv-hidden'); return; }
  var chosen = printCopiesChosen(), words = ['Original', 'Duplicate', 'Triplicate'];
  slot.innerHTML = INVOICE_COPIES.map(function(label, i) {
    var onIt = chosen.indexOf(i) >= 0;
    return '<button class="inv-print-toolbar-btn inv-print-copy" data-action="invPrintCopy" data-copy="' + i + '" aria-pressed="' + onIt +
      '" title="' + escHtml(label) + '">' + words[i] + '</button>';
  }).join('');
  slot.classList.remove('inv-hidden');
}
function printCopyToggle(i) {
  i = parseInt(i, 10);
  if (!_printInvIds || isNaN(i)) return;
  var chosen = printCopiesChosen(), at = chosen.indexOf(i);
  if (at >= 0) {
    if (chosen.length === 1) { showToast('At least one copy prints', 'warning'); return; }
    chosen.splice(at, 1);
  } else chosen.push(i);
  try { localStorage.setItem(PRINT_COPIES_KEY, JSON.stringify(chosen.sort())); } catch (e) { /* the choice holds for this preview only */ }
  _printManyDraw();
  printCopiesShow(true);
}
function _printManyDraw() {
  var chosen = printCopiesChosen(), html = '', n = 0, total = _printInvIds.length * chosen.length;
  _printInvIds.forEach(function(id) {
    var inv = S.invoices.find(function(i) { return i.id === id; });
    if (!inv) return;
    var d = formatInvoiceData(inv);
    chosen.forEach(function(ci) {
      n++;
      html += '<div class="inv-print-invoice' + (n < total ? ' inv-pi-page-break' : '') + '">' + _buildInvoiceCopyHtml(d, inv, INVOICE_COPIES[ci]) + '</div>';
    });
  });
  document.getElementById('invPrintBody').innerHTML = html;
  printFit();
}
function showPrintPreviewMany(invIds) {
  var all = (invIds || []).map(function(id) { return S.invoices.find(function(i) { return i.id === id; }); }).filter(Boolean);
  var live = all.filter(function(inv) { return inv.status !== 'cancelled'; });
  if (!live.length) { showToast(all.length ? 'Cancelled invoices are not printed in a batch' : 'Select the invoices to print', 'warning'); return; }
  live.sort(function(a, b) { return String(a.invoiceNumber || '').localeCompare(String(b.invoiceNumber || ''), undefined, { numeric: true }); });
  _printInvId = null;
  _printInvIds = live.map(function(inv) { return inv.id; });
  printNeed({ pages: ['pageRegister'] });
  document.getElementById('invPrintView').classList.add('inv-print-view-active');
  document.body.style.overflow = 'hidden';
  _printManyDraw();
  printCopiesShow(true);
  printIdentityGap('the invoices');
  var skipped = all.length - live.length;
  if (skipped) showToast(skipped + ' cancelled invoice' + (skipped > 1 ? 's are' : ' is') + ' left out', 'warning');
  document._savedTitle = document.title;
  var first = live[0], last = live[live.length - 1];
  document.title = live.length + ' invoices - ' + (first.displayNumber || '') + (live.length > 1 ? ' to ' + (last.invoiceNumber || '') : '');
}
/* Every Created invoice in the Register's filter (the shortcut beside the selection bar's Print). */
function regPrintNotPrinted() {
  var ids = getFilteredInvoices().filter(function(inv) { return inv.status === 'active' && getInvState(inv) === 'created'; })
    .map(function(inv) { return inv.id; });
  if (!ids.length) { showToast('Every invoice in this view is printed already', 'warning'); return; }
  showPrintPreviewMany(ids);
}

/* Scales the preview's documents to the screen: each is laid out at its paper width (an A4 sheet in mm), so the
   preview shows the page exactly as it prints, and zoom fits the whole sheet in (never above life size). */
function printFit() {
  var view = document.getElementById('invPrintView'), body = document.getElementById('invPrintBody');
  if (!view || !body || !view.classList.contains('inv-print-view-active')) return;
  paperFit(body);
}
/* Paper fitted to the screen (the tab map, TM2f): the children of `host` zoomed to its width, never above life size. The print
   view and a document drawn on a page (a report, the power case) fit the same way; the paper itself is unchanged, and in print
   the zoom is 1 (styles.css). A host not on screen (no width) is left as it was. */
function paperFit(host) {
  if (!host || !host.clientWidth) return;
  host.style.setProperty('--pp-zoom', '1');
  var widest = 0;
  Array.prototype.forEach.call(host.children, function(el) { widest = Math.max(widest, el.getBoundingClientRect().width); });
  var cs = getComputedStyle(host);
  var room = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  host.style.setProperty('--pp-zoom', widest > room && widest > 0 ? String(Math.floor(room / widest * 1000) / 1000) : '1');
}
window.addEventListener('resize', printFit);

/* Print on a Created invoice's preview moves it to Printed, and the screen under the preview shows it at once (the
   row, the pane, Home's recent invoices). The print dialog cannot say whether the paper came out, so a print that
   never came out is put back with Not printed on the invoice (invNotPrinted).
   The mark is a billing change (guard.js): a role that may not make one prints the invoice and leaves its state as it was
   (the QA audit of 2 Oct 2026, QA4-6). No PIN is asked: marking is part of printing an invoice the role opened, and the
   print dialog has to open in the same tap. */
function printMarkPrinted() {
  if (_printInvIds) { _printMarkMany(_printInvIds); return; }
  var inv = _printInvId && S.invoices.find(function(i) { return i.id === _printInvId; });
  if (!inv || inv.status === 'cancelled' || getInvState(inv) !== 'created') return;
  if (typeof grdCan === 'function' && !grdCan('billing')) { showToast('Your ID can’t change invoices: printing leaves it Created', 'warning'); return; }
  invSetState(inv, 'printed');
  saveState();
  invStateShown(inv.id);
}

function _printMarkMany(ids) {
  var due = ids.map(function(id) { return S.invoices.find(function(i) { return i.id === id; }); })
    .filter(function(inv) { return inv && inv.status !== 'cancelled' && getInvState(inv) === 'created'; });
  if (!due.length) return;
  if (typeof grdCan === 'function' && !grdCan('billing')) { showToast('Your ID can’t change invoices: printing leaves them Created', 'warning'); return; }
  due.forEach(function(inv) { invSetState(inv, 'printed'); });
  saveState();
  due.forEach(function(inv) { invStateShown(inv.id); });
}

function closePrintPreview() {
  _printInvId = null;
  _printInvIds = null;
  printCopiesShow(false);
  _printNeed = null;
  if (typeof idcPrintDiscard === 'function') idcPrintDiscard();   // ID card numbers previewed and not printed are not given
  document.getElementById('invPrintView').classList.remove('inv-print-view-active');
  // Closed, the document leaves the page: hidden is not gone, and a preview closed when another ID signs in (guard.js grdAfterUser)
  // must not stay in the page for that ID, a pay slip's wages among it (Castor H-1 on #162). Every preview draws its own again.
  document.getElementById('invPrintBody').innerHTML = '';
  document.body.style.overflow = '';
  // Restore page title
  if (document._savedTitle) { document.title = document._savedTitle; document._savedTitle = null; }
  // A job taken off the office queue to print here asks whether it printed (prtlight.js): if not, it goes back on the queue.
  if (typeof prtHereClosed === 'function') prtHereClosed();
}
/* The preview's own Print: a Created invoice is marked Printed, ID cards take their numbers, and the browser prints. Send to office
   offers it too, when the print station is not on (remoteprint.js prtSend). */
function printPreviewNow() {
  printMarkPrinted();
  if (typeof idcPrintCommit === 'function') idcPrintCommit();
  window.print();
}

