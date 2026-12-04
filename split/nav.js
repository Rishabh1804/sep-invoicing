/* ===== NAVIGATION: AN ADDRESS FOR EVERY SCREEN, AND ONE TRAIL BACK =====
   UX overhaul 2, step 1 (owner, 28 Sep 2026: "Backspace goes back through the screens visited, with a trail on screen").
   Moving between screens recorded nothing, so the phone's back gesture left the app from anywhere.

   Where the app is (navLoc) is the page, its view tab or sub-view, and the record open in it: the address
   `?tab=pageIM&v=invoiced/2026-08&id=IM-301`, which a launch or a refresh opens (navApply). Every change of place is a
   step in the browser's own history, so the browser's back, Alt+←, the phone's back gesture, Backspace and the top bar's
   arrow all walk one trail. The step is taken AFTER whatever moved the app (navSync, after a click, a change, a key or
   switchTab), so no screen had to learn about it: a place is read off the screen's own state, never announced.

   An open dialog (the Add sheet and search are dialogs) or a print preview is a LAYER: one history entry over the screen,
   so back closes it (a dialog holding typed work asks first, dialogLeaveOk). Closed any other way, its entry is marked
   `skip` and back passes over it. A form with unsaved work (typed on a screen that shows its Save in the action bar) asks
   before back leaves it. Filters, sorts and pagers are not places: they move nothing in the trail. The workspace a place
   is in (workspace.js) is derived from its page: the address does not carry it. */

var NAV_TRAIL_KEY = 'sep_inv_nav_trail';   // this tab's trail, kept across a reload (sessionStorage)
var NAV_TRAIL_SHOWN = 3;                    // earlier steps named in the desktop's top bar
var _navIdx = 0;          // this entry's place in the app's own history
var _navHold = 0;         // while applying a place or asking, nothing is recorded
var _navIgnore = 0;       // a history move the app made itself, to put the trail back
var _navTimer = null;
var _navTrail = [];       // _navTrail[idx] = {loc, page, sub} for a place, null for a layer
var _navBooted = false;
var _navCur = null;       // the entry the app is on, as it stood: a popstate only says where it arrived
var _navMoves = 0;        // every arrival and every new step: a pass-over's fallback fires only if nothing moved since

function navPageOf() {
  var p = document.querySelector('.inv-page-active');
  return p ? p.id : 'pageHome';
}

/* Where the app is: {tab, v, id, d}. v is the view tab or sub-view (a part after '/' is its month or sub-view),
   id the record open in the desktop's pane (a phone opens a record in a dialog, which is a layer), d the day a page shows
   where a day is a place (Floor → Day; today has none). */
function navLoc() {
  var tab = navPageOf(), v = '', id = '', d = '';
  switch (tab) {
    case 'pageIM':
      if (_challanForm) v = 'form';
      else {
        v = _imTab === 'invoiced' ? 'invoiced/' + (imMonthShown() || '') : 'awaiting';
        if (_isDesktop && _imActiveChallanId) id = _imActiveChallanId;
      }
      break;
    case 'pageRegister': if (_isDesktop && _regActiveInvId) id = _regActiveInvId; break;
    case 'pagePipeline': v = _pipeStage || ''; break;
    case 'pageClients':
      v = getItemsSubView();
      if (_isDesktop && v === 'clients' && _clientsActiveId != null) id = String(_clientsActiveId);
      if (v === 'quotes') { if (_qtForm) v = 'quotes/form'; else if (_isDesktop && _qtActiveId) id = _qtActiveId; }
      break;
    case 'pageFinance': v = _finTab; if (_isDesktop && _finTab === 'receipts' && _bankOpen != null) id = String(_bankOpen); break;
    case 'pageStats': v = statsTab() === 'tables' ? 'tables/' + statsTable() : 'board'; break;
    case 'pageProduction':
      // The paste box and its check are one place: back from the check goes where the paste came from.
      // The register photo's check is a place too, its reading included (P270): Back from it had left Production.
      v = _prodTab + (/^(paste|review|teach)$/.test(_prodView) ? '/paste' : _prodView === 'hand' ? '/hand' : /^(photo|reading)$/.test(_prodView) ? '/photo' : '');
      if (_isDesktop && _prodTab === 'entries' && _prodView === 'main' && _prodEntryOpen) id = _prodEntryOpen;
      // Photos: the photo being tagged and the Areas form are places (P270); Back from either had left Production.
      if (_prodTab === 'photos' && _prodView === 'main') { if (_fphOpen) id = _fphOpen; else if (fphNavSub()) v += '/' + fphNavSub(); }
      // Lines: the line on screen is its view (a tap on it opens at its top, as a view tab does), so a reload, Back and a link keep it
      // (P270: a reload on Pickling came back on VAT A1). The first line is the plain address, as before.
      if (_prodTab === 'lines' && _prodView === 'main' && _prodLine !== PROD_LINES[0] && navProdLineOk(_prodLine)) v += '/' + _prodLine;
      break;
    case 'pagePower': v = _powerTab; break;
    case 'pageStaff': v = _attView === 'register' ? 'register/' + aregMonthShown() : _attView; if (_isDesktop && _attView === 'roster' && _attRosterOpen != null) id = String(_attRosterOpen); break;
    case 'pageStock':
      v = _stockView === 'review' ? 'paste' : _stockView;
      if (_stockView === 'item' && _stockItemId) id = _stockItemId;
      break;
    case 'pageHome': v = tdyView(); break;
    case 'pageReports': v = rptNavV(); break;
    case 'pagePlanner': v = plnViewKey(); break;
    case 'pageFloor': d = flrNavD(); break;
    case 'pageFace': d = faceNavD(); if (_faceForm) { v = _faceForm.duty === 'vat' ? 'vat/' + _faceForm.line : _faceForm.duty; if (_faceForm.replaces) id = _faceForm.replaces; } break;
    case 'pageHistory': if (_isDesktop && _historyOpen) id = _historyOpen; break;
    case 'pageKnow': v = kbNavV(); id = kbNavId(); break;
    case 'pageMessages': if (_mvOpen) id = _mvOpen; break;
  }
  return { tab: tab, v: v || '', id: id || '', d: d || '' };
}
/* A line Lines can show: the plating lines and pickling. */
function navProdLineOk(l) { return l === 'pickling' || PROD_LINES.indexOf(l) >= 0; }
function navKey(loc) { return loc ? loc.tab + '|' + (loc.v || '') + '|' + (loc.id || '') + (loc.d ? '|' + loc.d : '') : ''; }
function navUrl(loc) {
  return window.location.pathname + '?tab=' + encodeURIComponent(loc.tab) +
    (loc.v ? '&v=' + encodeURIComponent(loc.v) : '') + (loc.id ? '&id=' + encodeURIComponent(loc.id) : '') + (loc.d ? '&d=' + encodeURIComponent(loc.d) : '');
}
function navLocFromUrl(search) {
  var p;
  try { p = new URLSearchParams(search); } catch (e) { return null; }
  var tab = p.get('tab');
  if (!tab) return null;
  // A place that moved (the redirect table) is followed before the page is checked: a page that is gone still lands.
  var loc = navRedirect({ tab: tab, v: p.get('v') || '', id: p.get('id') || '', d: p.get('d') || '' });
  return isPageId(loc.tab) ? loc : null;
}

/* ---------- Places that moved (docs/TAB_MAP.md §5) ----------
   Every old address still opens where its screen went: a bookmark, a manifest shortcut, the Windows widget's launch, a step of
   the back trail an older build saved, a new window, a link in an article, a task saved naming an old view. One table, one pure
   helper, applied to an address (navLocFromUrl) and to every place applied (navApply), so a saved step lands too. A row is added
   by the step that removes its place, never before: a row naming a screen that still exists would hide it.
   A row: { tab, v: a view's first part, a list of them, or null for any; to: function(loc) → {tab, v, id, d} }. */
var NAV_REDIRECTS = [
  // TM2a: the To-do joined Needs you. A widget's launch (todo=) still works: init.js reads it once the address has landed here.
  { tab: 'pageTodo', v: null, to: function() { return { tab: 'pageHome', v: 'needs' }; } },
  // TM2b: Stats → Overview went to Today → Pulse (Home's board since UI pass 3); Stats → Billing's dispatch cycle to Pipeline, its
  // other cards to Money → GST.
  { tab: 'pageStats', v: 'overview', to: function() { return { tab: 'pageHome', v: 'home' }; } },
  // UI pass 3, U2 (§8d): Pulse folded into Home's dashboard; its questions, its widgets and its cards are widgets on the board.
  { tab: 'pageHome', v: 'pulse', to: function() { return { tab: 'pageHome', v: 'home' }; } },
  { tab: 'pageStats', v: 'billing', to: function() { return { tab: 'pagePipeline', v: '' }; } },
  // UI pass 3, U3 (§18): Stats' three tabs went to two views; each tab's cards are a widget on the Dashboard or a table.
  { tab: 'pageStats', v: 'clients', to: function() { return { tab: 'pageStats', v: 'tables/client' }; } },
  { tab: 'pageStats', v: 'cost', to: function() { return { tab: 'pageStats', v: 'tables/cost' }; } },
  { tab: 'pageStats', v: 'trends', to: function() { return { tab: 'pageStats', v: 'board' }; } },
  // TM2d: the Planner's five kinds of move are one view, Moves, with a switch.
  { tab: 'pagePlanner', v: ['plant', 'tech', 'staff', 'clients', 'finance'], to: function(loc) { return { tab: 'pagePlanner', v: 'moves/' + String(loc.v).split('/')[0] }; } },
  // TM3a: Bills & notes split: its bills are Payments', its credit notes the Invoices' dialog.
  { tab: 'pageFinance', v: 'bills', to: function() { return { tab: 'pageFinance', v: 'payments' }; } },
  // TM4b: People's Overview went: who is on site is Floor → Overview's People card, its charts Attendance's and Pay's.
  { tab: 'pageStaff', v: 'overview', to: function() { return { tab: 'pageFloor', v: '' }; } },
  // TM4c: Production's Overview went: the day is Floor → Overview's Production card. A form opened over it stays open, on Lines.
  { tab: 'pageProduction', v: 'overview', to: function(loc) {
    var sub = String(loc.v || '').split('/')[1];
    return /^(paste|hand)$/.test(sub || '') ? { tab: 'pageProduction', v: 'lines/' + sub } : { tab: 'pageFloor', v: '' };
  } },
  // TM4d: Stock is one screen: its Overview is the list (its charts Spend and prices).
  { tab: 'pageStock', v: 'overview', to: function() { return { tab: 'pageStock', v: 'list' }; } },
  // TM4e: Power's Overview went: the month, its cost and a year at this rate are Cuts' card, and Floor → Overview's Power card.
  { tab: 'pagePower', v: 'overview', to: function() { return { tab: 'pageFloor', v: '' }; } }
];
function navRedirect(loc) {
  if (!loc || !loc.tab) return loc;
  var first = String(loc.v || '').split('/')[0];
  for (var i = 0; i < NAV_REDIRECTS.length; i++) {
    var r = NAV_REDIRECTS[i];
    if (r.tab !== loc.tab) continue;
    if (r.v != null && (Array.isArray(r.v) ? r.v.indexOf(first) < 0 : r.v !== first)) continue;
    var to = r.to(loc) || {};
    return { tab: to.tab || loc.tab, v: to.v || '', id: to.id || '', d: to.d || '' };
  }
  return loc;
}

/* What a place is called: the page, then the view and the record ("Challans", "Invoiced, Aug 2026 · Ch. 301"). */
function _navFind(list, k) { var t = (list || []).find(function(x) { return x[0] === k; }); return t ? t[1] : ''; }
function navLabel(loc) {
  var parts = String(loc.v || '').split('/'), sub = [], rec = '';
  switch (loc.tab) {
    case 'pageIM':
      sub.push(parts[0] === 'form' ? 'New challan' : parts[0] === 'invoiced' ? 'Invoiced, ' + imMonthLabel(parts[1]) : 'Awaiting invoice');
      var im = loc.id && (S.incomingMaterial || []).find(function(m) { return m.id === loc.id; });
      if (im) rec = imChallanLabel(im);
      break;
    case 'pageRegister':
      var inv = loc.id && S.invoices.find(function(i) { return i.id === loc.id; });
      if (inv) rec = 'Invoice ' + String(inv.displayNumber || '').split('/').pop();
      break;
    case 'pagePipeline': sub.push(pipeStageLabel(parts[0])); break;
    case 'pageClients':
      sub.push({ clients: 'Clients', items: 'Parts', performance: 'Performance', quotes: 'Quotations', prospects: 'Prospects' }[parts[0]] || '');
      if (parts[1] === 'form') sub.push('Quotation form');
      var c = loc.id && parts[0] !== 'quotes' && S.clients.find(function(x) { return String(x.id) === loc.id; });
      if (c) rec = c.name;
      var qt = loc.id && parts[0] === 'quotes' && qtFind(loc.id);
      if (qt) rec = qtNumberText(qt);
      break;
    case 'pageFinance':
      sub.push(_navFind(FIN_TABS, parts[0]));
      var fc = loc.id && parts[0] === 'receipts' && S.clients.find(function(x) { return String(x.id) === loc.id; });
      if (fc) rec = fc.name;
      break;
    case 'pageStats': sub.push(_navFind(STATS_TABS, parts[0])); if (parts[0] === 'tables') sub.push(statsTableName(parts[1] || statsTable())); break;
    case 'pageProduction':
      sub.push(_navFind(PROD_TABS, parts[0])); sub.push({ paste: 'Paste message', hand: 'Enter by hand', photo: 'Register photo' }[parts[1]] || '');
      if (parts[0] === 'lines' && navProdLineOk(parts[1])) sub.push(parts[1] === 'pickling' ? 'Pickling' : PROD_LINE_LABEL[parts[1]]);
      if (parts[0] === 'photos') {
        if (parts[1] === 'areas') sub.push('Areas');
        var fp = loc.id && fphData().photos.find(function(x) { return x.id === loc.id; });
        if (fp) { var fa = fphArea(fp.area); rec = (fa ? fa.name : 'Floor photo') + ', ' + fp.time; }
        break;
      }
      var pe = loc.id && prodData().entries.find(function(e) { return e.id === loc.id; });
      if (pe) rec = pe.kind === 'downtime' ? 'Power cut' : prodEntryTitle(pe);
      break;
    case 'pageHome': sub.push(parts[0] === 'needs' ? 'Needs you' : 'Home'); break;
    case 'pagePower': sub.push(_navFind(POWER_TABS, parts[0])); break;
    case 'pageStaff':
      // Attendance's three views are a switch under one tab (the tab map, TM4b): "Attendance · Month, Sep 2026".
      if (attIsPeriod(parts[0])) { sub.push('Attendance'); sub.push(_navFind(ATT_PERIODS, parts[0]) + (parts[0] === 'register' && /^\d{4}-\d{2}$/.test(parts[1] || '') ? ', ' + imMonthLabel(parts[1]) : '')); }
      else sub.push(parts[0] === 'paste' ? 'Paste message' : _navFind(ATT_VIEWS, parts[0]));
      var sw = loc.id && parts[0] === 'roster' && staffById(loc.id);
      if (sw) rec = sw.name;
      break;
    case 'pageStock':
      sub.push({ paste: 'Paste message', manual: 'Enter by hand', reorder: 'Reorder list', check: 'To check', spend: 'Spend and prices' }[parts[0]] || '');
      var it = loc.id && stockItem(loc.id);
      if (it) rec = it.name;
      break;
    case 'pageReports': sub.push(rptNavLabel(loc.v)); break;
    case 'pagePlanner': sub.push(_navFind(PLN_VIEWS, parts[0])); if (parts[0] === 'moves') sub.push(_navFind(PLN_MOVES, parts[1])); break;
    case 'pageFloor': sub.push(flrNavLabel(loc.d)); break;
    case 'pageFace': sub.push(flrNavLabel(loc.d)); if (parts[0] && FACE_FORM_TITLE[parts[0]]) sub.push(loc.id ? 'Correct' : FACE_FORM_TITLE[parts[0]] + (parts[0] === 'vat' && PROD_LINE_LABEL[parts[1]] ? ' · ' + PROD_LINE_LABEL[parts[1]] : '')); break;
    // An event opened in History's pane is named by its time and first words, as History drew it (QA chain, 2 Oct 2026).
    case 'pageHistory': if (loc.id && loc.id === _historyOpen && _historyOpenLabel) rec = _historyOpenLabel; break;
    case 'pageKnow': { var kl = kbNavLabel(loc.v, loc.id); sub = sub.concat(kl.sub); rec = kl.rec; break; }
    case 'pageMessages': if (loc.id && loc.id === _mvOpen && _mvOpenLabel) rec = _mvOpenLabel; break;
  }
  if (rec) sub.push(rec);
  // The page by its name in its workspace (Invoices, People, Money), with the workspace's.
  return { ws: wsLabelOf(loc.tab), page: wsPageName(loc.tab, parts[0]), sub: sub.filter(Boolean).join(' · ') };
}
/* A place named in the top bar: the workspace, then the page, then its view and record. The page is left out where the
   workspace names it already (Money, Today) and where the view repeats it (Clients · Clients). Worked out from the
   address, so a step kept from an older build reads in today's names. */
function navPlaceParts(t) {
  var ws = wsLabelOf(t.loc.tab), page = wsPageName(t.loc.tab, String(t.loc.v || '').split('/')[0]), sub = t.sub || '';
  if (page === ws || sub === page || sub.indexOf(page + ' · ') === 0) page = '';
  return { ws: ws, page: page, sub: sub };
}
/* "Office › Challans · Awaiting invoice"; afterWs: only what follows the workspace's name (the top bar's context). */
function navPlaceText(t, afterWs) {
  var p = navPlaceParts(t), rest = [p.page, p.sub].filter(Boolean).join(' · ');
  if (afterWs) return rest;
  return p.ws ? p.ws + (rest ? ' › ' + rest : '') : rest;
}

/* Puts the app where loc says. Every screen's own setters, then one draw; the record last, once the list exists. */
function navApply(loc) {
  loc = navRedirect(loc);
  _navHold++;
  try {
    var tab = loc && isPageId(loc.tab) ? loc.tab : 'pageHome';
    var parts = String((loc && loc.v) || '').split('/'), id = (loc && loc.id) || '';
    var before = navLoc(), same = tab === before.tab;
    closeOverlay(); closePrintPreview();
    switch (tab) {
      case 'pageIM':
        if (parts[0] !== 'form') {
          if (_challanForm) cancelAddChallan();
          imSetTab(parts[0] === 'invoiced' ? 'invoiced' : 'awaiting', parts[0] === 'invoiced' ? (parts[1] || null) : undefined);
        }
        break;
      // A stage that is no longer there (or none) opens the default as the page is drawn.
      case 'pagePipeline': _pipeStage = pipeStageKey(parts[0]); break;
      case 'pageClients':
        setItemsSubView(/^(clients|items|performance|quotes|prospects)$/.test(parts[0]) ? parts[0] : 'clients');
        // The quotation form is a sub-view: forward into it opens a new one; anywhere else leaves it.
        if (parts[0] === 'quotes' && parts[1] === 'form') { if (!_qtForm) { _qtForm = { q: qtBlank(), termsAuto: true }; _qtForm.q.terms = qtTermsFor(_qtForm.q); } }
        else _qtForm = null;
        break;
      case 'pageFinance':
        finSetTab(parts[0]); _bankEdit = null;
        if (_isDesktop) _bankOpen = parts[0] === 'receipts' && id && S.clients.some(function(c) { return String(c.id) === id; }) ? id : null;
        break;
      case 'pageStats': statsPlace(parts[0] || 'board', parts[1]); break;
      case 'pageProduction':
        // An address of the register photo's check (it came out on 13 Oct 2026) opens the view under it.
        // The photo's check stays where a photo is being read or checked; left (Back), the photo goes with it, as its own way back
        // drops it (a photo left behind made the next one picked wait unread). A reload has none to show: the view under it opens.
        var prodWas = _prodView;
        prodSetTab(parts[0]); _prodView = parts[1] === 'paste' || parts[1] === 'hand' ? parts[1] : 'main';
        if (parts[1] === 'photo' && /^(photo|reading)$/.test(prodWas) && (_prodPhoto || _prodPhotoBusy)) _prodView = prodWas;
        else if (prodWas === 'photo') prodPhotoDrop();
        // Enter by hand is drawn from its own state: opened by an address it is made here, as Stock's is (QA chain, 2 Oct 2026).
        if (_prodView === 'hand' && !_prodHand) _prodHand = prodHandBlank();
        if (_isDesktop) _prodEntryOpen = parts[0] === 'entries' && id && prodData().entries.some(function(e) { return e.id === id; }) ? id : null;
        if (parts[0] === 'photos' && _prodView === 'main') fphNavApply(parts[1], id);
        if (parts[0] === 'lines' && _prodView === 'main') _prodLine = navProdLineOk(parts[1]) ? parts[1] : PROD_LINES[0];
        break;
      case 'pagePower': powerSetTab(parts[0]); break;
      case 'pageStaff':
        _attView = attViewOk(parts[0]) ? parts[0] : 'day';
        if (parts[0] === 'register' && /^\d{4}-\d{2}$/.test(parts[1] || '')) _aregMonth = parts[1];
        if (_isDesktop) _attRosterOpen = parts[0] === 'roster' && id && staffById(id) ? id : null;
        break;
      case 'pageStock':
        var sv = /^(list|item|paste|manual|reorder|check|spend)$/.test(parts[0]) ? parts[0] : 'list';
        if (sv === 'item' && !(id && stockItem(id))) sv = 'list';
        if (sv === 'item') _stockItemId = id;
        // Enter by hand and the reorder list are drawn from their own state: opened by an address it is made here, the
        // way their buttons make it (a reload fell back to Lines and wrote v=list).
        if (sv === 'manual' && !_stockManual) _stockManual = stockManualNew();
        if (sv === 'reorder' && !_stockReorder) _stockReorder = { qty: {} };
        _stockView = sv;
        break;
      case 'pageHome': tdySetView(parts[0]); break;
      case 'pageReports': rptNavApply(loc && loc.v); break;
      case 'pagePlanner': plnSetView(loc && loc.v); break;
      case 'pageFloor': flrSetDay(loc && loc.d); break;
      case 'pageFace': faceSetDay(loc && loc.d); faceFormFromNav(loc && loc.v, id); break;
      case 'pageHistory': if (_isDesktop) _historyOpen = id || null; break;
      case 'pageKnow': kbNavApply(loc && loc.v, id); break;
      // A message by its id, on both layouts (the phone's sub-view, the desktop's pane); one not kept opens the list.
      case 'pageMessages': _mvOpen = id && typeof msgById === 'function' && msgById(id) ? id : null; if (!_mvOpen) _mvEdit = null; break;
    }
    if (!same) switchTab(tab);
    else {
      tabRender(tab, true);
      if (before.v !== ((loc && loc.v) || '')) viewTop();   // another view is a navigation; another record is not
    }
    // The record, now that its list is drawn. Gone since (deleted, filtered away): the pane stays shut.
    if (_isDesktop) {
      if (tab === 'pageRegister') _renderRegDetail(id && S.invoices.some(function(i) { return i.id === id; }) ? id : null);
      if (tab === 'pageIM' && parts[0] !== 'form') {
        var im = id && (S.incomingMaterial || []).find(function(m) { return m.id === id; });
        if (im) imShowChallanTab(im);
        _renderIMDetail(im ? id : null);
      }
      if (tab === 'pageClients' && getItemsSubView() === 'quotes' && !_qtForm) qtShowPane(id && qtFind(id) ? id : null);
      if (tab === 'pageClients' && getItemsSubView() === 'clients') {
        var cid = id !== '' && S.clients.some(function(c) { return String(c.id) === id; }) ? S.clients.find(function(c) { return String(c.id) === id; }).id : null;
        if (cid != null) _renderClientDetail(cid, false); else if (_clientsActiveId != null) closeClientsPane();
      }
    }
    // Forward into a new challan: the form, empty (what was typed there was left behind).
    if (tab === 'pageIM' && parts[0] === 'form' && !_challanForm) showAddChallanForm();
    markSideActive(tab);
  } finally {
    _navHold--;
  }
  var now = navLoc(), st = history.state;
  if (st && st.sep) { history.replaceState(Object.assign({}, st, { loc: now }), '', navUrl(now)); _navCur = history.state; }
  navTrailPut(now);
  navBarDraw();
}

/* ---------- Recording ---------- */
// A board being arranged is a layer too (UI pass 3 §7e): Back and Escape leave it, a swipe does nothing while it is on.
function navLayerOpen() { return !!document.querySelector('.inv-scrim-dialog, .inv-print-view-active, .inv-wboard[data-arranging]'); }
function navState(loc, extra) { return Object.assign({ sep: 1, idx: _navIdx, loc: loc }, extra || {}); }
function navTrailPut(loc) {
  _navTrail.length = _navIdx + 1;
  _navTrail[_navIdx] = loc ? Object.assign({ loc: loc }, navLabel(loc)) : null;
  try { sessionStorage.setItem(NAV_TRAIL_KEY, JSON.stringify(_navTrail)); } catch (e) { /* a convenience only */ }
}
/* Where the screen was scrolled when it was left, so Back (and Forward) come back to the same rows (P270: Back put every screen at its
   top: the redraw a move makes goes there, and the browser's own restoring ran before it). Read at the touch, click or key that moves
   the app, before anything has moved, and kept on the step it left (the trail, so a reload keeps it too). */
var _navLeave = null;
function navLeaveMark() { _navLeave = { idx: _navIdx, y: window.scrollY }; }
['pointerdown', 'touchstart', 'keydown'].forEach(function(t) { document.addEventListener(t, navLeaveMark, { capture: true, passive: true }); });
function navPush(loc, extra) {
  _navMoves++;
  var t = _navTrail[_navIdx];
  if (t && _navLeave && _navLeave.idx === _navIdx) t.y = _navLeave.y;
  _navLeave = null;
  _navIdx++;
  history.pushState(navState(loc, extra), '', navUrl(loc));
  navTrailPut(extra && extra.layer ? null : loc);
}
/* Opens a place as a new step: a workspace tab naming one of a page's own views (Home → Needs you). The step is taken first
   and navApply puts the app there, writing onto it where the app arrived. */
function navOpen(loc) {
  if (_navBooted && navKey(loc) !== navKey(navLoc())) navPush(loc);
  navApply(loc);
}

/* Takes the step, if the app moved: a new place is pushed; a layer that opened gets its entry; a layer that shut
   without back marks its entry to be passed over. */
/* A form's own way out (its Back, its Done, a correction saved) goes back to the screen it was opened from. Where that screen is the
   step before, the move is taken as a step back, not a new one: pushed, the form stayed in the history under it, and the phone's back
   (or Backspace, or the bar's arrow) opened it again, empty, and on Power's Enter a cut as Production's plain hand form. */
var _navReturn = false;
function navReturn() { _navReturn = true; }
function navSync() {
  _navTimer = null;
  var ret = _navReturn;
  _navReturn = false;
  // A book another window saved while this one was busy (a dialog open, a form typed) is drawn as soon as it is not:
  // the toast promised it, and nothing drew it before the next screen (the QA sweep, 29 Sep 2026).
  if (_bookRedrawPending && !bookBusy()) { _bookRedrawPending = false; tabRedrawActive(); }
  if (_navHold || _navIgnore || !_navBooted) return;
  var st = history.state, loc = navLoc(), layer = navLayerOpen();
  if (!st || !st.sep) { history.replaceState(navState(loc), '', navUrl(loc)); _navCur = history.state; navTrailPut(loc); navBarDraw(); return; }
  if (st.layer && !layer) history.replaceState(Object.assign({}, st, { layer: false, skip: true }), '', window.location.href);
  _navCur = history.state;
  if (navKey(history.state.loc) !== navKey(loc)) {
    // The step before, over any layer shut on the way (the toolbar's More the form was opened from is one).
    var j = _navIdx - 1;
    while (j > 0 && _navTrail[j] === null) j--;
    var prev = j >= 0 ? _navTrail[j] : null;
    if (ret && !layer && prev && prev.loc && navKey(prev.loc) === navKey(loc)) {
      // The browser goes back onto the step the app is already showing: the arrival is the app's own (popstate, _navIgnore).
      _navIgnore++;
      history.go(j - _navIdx);
      setTimeout(function() { if (_navIgnore) { _navIgnore = 0; navSoon(); } }, 400);
      return;
    }
    navPush(loc);
  }
  if (layer && !history.state.layer) navPush(loc, { layer: true });
  _navCur = history.state;
  navBarDraw();
}
function navSoon() {
  if (_navTimer || !_navBooted) return;
  _navTimer = setTimeout(navSync, 0);
}

/* Leaving a form with unsaved work asks first. A form is a screen showing its Save in the sticky action bar: the challan
   form, Stock's and Production's paste checks and hand entry. Create is not asked for: its
   form stays as typed when the app leaves it, and is there on coming back. */
function navFormDirty() {
  return !!_pageTyped && navPageOf() !== 'pageCreate' && !!document.querySelector('.inv-page-active .inv-actionbar');
}
function navLeaveOk() {
  if (!navFormDirty()) return Promise.resolve(true);
  return uiConfirm({ title: 'Leave without saving?', body: 'What you typed on this screen has not been saved. Stay to finish and save it, or leave it.',
    okLabel: 'Leave', cancelLabel: 'Stay', danger: true }).then(function(ok) { if (ok) _pageTyped = false; return ok; });
}

/* A tap that leaves the screen: the phone bar's workspaces, the sidebar, a workspace or view tab, a sub-view's back button.
   With unsaved work on screen it asks first (owner, 29 Sep 2026: "that's a real bug" — only the browser's Back asked, and
   a tap on another screen dropped a half-typed challan). On Leave the same tap runs again with nothing typed left to lose.
   Caught before events.js sees it (capture), so the screen is never left and then asked about. Add and search open a
   layer over the screen and leave nothing. */
// The top bar's book (knowledge.js) opens another screen too: it had dropped a half-typed challan unasked.
// So do the top bar's History and the brand's mark (Home): both leave the screen.
var NAV_LEAVE_ACTIONS = { invSwitchTab: 1, invWsGo: 1, invStockBack: 1, invProdBack: 1, invProdHandDone: 1, invAttView: 1, invQtBack: 1, invKbHelp: 1,
  invGoHistory: 1, invMsgGo: 1, invGoHome: 1, invGoPulse: 1, invFaceFormDone: 1, invFlowGuide: 1, invPointerGuide: 1,
  invFphClose: 1, invFphList: 1 };   // Photos' way back from a photo being tagged and from Areas (P270)
function navIsLeave(el) {
  // A tab inside a dialog moves within the dialog, not off the screen.
  return !!(el && el.dataset && !el.closest('.inv-scrim-dialog') && (NAV_LEAVE_ACTIONS[el.dataset.action] || el.getAttribute('role') === 'tab'));
}
document.addEventListener('click', function(e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
  if (!navIsLeave(el) || !navFormDirty()) return;
  e.preventDefault();
  e.stopPropagation();
  _navHold++;
  navLeaveOk().then(function(ok) {
    _navHold--;
    if (ok && el.isConnected) el.click();
  });
}, true);

/* Back over a layer: the top one closes, a dialog holding typed work asking first. */
function navCloseLayer() {
  var dialogs = document.querySelectorAll('.inv-scrim-dialog');
  if (dialogs.length) {
    var top = dialogs[dialogs.length - 1];
    // Settings asks in its own words, naming the sections not saved.
    if (top.id === 'settingsScrim') return closeSettings();
    return dialogLeaveOk(top).then(function(ok) { if (ok) dialogCloseScrim(top); });
  }
  if (document.querySelector('.inv-print-view-active')) closePrintPreview();
  else if (document.querySelector('.inv-wboard[data-arranging]') && typeof wdgArrangeDone === 'function') wdgArrangeDone();
  return Promise.resolve();
}

window.addEventListener('popstate', function(e) {
  var st = e.state;
  if (!st || !st.sep || !_navBooted) return;
  _navMoves++;
  var from = _navIdx, dir = st.idx < from ? -1 : 1, left = _navCur, moves = _navMoves;
  _navIdx = st.idx;
  _navCur = st;
  if (_navIgnore) { _navIgnore--; navBarDraw(); return; }
  if (dir < 0 && navLayerOpen()) { navCloseLayer().then(navSoon); return; }
  // Leaving a shut layer's entry for the place it was over: that place is where the app already is, so go on.
  // The entry of a layer that has just shut is one too, though not yet marked (navSync marks it a moment after the layer closes):
  // Back pressed inside that moment was spent leaving it, and the app stayed where it was (P139's last step, red on CI and
  // about one run in three in the sandbox, 4 Dec 2026).
  if (left && (left.skip || (left.layer && !navLayerOpen())) && !st.skip && !st.layer && navKey(st.loc) === navKey(navLoc()) && st.idx > 0) { history.go(dir); return; }
  if (st.skip || st.layer) {
    // A layer already shut: pass over it, the way the move was going. Where there is nothing further that way the browser
    // sends no popstate, and after a moment the app arrives here instead. That fallback fires only if nothing has moved
    // since: it checked the index alone, and a tap within the moment pushed its step onto this very index, so the stale
    // fallback sent the app back to the screen just left (P139 failed on CI and on main, 9 runs in 15 locally; P148).
    history.go(dir);
    setTimeout(function() { if (_navMoves === moves && _navIdx === st.idx) navArrive(st, from); }, 120);
    return;
  }
  navArrive(st, from);
});
function navArrive(st, from) {
  if (navKey(st.loc) === navKey(navLoc())) { navBarDraw(); return; }
  _navHold++;
  var y = _navTrail[st.idx] && _navTrail[st.idx].y;
  navLeaveOk().then(function(ok) {
    if (ok) { _navHold--; navApply(st.loc); if (y > 0) navScrollTo(y); return; }
    // Stay: the browser is put back on the form's entry. Nothing is recorded until it gets there.
    _navHold--;
    _navIgnore++;
    history.go(from - _navIdx);
    setTimeout(function() { _navIgnore = 0; navSoon(); }, 400);
  });
}
/* Back on the rows the screen was left at: now, and once more after the frame where a screen drawn late has its height. */
function navScrollTo(y) {
  window.scrollTo(0, y);
  _navTrail[_navIdx] && (_navTrail[_navIdx].y = y);
  var at = _viewTopAt;
  requestAnimationFrame(function() { if (_viewTopAt === at && window.scrollY < y) window.scrollTo(0, y); });
}
function navCanBack() { return _navIdx > 0; }
function navBack() { if (navCanBack()) history.back(); }
function navGoTo(idx) { if (idx >= 0 && idx < _navIdx) history.go(idx - _navIdx); }

/* ---------- The top bar: the arrow, and on the desktop the trail ---------- */
function navBarDraw() {
  var back = document.getElementById('navBack'), trail = document.getElementById('navTrail');
  if (back) back.hidden = !navCanBack();
  var cur = _navTrail[_navIdx] || (history.state && history.state.loc ? Object.assign({ loc: history.state.loc }, navLabel(history.state.loc)) : null);
  // The workspace is the title and, on the desktop, the page, its view and the record follow it (workspace.js; the
  // phone's bar has no room, and its tab row names the view).
  wsShellDraw();
  if (!trail) return;
  if (!_isDesktop) { trail.innerHTML = ''; return; }
  var steps = [];
  for (var i = _navIdx - 1; i >= 0 && steps.length < NAV_TRAIL_SHOWN; i--) {
    var t = _navTrail[i];
    if (!t) continue;
    // A step an older build saved at a place that has since moved (the redirect table) opens where its screen went: it is
    // named, and checked against the role, there (it read "Stats · Overview" and opened Pulse).
    var moved = navRedirect(t.loc);
    if (navKey(moved) !== navKey(t.loc)) t = Object.assign({ loc: moved }, navLabel(moved));
    // The trail is this window's, and the person at it may have changed (the lock): a step on a screen this role does not
    // open is not shown, and a knowledge article is named as this role reads it (the last person's titles stayed).
    if (typeof grdSees === 'function' && !grdSees(t.loc.tab)) continue;
    if (t.loc.tab === 'pageKnow') t = Object.assign({ loc: t.loc }, navLabel(t.loc));
    var prev = steps.length ? steps[steps.length - 1].t : cur;
    if (prev && navKey(prev.loc) === navKey(t.loc)) continue;
    steps.push({ i: i, t: t });
  }
  // A step names its workspace before its page ("Office › Challans · Awaiting invoice"); one in the same workspace as the
  // step after it names its page on, and one on the same page only its view and record ("Awaiting invoice").
  steps.reverse();
  trail.innerHTML = steps.map(function(s, k) {
    var next = k + 1 < steps.length ? steps[k + 1].t : cur, name = navPlaceText(s.t), sub = navPlaceParts(s.t).sub;
    var onNext = next && next.loc;
    var text = onNext && next.loc.tab === s.t.loc.tab && sub ? sub
      : onNext && wsOf(next.loc.tab) === wsOf(s.t.loc.tab) ? navPlaceText(s.t, true) || name : name;
    return '<button type="button" class="inv-btn-link" data-action="invNavGo" data-to="' + s.i + '" title="' + escHtml(name) + '">' + escHtml(text) + '</button><span aria-hidden="true">›</span>';
  }).join('');
}

/* ---------- Doing ---------- */
function navAction(action, btn) {
  if (action === 'invNavBack') { navBack(); return true; }
  if (action === 'invNavGo') { navGoTo(+btn.dataset.to); return true; }
  return false;
}

// Whatever a click, a change or a key did, the step is taken after it.
document.addEventListener('click', navSoon);
document.addEventListener('change', navSoon);
document.addEventListener('keyup', navSoon);
// A dialog or sheet opened later (after a question was answered, a file read) is a layer too.
new MutationObserver(navSoon).observe(document.body, { childList: true });

/* The user is typing: one rule for every key the app takes for itself (Backspace here; Ctrl K, /, N, C, G, J, K in search.js;
   A in add.js). A text-like field (text, number, date, time, search, tel and the rest), a textarea, a select and anything
   editable keep their keys; a checkbox, a radio, a button, a range, a colour or a file picker, and the page, type nothing
   (P276: Backspace tested the tag, INPUT, so a focused checkbox or radio stopped it going back, while the shortcuts let
   them through). A field in a dialog, or one with its suggestion list open, is a field like any other. */
var NAV_UNTYPED = /^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/i;
function navTyping(t) {
  if (!t || !t.tagName) return false;
  if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  return t.tagName === 'INPUT' && !NAV_UNTYPED.test(t.type || 'text');
}

/* Backspace goes back when no field is typed in (owner, 28 Sep 2026), and from the field the APP focused on arriving at a
   screen (switchTab's step 8: the search on the Register, History, Create) while it is still empty and nobody has typed in
   it or left it since: arriving there, Backspace did nothing (the QA audit of 30 Sep 2026). Once typed in, even emptied
   again, its Backspace is the field's. */
var _navArrivalField = null;
function navArrived() {
  var a = document.activeElement;
  _navArrivalField = a && navTyping(a) && !a.value ? a : null;
}
function navAtArrival(t) { return !!t && t === _navArrivalField && !t.value; }
document.addEventListener('input', function(e) { if (e.target === _navArrivalField) _navArrivalField = null; }, true);
document.addEventListener('focusout', function(e) { if (e.target === _navArrivalField) _navArrivalField = null; }, true);
/* A held Backspace takes one step: its repeats are the field's (emptying it) or nothing, never a run of screens back (a
   field emptied and then left, as a redraw leaves it, put the focus on the page and the repeats walked the trail). Nothing
   during an IME composition. Over a layer it closes the top one, as Escape does (events.js): Back closes a layer, and this
   way the screen behind never moves, whether or not the layer's step is written yet (P276). */
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Backspace' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
  var t = e.target;
  if (navTyping(t) && !navAtArrival(t)) return;
  if (e.isComposing || e.keyCode === 229) return;
  if (e.repeat) { e.preventDefault(); return; }
  if (navLayerOpen()) { e.preventDefault(); navCloseLayer().then(navSoon); return; }
  if (!navCanBack()) return;
  e.preventDefault();
  navBack();
});

/* At the end of boot: this tab's trail back from sessionStorage, the address the app was opened at applied (a view or a
   record; the page itself the tab restore already opened), and the entry written. */
function navBoot(launch) {
  var st = history.state;
  try { var saved = JSON.parse(sessionStorage.getItem(NAV_TRAIL_KEY) || '[]'); if (Array.isArray(saved)) _navTrail = saved; } catch (e) { _navTrail = []; }
  if (st && st.sep && typeof st.idx === 'number') _navIdx = st.idx;
  else { _navIdx = 0; _navTrail = []; }
  _navBooted = true;
  // A reload keeps its address even where another window has since moved the saved tab.
  if (launch && (launch.v || launch.id || launch.d || launch.tab !== navPageOf())) navApply(launch);
  var loc = navLoc();
  history.replaceState(navState(loc), '', navUrl(loc));
  _navCur = history.state;
  navTrailPut(loc);
  navBarDraw();
}
