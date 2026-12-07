/* ===== JUMPS INTO THE REGISTER AND CHALLANS =====
   A jump from another screen (Stats' drill-down, History, the To-do) shows what it names and nothing else: a filter it
   does not set is cleared, and a selection made under the old filters is dropped (a selection must not outlive the
   filter that hid it). The month, the dates and the selection used to stay, so History's link to an invoice from
   another month opened on a Register that did not show it, and a bulk action still reached rows off the screen (the QA
   sweep, 29 Sep 2026). Each shuts every dialog on the way, so one holding typed work asks first (dialogsTypedAsk). */
function regJump(f) {
  if (dialogsTypedAsk(function() { regJump(f); })) return;
  f = f || {};
  regFilter.clientId = f.clientId != null ? String(f.clientId) : '';
  regFilter.search = f.search || '';
  regFilter.state = f.state || '';
  regFilter.month = f.month || '';
  regFilter.dateFrom = f.dateFrom || '';
  regFilter.dateTo = f.dateTo || '';
  saveRegFilter();
  // f.select ticks a batch (a credit-note batch from the To-do); anything else starts with nothing ticked.
  _regSelected = {};
  (f.select || []).forEach(function(id) { _regSelected[id] = true; });
  _regSelectMode = !!(f.select && f.select.length);
  _regToolbarRendered = false;
  _tabDirty.register = true;
  closeOverlay();
  switchTab('pageRegister');
  if (_regSelectMode) _renderRegSelBar();
}
/* A client's challans: the Awaiting tab, only that client, nothing ticked. */
function imJumpClient(clientId) {
  if (dialogsTypedAsk(function() { imJumpClient(clientId); })) return;
  _imFilter.clientId = clientId != null ? String(clientId) : '';
  _imFilter.status = '';
  _imSelected = {};
  imSetTab('awaiting');
  _imToolbarRendered = false;
  closeOverlay();
  switchTab('pageIM');
}
/* One challan: the tab and month it is under, its client, and the row in sight (open in the pane on the desktop). It
   ignored the tab, so a challan already invoiced was looked for under Awaiting, and not found. */
function imJump(im) {
  if (dialogsTypedAsk(function() { imJump(im); })) return;
  _imFilter.clientId = String(im.clientId);
  _imFilter.status = '';
  _imSelected = {};
  imShowChallanTab(im);
  _imToolbarRendered = false;
  closeOverlay();
  switchTab('pageIM');
  if (_isDesktop) _renderIMDetail(im.id);
  uiRevealEl(document.querySelector('.inv-page-active [data-im="' + String(im.id).replace(/["\\]/g, '\\$&') + '"]'));
}

/* ===== EVENT DELEGATION ===== */
// A pressed chip, segment or tile (aria-pressed) is a choice inside the view — a filter, a period, a P/H/A — so it
// re-renders inside keepScroll (state.js), like a pick in a drop-down: the page stays where it was (P79).
document.addEventListener('click', function(e) {
  // The head's × on a dialog holding typed work asks first (dialogLeaveOk, state.js); on Discard the same click
  // runs again with the question answered.
  const x = e.target.closest && e.target.closest('.inv-dialog-close');
  const xScrim = x && x.closest('.inv-scrim-dialog');
  if (xScrim && !xScrim._leaving && dialogTyped(xScrim)) {
    e.preventDefault();
    dialogLeaveOk(xScrim).then(function(ok) {
      if (!ok || !x.isConnected) return;
      xScrim._leaving = true;
      x.click();
      xScrim._leaving = false;
    });
    return;
  }
  const pressed = e.target.closest && e.target.closest('[data-action][aria-pressed]');
  if (pressed) keepScroll(function() { onDocClick(e); }); else onDocClick(e);
});
function onDocClick(e) {
  // Dismiss any open suggestion menu (part or client) when clicking outside its field
  if (!e.target.closest('.inv-combo')) {
    dismissAllAutocomplete();
  }

  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  switch(action) {
    // A workspace tab naming one of a page's own views (Today's) carries data-v (workspace.js).
    case 'invSwitchTab': wsSwitchTab(btn.dataset.tab, btn.dataset.v); break;
    // A guided flow's step opens its guide at the section it names (state.js uiFlowGuideGo).
    case 'invFlowGuide': uiFlowGuideGo(btn.dataset.id, btn.dataset.sec); break;
    case 'invPointerOk': uiPointerClose(); break;
    case 'invPointerGuide': uiPointerClose(); uiFlowGuideGo(btn.dataset.id, btn.dataset.sec); break;
    case 'invCreateNew': createNew(); break;
    case 'invHomeQuick': homeQuick(btn.dataset.go); break;
    // data-sec opens it on one section (the read banner's Import a backup and Pull from GitHub). The banner sits above an
    // open Settings, which is not opened twice.
    case 'invOpenSettings': if (!document.getElementById('settingsScrim')) openSettings(btn.dataset.sec); break;
    // Search (search.js): the top bar's icon, the sidebar's Search · Ctrl K.
    case 'invSearchOpen': searchOpen(); break;
    case 'invCloseOverlay': closeOverlay(); break;
    case 'invCloseConfirm': closeTopOverlay(); break;
    case 'invUiAsk': uiAskAnswer(btn); break;
    case 'invNoticeDismiss': uiNoticeDismiss(); break;
    case 'invEditClient': openClientEdit(parseInt(btn.dataset.id)); break;
    case 'invAddClient': openClientAdd(); break;
    case 'invSaveClient': saveClientEdit(parseInt(btn.dataset.client), btn.dataset.mode); break;
    case 'invAddRate': addClientRate(parseInt(btn.dataset.client)); break;
    case 'invAddPieceRate': addPieceRate(parseInt(btn.dataset.client)); break;
    case 'invRemovePieceRate': removePieceRate(parseInt(btn.dataset.client), parseInt(btn.dataset.idx)); break;
    case 'invFillPieceRates': fillPieceRatesFromHistory(parseInt(btn.dataset.client)); break;
    case 'invAddPieceWeight': addPieceWeight(parseInt(btn.dataset.client)); break;
    case 'invRemovePieceWeight': removePieceWeight(parseInt(btn.dataset.client), parseInt(btn.dataset.idx)); break;
    case 'invFillPieceWeights': fillPieceWeightsFromHistory(parseInt(btn.dataset.client)); break;
    case 'invZeroReason': {
      var zIdx = parseInt(btn.dataset.idx);
      var zLine = invoiceForm.items[zIdx];
      if (!zLine) break;
      zLine.zeroReason = btn.dataset.reason;
      // An operator choosing the reason makes it theirs, not the migration's.
      delete zLine.zeroReasonBackfilled;
      var zBox = document.getElementById('invZeroReason' + zIdx);
      if (zBox) zBox.innerHTML = zeroReasonHtml(zLine, zIdx);
      var zOn = zBox && zBox.querySelector('[data-reason="' + btn.dataset.reason + '"]');
      if (zOn) zOn.focus();
      updateTotalsDisplay();
      break;
    }
    case 'invOverReason':
    case 'invUnitReason': {
      var aIdx = parseInt(btn.dataset.idx), aLine = invoiceForm.items[aIdx];
      if (!aLine) break;
      createAckInit(aLine);
      if (action === 'invOverReason') aLine.overReason = btn.dataset.reason; else aLine.unitReason = btn.dataset.reason;
      refreshImShare();
      var aBox = document.getElementById('invImShare' + aIdx);
      var aOn = aBox && aBox.querySelector('[data-action="' + action + '"][data-reason="' + btn.dataset.reason + '"]');
      if (aOn) aOn.focus();
      updateTotalsDisplay();
      break;
    }
    case 'invFlagReason': {
      var fIdx = parseInt(btn.dataset.idx), fLine = _challanForm && _challanForm.items[fIdx];
      if (!fLine) break;
      fLine.flagReason = btn.dataset.reason;
      var fClient = S.clients.find(function(c) { return c.id === _challanForm.clientId; });
      var fBox = document.getElementById('imFlag' + fIdx);
      if (fBox && fClient) fBox.innerHTML = challanFlagHtml(fClient, fLine, fIdx);
      var fOn = fBox && fBox.querySelector('[data-reason="' + btn.dataset.reason + '"]');
      if (fOn) fOn.focus();
      break;
    }
    case 'invSelectClient': selectClient(parseInt(btn.dataset.id)); break;
    case 'invCreatePickChallan': createPickChallan(btn.dataset.id); break;
    case 'invClearClient': createClearClient(); break;
    case 'invAddLineItem': captureOptionalFields(); addLineItem(); break;
    case 'invRemoveLineItem': removeLineItem(parseInt(btn.dataset.idx)); break;
    case 'invSaveInvoice': saveInvoice(); break;
    case 'invResetForm': initCreateForm(); break;
    case 'invSaveSettingsSec': saveSettingsSection(btn.dataset.sec); break;
    case 'invSettingsGuide': settingsGuide(btn.dataset.id); break;
    case 'invSettingsGroup': settingsShowGroup(btn.dataset.group); break;
    case 'invAppearance': appearancePick(btn.dataset.k, btn.dataset.v); break;
    case 'invCloseSettings': closeSettings(); break;
    case 'invZincDeriveUplift': zincDeriveUplift(); break;
    case 'invCostDeriveBank': costDeriveFromBank(btn.dataset.which); break;
    case 'invShiftReread': shiftRereadFrom(); break;
    case 'invCostUseDerived': costUseDerived(btn.dataset.field, btn.dataset.val); break;
    case 'invZincUseUplift': zincUseUplift(btn.dataset.pct); break;
    case 'invExportData': exportData(); break;
    case 'invExportStored': exportStoredCopy(); break;
    case 'invImportData': importData(); break;
    case 'invCheckUpdate': checkForUpdateManually(); break;
    case 'invRunDiagnostics': runStorageDiagnostics(); break;
    case 'invLicences': settingsLicencesOpen(); break;
    case 'invReloadForUpdate': window.location.reload(); break;
    case 'invDismissUpdate': dismissUpdateBanner(); break;
    case 'invAddPartWeight': addPartWeight(); break;
    case 'invDeletePartWeight': deletePartWeight(btn.dataset.part); break;
    case 'invViewInvoiceDetail': openInvoiceDetail(btn.dataset.id); break;
    case 'invEditInvoice': editInvoice(btn.dataset.id); break;
    case 'invCancelInvoice': cancelInvoice(btn.dataset.id); break;
    case 'invConfirmCancel': confirmCancelInvoice(btn.dataset.id); break;
    case 'invDeleteInvoice': deleteInvoice(btn.dataset.id); break;
    case 'invConfirmDelete': confirmDeleteInvoice(btn.dataset.id); break;
    case 'invConfirmReissue': confirmDeleteInvoice(btn.dataset.id, true); break;
    case 'invExportSales': exportSalesCSV(); break;
    case 'invPrintSalesRegister': showSalesRegisterPreview(); break;
    case 'invExportGstr1': exportGSTR1CSV(); break;
    case 'invSelectPart': selectPartForLine(parseInt(btn.dataset.idx), parseInt(btn.dataset.partId)); break;
    case 'invRegClearRange': regClearRange(); break;
    case 'invRegFilterClear': regFilterClear(btn.dataset.clear); break;
    case 'invRegRange': regRangeOpen(); break;
    case 'invRegSelectAll': toggleRegSelectAll(); break;
    // Staff & attendance
    case 'invAttView': attSetView(btn.dataset.view); markSideActive('pageStaff'); break;
    // Day, Week and Month are Attendance's own views (TM4b): a view opens at its top, as a view tab does, its card first.
    case 'invAttPeriod': attSetView(btn.dataset.view); viewTop(); break;
    case 'invAreaSpan': setAreaSpan(btn.dataset.span); break;
    case 'invAttStep': attStepDay(parseInt(btn.dataset.step, 10)); break;
    case 'invAttToday': attGoToday(); break;
    case 'invAttWeekStep': attStepWeek(parseInt(btn.dataset.step, 10)); break;
    case 'invAttThisWeek': attThisWeek(); break;
    case 'invAttSet': setAttState(parseInt(btn.dataset.id, 10), btn.dataset.st); break;
    // The clerk's sheet against the supervisor's roll: the owner's rulings, a hand at a time (faces.js, F4).
    case 'invAttRollUse': faceAttUseRoll(_attDate, btn.dataset.id); break;
    case 'invAttRollOk': faceAttOk(_attDate, btn.dataset.id); break;
    case 'invAttCycle': cycleAttState(parseInt(btn.dataset.id, 10), btn.dataset.date); break;
    case 'invAttDayAs': attDayAsSet(btn.dataset.v); renderAttendance(); break;
    case 'invAttAllPresent': attAllPresent(); break;
    case 'invAttStepGo': attStepGo(btn.dataset.go); break;
    case 'invPayStepGo': payStepGo(btn.dataset.go); break;
    case 'invPaySnacks': paySnacksSet(btn.dataset.week); break;
    case 'invAttEdit': attEditOpen(btn.dataset.id); break;
    case 'invAttEditClose': _attEditId = null; closeOverlay(); break;
    case 'invAttAddExtra': attAddExtra(); break;
    case 'invAttRemoveExtra': attRemoveExtra(parseInt(btn.dataset.idx, 10)); break;
    case 'invAreaExplain': openAreaExplain(btn.dataset.ex); break;
    case 'invAreaExplainSave': saveAreaExplain(); break;
    case 'invAreaUnexplain': reopenAreaExplain(btn.dataset.key); break;
    case 'invAttBlockArea':
      toggleAttBlockArea(parseInt(btn.dataset.idx, 10), btn.dataset.area);
      renderAttendance();
      break;
    case 'invAttBlockCrew':
      toggleAttBlockCrew(parseInt(btn.dataset.idx, 10), btn.dataset.worker);
      renderAttendance();
      break;
    case 'invAttAddWorker': openWorkerAdd(); break;
    case 'invAttImportRoster': importRoster(); break;
    case 'invAttEditWorker': openWorkerEdit(parseInt(btn.dataset.id, 10)); break;
    case 'invAttRosterOpen': _attRosterOpen = String(_attRosterOpen) === btn.dataset.id ? null : btn.dataset.id; keepScroll(renderAttendance); break;
    case 'invAttRosterClose': _attRosterOpen = null; keepScroll(renderAttendance); break;
    case 'invAttRosterClear': if (btn.dataset.clear === 'area') _attRosterArea = ''; else _attRosterTier = ''; keepScroll(renderAttendance); break;
    case 'invAttRosterFilter': _attRosterFilter = _attRosterFilter === btn.dataset.v ? '' : btn.dataset.v; keepScroll(renderAttendance); break;
    case 'invAttSaveWorker': saveWorker(parseInt(btn.dataset.id, 10), btn.dataset.mode); break;
    case 'invAttDeleteWorker': deleteWorker(parseInt(btn.dataset.id, 10)); break;
    case 'invAttMergeWorker': mergeWorkerInto(parseInt(btn.dataset.id, 10)); break;
    // Credit notes
    case 'invRegCreditNote': openCreditNoteForm(_regSelectedIds()); break;
    case 'invCnSave': saveCreditNote(); break;
    case 'invCnList': renderCreditNoteList(); break;
    case 'invCnPreview': closeOverlay(); showCreditNotePreview(btn.dataset.id); break;
    case 'invCnSetAgainst': e.stopPropagation(); cnSetAgainstInvoice(btn.dataset.id); break;
    case 'invCnPickAgainst': e.stopPropagation(); cnPickAgainst(btn.dataset.id, parseInt(btn.dataset.idx, 10)); break;
    case 'invCnCancel': e.stopPropagation(); cancelCreditNote(btn.dataset.id); break;
    case 'invExportCreditNotes': exportCreditNotesCSV(); break;
    case 'invToggleIM': toggleIMExpand(btn.dataset.id); break;
    case 'invIMTab': if (imSetTab(btn.dataset.tab)) { _imActiveChallanId = null; imRedraw(); viewTop(); } break;
    case 'invIMMonth': imMonthStep(+btn.dataset.step); break;
    case 'invCheckIMItem': toggleIMItem(btn.dataset.itemId); break;
    case 'invCheckIMChallan': toggleIMChallan(btn.dataset.id); break;
    case 'invCreateFromIM': createDiscardOk().then(function(ok) { if (ok) { createInvoiceFromIM(); createMarkBase(); } }); break;
    // Phase 4: Print preview
    case 'invPreviewInvoice': closeOverlay(); showPrintPreview(btn.dataset.id); break;
    case 'invClosePrint': closePrintPreview(); break;
    case 'invAttSheetOpen': attSheetOpen(); break;
    case 'invAttDayDelete': attDeleteDay(_attDate); break;
    case 'invAttSheetPreview': attSheetPreview(); break;
    case 'invStockSheetOpen': stockSheetOpen(); break;
    case 'invStockSheetPreview': stockSheetPreview(); break;
    // The floor's own sheets (F5): Production → More → Print sheets, blank or as entered.
    case 'invFshOpen': fshProdOpen(); break;
    case 'invFshPreview': fshProdPreview(btn.dataset.kind); break;
    // The flow thread (T1–T3): a challan's day it is wanted by; Floor's Turnaround card's door.
    case 'invFlowPrio': flowPriorityOpen(btn.dataset.id); break;
    case 'invFlowPrioSave': flowPrioritySave(); break;
    case 'invFlowPlant': prodSetTab('plant'); _prodView = 'main'; _prodPlantClient = ''; _prodEntryOpen = null; switchTab('pageProduction'); break;
    case 'invPrint': printPreviewNow(); break;
    case 'invPrintCopy': printCopyToggle(btn.dataset.copy); break;
    case 'invRegBulkPrint': showPrintPreviewMany(_regSelectedIds()); break;
    case 'invRegPrintNotPrinted': regPrintNotPrinted(); break;
    // The office printer (remoteprint.js): the preview sent as a job; a waiting job cancelled.
    case 'invPrintRemote': prtSend(); break;
    case 'invPrtCancel': prtCancel(btn.dataset.id).catch(function(e) { showToast(e.message || String(e), 'error'); }); break;
    // The print station's light (prtlight.js): its dialog from the masthead, a waiting job cancelled there, the jobs printed here.
    case 'invPrtLight': prtLightOpen(); break;
    case 'invPrtLightCancel': prtLightCancel(btn.dataset.id); break;
    case 'invPrtHere': prtHereStart(); break;
    case 'invPrtGuide': closeOverlay(); kbOpenArticle('app-printer'); break;
    // Quality certificate — one page per invoice line, single or bulk
    case 'invQualityCert': closeOverlay(); showQualityCertificates([btn.dataset.id]); break;
    case 'invRegQualityCerts': showQualityCertificates(_regSelectedIds()); break;
    // Phase 4: IM Add Challan
    case 'invShowAddChallan': showAddChallanForm(); break;
    case 'invSaveChallan': if (_challanForm) _challanForm._another = false; saveChallan(); break;
    case 'invSaveChallanNext': if (_challanForm) _challanForm._another = true; saveChallan(); break;
    case 'invCancelChallan': cancelAddChallan(); break;
    case 'invAddChallanLine': captureChallanFields(); addChallanLine(); break;
    case 'invRemoveChallanLine': captureChallanFields(); removeChallanLine(parseInt(btn.dataset.idx)); break;
    case 'invSelectChallanClient': selectChallanClient(parseInt(btn.dataset.id)); break;
    case 'invClearChallanClient': if (_challanForm) { captureChallanFields(); _challanForm.clientId = null; renderAddChallanForm(); } break;
    case 'invSelectChallanPart':
      selectChallanPartForLine(parseInt(btn.dataset.idx), parseInt(btn.dataset.partId));
      break;
    // Create a missing part without leaving the line being typed
    case 'invAddItemInline':
      openInlineItemAdd(btn.dataset.kind, parseInt(btn.dataset.idx), btn.dataset.q || '');
      break;
    // Phase 4: IM Delete Challan
    case 'invDeleteChallan': deleteChallan(btn.dataset.id); break;
    // Phase 5: IM Edit Challan
    case 'invEditChallan': editChallan(btn.dataset.id); break;
    case 'invEditChallanGuard': showToast('Cannot edit: ' + btn.dataset.count + ' item' + (parseInt(btn.dataset.count) > 1 ? 's' : '') + ' already invoiced', 'warning'); break;
    // Invoice number ledger
    case 'invShowNumberAudit': showNumberAudit(); break;
    case 'invAccountForNumber': openAccountForNumber(btn.dataset.num, btn.dataset.display); break;
    case 'invSaveGapReason': saveGapReason(); break;
    // IM duplicate guard
    case 'invRunDupeScan': runIMDuplicateScan(); break;
    case 'invIMFilterClear': imFilterClear(btn.dataset.clear); break;
    case 'invDupeSaveAnyway': acceptChallanDuplicates(); break;
    case 'invDupeLocate': imLocateChallan(btn.dataset.id); break;
    case 'invChallanPeek': imChallanPeek(btn.dataset.id); break;
    // Phase 5: Invoice lifecycle states
    case 'invAdvanceState': advanceInvoiceState(btn.dataset.id, btn.dataset.state); break;
    case 'invNotPrinted': invNotPrinted(btn.dataset.id); break;
    case 'invBulkMarkFiled': bulkMarkFiled(); break;
    // Stats' period (UI pass 3, U3): its own, read by its board's widgets (wdgPeriod('stats')); Home reads this month (§25f).
    case 'invStatsPeriod': _statsPeriod = btn.dataset.period; renderStats(); break;
    case 'invStatsTab': statsSetTab(btn.dataset.tab); break;
    // The Tables' switch (a change inside the view: the page stays where it is, P79), a head's sort, the board's foot and the exports (stats.js).
    case 'invStatsTable': statsSetTable(btn.dataset.table); keepScroll(renderStats); break;
    case 'invStatsTables': statsOpen('tables'); break;
    case 'invStatsSort': statsSortBy(btn.dataset.table, btn.dataset.col); break;
    case 'invStatsExportCsv': statsExportCsv(); break;
    case 'invStatsExportXlsx': statsExportXlsx(); break;
    // Client performance sub-view
    case 'invPerfSeries': _cpSeries = btn.dataset.series; renderClientsPage(); break;
    case 'invCpPeriod': _cpPeriod = btn.dataset.p; renderClientsPage(); break;
    case 'invCpScope': _cpScope = btn.dataset.s; renderClientsPage(); break;
    case 'invCpTimeAdd': cpTimeFormOpen(btn.dataset.key || ''); break;
    case 'invCpTimeEdit': cpTimeFormOpen('', btn.dataset.id); break;
    case 'invCpTimeUseMeasured': cpTimeUseMeasured(btn.dataset.id); break;
    case 'invCpTimeCancel': _cpTimeForm = false; renderClientsPage(); break;
    case 'invCpTimeSave': cpTimeSave(); break;
    case 'invCpTimeRemove': cpTimeRemove(btn.dataset.id); break;
    // Phase 7: Client drill-down overlay
    case 'invStatsClientDrill': openClientDrillOverlay(btn.dataset.clientId); break;
    // Phase 7: Flippable card
    case 'invFlipCard': {
      var inner = document.querySelector('.inv-scrim-dialog [data-flip]');
      if (!inner) break;
      var front = inner.querySelector('.inv-flip-front');
      var back = inner.querySelector('.inv-flip-back');
      if (!front || !back) break;
      var showingFront = !front.classList.contains('inv-flip-hidden');
      var outFace = showingFront ? front : back;
      var inFace = showingFront ? back : front;
      outFace.classList.add('inv-flip-out');
      setTimeout(function() {
        outFace.classList.remove('inv-flip-out');
        outFace.classList.add('inv-flip-hidden');
        outFace.classList.remove('inv-flip-visible');
        inFace.classList.remove('inv-flip-hidden');
        inFace.classList.add('inv-flip-visible', 'inv-flip-in');
        setTimeout(function() { inFace.classList.remove('inv-flip-in'); }, FLIP_MS);
      }, FLIP_MS);
      break;
    }
    // Phase 7: Stats actions
    case 'invStatsCreateInvoice': createForClient(btn.dataset.clientId); break;
    case 'invStatsJumpRegister': regJump({ clientId: btn.dataset.clientId }); break;
    case 'invStatsJumpIM': imJumpClient(btn.dataset.clientId); break;
    // Phase 7: History navigation
    case 'invHistoryJumpInvoice': {
      var inv = S.invoices.find(function(i) { return i.id === btn.dataset.id; });
      if (!inv) { showToast('Invoice not found', 'warning'); break; }
      regJump({ search: inv.displayNumber || '' });
      if (_isDesktop) _renderRegDetail(inv.id);
      break;
    }
    case 'invHistoryJumpDay': todoGo({ kind: 'staffDay', date: btn.dataset.id }); break;
    case 'invHistoryJumpChallan': {
      var im = (S.incomingMaterial || []).find(function(c) { return c.id === btn.dataset.id; });
      if (!im) { showToast('Challan not found', 'warning'); break; }
      imJump(im);
      break;
    }
    // Phase 7: History load more
    case 'invHistoryLoadMore': _historyShowCount += UI_MORE_ROWS; renderHistory(); break;
    case 'invHistoryOpen': _historyOpen = _historyOpen === btn.dataset.key ? null : btn.dataset.key; keepScroll(renderHistory); break;
    case 'invHistoryClose': _historyOpen = null; keepScroll(renderHistory); break;
    case 'invHistoryExport': exportHistoryCSV(); break;
    case 'invHistoryRange': historyRangeOpen(); break;
    case 'invHistoryFilterClear': historyFilterClear(btn.dataset.clear); break;
    case 'invToggleClaudeKey': {
      var ckEl = document.getElementById('setClaudeKey');
      if (ckEl) ckEl.type = ckEl.type === 'password' ? 'text' : 'password';
      break;
    }
    case 'invScanChallan': scanChallan(); break;
    case 'invToggleMetalsKey': {
      var mkEl = document.getElementById('setMetalsKey');
      if (mkEl) mkEl.type = mkEl.type === 'password' ? 'text' : 'password';
      break;
    }
    case 'invRefreshZinc': refreshZincRate(); break;
    // GitHub sync
    case 'invGhPush': if (!ghFieldsUnsaved()) ghPushLocked(); break;
    case 'invGhPull': if (!ghFieldsUnsaved()) ghPull(); break;
      case 'invGhReplace': if (!ghFieldsUnsaved()) ghPull({ replace: true }); break;
    case 'invToggleGhToken': {
      var gtEl = document.getElementById('setGhToken');
      if (gtEl) gtEl.type = gtEl.type === 'password' ? 'text' : 'password';
      break;
    }
    // Phase 6: Items Master
    case 'invSwitchSubView': setItemsSubView(btn.dataset.view); renderClientsPage(); markSideActive('pageClients'); break;
    case 'invEditItem': openItemEdit(parseInt(btn.dataset.id)); break;
    case 'invAddItem': openItemAdd(); break;
    case 'invSaveItem': saveItem(parseInt(btn.dataset.id), btn.dataset.mode); break;
    case 'invDeleteItem': deleteItem(parseInt(btn.dataset.id)); break;
    case 'invOpenMergeTool': openMergeTool(); break;
    case 'invMergeGroup': mergeGroup(parseInt(btn.dataset.group)); break;
    case 'invMergeConfirm': confirmMerge(parseInt(btn.dataset.group), parseInt(btn.dataset.primary)); break;
    case 'invMergeCancelPreview': cancelMergePreview(parseInt(btn.dataset.group)); break;
    case 'invOpenWeightEntry': openWeightEntry(); break;
    case 'invOpenPartWeights': openPartWeights(); break;
    case 'invSaveWeights': saveWeights(); break;
    case 'invDeriveWeights': deriveWeightsFromRates(); break;
    case 'invFilterNoWeight':
    case 'invFilterUnused': {
      var want = action === 'invFilterNoWeight' ? 'no-weight' : 'unused';
      regFilter.itemsFilter = getItemsFilter() === want ? 'all' : want;
      saveRegFilter();
      _itemsRendered = 0;
      // Picked in the phone's Filter: one choice, so the dialog shuts on it, and its close draws the page (UI_FILTER_DONE.items).
      var fdlg = btn.closest('[data-tb-filter-dialog]');
      if (fdlg) { dialogCloseScrim(fdlg.closest('.inv-scrim-dialog')); break; }
      renderClientsPage();
      break;
    }
    case 'invItemsFilterClear': itemsFilterClear(btn.dataset.clear); break;
    case 'invSelectAllUnused': selectAllUnused(); break;
    case 'invToggleItemSelect': e.stopPropagation(); toggleItemSelect(parseInt(btn.dataset.id)); break;
    case 'invClearItemSelection': clearItemSelection(); break;
    case 'invBatchDeleteItems': batchDeleteItems(); break;
    // Clients/Items desktop: a row opens the pane; its close button shuts it
    case 'invSelectClientRow': _renderClientDetail(parseInt(btn.dataset.id)); break;
    case 'invSelectItemRow': _renderItemDetail(parseInt(btn.dataset.id)); break;
    case 'invClientsClosePane': closeClientsPane(); break;
    // Phase 6b: Register bulk operations
    case 'invRegToggleSelect': toggleRegSelectMode(); break;
    case 'invRegToggleInv': e.stopPropagation(); toggleRegInv(btn.dataset.id); break;
    case 'invRegBulkState': regBulkSetState(btn.dataset.state); break;
    // Phase 8C: Desktop table interactions
    case 'invSelectRegRow': _renderRegDetail(btn.dataset.id); break;
    case 'invRegClosePane': _renderRegDetail(null); break;
    case 'invDesktopSort': {
      if (!regFilter.desktopSort) regFilter.desktopSort = { col: 'date', dir: 'desc' };
      if (regFilter.desktopSort.col === btn.dataset.col) {
        regFilter.desktopSort.dir = regFilter.desktopSort.dir === 'desc' ? 'asc' : 'desc';
      } else {
        regFilter.desktopSort = { col: btn.dataset.col, dir: 'desc' };
      }
      saveRegFilter();
      _renderRegView();
      break;
    }
    // Phase 8D: IM desktop table interactions
    case 'invSelectIMRow': _renderIMDetail(btn.dataset.id); break;
    case 'invIMClosePane': _renderIMDetail(null); break;
    case 'invDesktopIMSort': {
      if (!_imFilter.desktopSort) _imFilter.desktopSort = { col: 'date', dir: 'desc' };
      if (_imFilter.desktopSort.col === btn.dataset.col) {
        _imFilter.desktopSort.dir = _imFilter.desktopSort.dir === 'desc' ? 'asc' : 'desc';
      } else {
        _imFilter.desktopSort = { col: btn.dataset.col, dir: 'desc' };
      }
      _renderIMView();
      break;
    }
    default:
      // A chart datum: its figure goes into the chart's readout line (a phone has no hover).
      if (action === 'invChartRead') { chartShowRead(btn); break; }
      // A chart's Table: the drawing and its table trade places in the box (charts.js). It is pressed, so the click above ran
      // it inside keepScroll: the page stays where it was.
      if (action === 'invChartTable') { chartTableToggle(btn); break; }
      if (action === 'invShowMore') { uiShowMore(btn.dataset.key); break; }
      // The toolbar's More and Filter (state.js, one look).
      if (uiToolbarAction(action, btn)) break;
      // The new address (move.js, S0): the handover, and the waiting screen's own buttons before the start.
      if (moveAction(action)) break;
      // Error messages kept on the device (errors.js): the owner's Send and Clear.
      if (errAction(action, btn)) break;
      if (billsAction(action, btn)) break;
      if (bankAction(action, btn)) break;
      if (suppAction(action, btn)) break;
      if (soaAction(action, btn)) break;
      if (psAction(action, btn)) break;
      if (mrgAction(action, btn)) break;
      if (prsAction(action, btn)) break;
      if (financeAction(action, btn)) break;
      if (finLinkAction(action, btn)) break;
      if (pipeAction(action, btn)) break;
      if (dashAction(action, btn)) break;
      if (navAction(action, btn)) break;
      if (wsAction(action, btn)) break;
      if (prodAction(action, btn)) break;
      if (pltAction(action, btn)) break;
      if (pplAction(action, btn)) break;
      if (idcAction(action, btn)) break;
      if (ckAction(action, btn)) break;
      if (action.indexOf('invWdg') === 0 && wdgAction(action, btn)) break;
      if (powerAction(action, btn)) break;
      if (pcsAction(action, btn)) break;
      if (kbAction(action, btn)) break;
      if (qtAction(action, btn)) break;
      if (rptAction(action, btn)) break;
      if (plannerAction(action, btn)) break;
      if (advAction(action, btn)) break;
      if (learnAction(action, btn)) break;
      if (aregAction(action, btn)) break;
      if (addAction(action, btn)) break;
      if (flrAction(action, btn)) break;
      if (faceAction(action, btn)) break;
      if (tdyAction(action, btn)) break;
      if (srchAction(action, btn)) break;
      if (mktAction(action, btn)) break;
      if (typeof devAction === 'function' && devAction(action, btn)) break;
      if (action.indexOf('invGuard') === 0) { if (typeof guardAction === 'function') guardAction(action, btn); break; }
      if (action.indexOf('invStock') === 0) stockAction(action, btn);
      else if (action.indexOf('invTodo') === 0) todoAction(action, btn);
      else if (action.indexOf('invRelay') === 0) relayAction(action, btn);
      else if (action.indexOf('invPay') === 0) payAction(action, btn);
      else if (action.indexOf('invMsg') === 0) msgAction(action, btn);
      else if (action.indexOf('invCost') === 0) costAction(action, btn);
      else if (action.indexOf('invPred') === 0) predAction(action, btn);
  }
}

/* Capture optional fields from DOM into invoiceForm before any re-render */
function captureOptionalFields() {
  const cn = document.getElementById('invChallanNo');
  const cd = document.getElementById('invChallanDate');
  const rm = document.getElementById('invRemarks');
  const tr = document.getElementById('invTransport');
  const po = document.getElementById('invPONumber');
  const pd = document.getElementById('invPODate');
  const dd = document.getElementById('invDespatchDate');
  const dt = document.getElementById('invDate');
  if (cn) invoiceForm.challanNo = cn.value;
  if (cd) invoiceForm.challanDate = cd.value;
  if (rm) invoiceForm.remarks = rm.value;
  if (tr) invoiceForm.transport = tr.value;
  if (po) invoiceForm.poNumber = po.value;
  if (pd) invoiceForm.poDate = pd.value;
  if (dd) invoiceForm.despatchDate = dd.value;
  if (dt) invoiceForm.date = dt.value;
  createSyncPoDate();
}

/* Update totals section only (no full re-render) */
function updateTotalsDisplay() {
  const container = document.getElementById('invTotalsArea');
  if (!container) return;
  const client = invoiceForm.clientId ? S.clients.find(c => c.id === invoiceForm.clientId) : null;
  container.innerHTML = createTotalsHtml(client);
  const grand = document.getElementById('invGrandTotal');
  if (grand) grand.textContent = formatCurrency(createTotals(client).grand);
  // The errors due to show (create.js, TM5h): only after a field is left or a save is tried.
  createErrorsRefresh();
}

// Every change re-renders inside keepScroll (state.js): a pick in a drop-down never moves the page (P79).
document.addEventListener('change', function(e) { keepScroll(function() { onDocChange(e); }); });
function onDocChange(e) {
  if (errOnChange(e.target)) return;
  if (psOnChange(e.target)) return;
  if (rptOnChange(e.target)) return;
  if (flrOnChange(e.target)) return;
  if (faceOnChange(e.target)) return;
  if (mktOnChange(e.target)) return;
  if (wdgOnChange(e.target)) return;
  if (stockOnChange(e.target)) return;
  if (billsCnFormInput(e.target)) return;
  if (e.target.id !== 'bankSearch' && bankInput(e.target)) return;
  if (financeInput(e.target)) return;
  if (dashInput(e.target)) return;
  if (todoOnChange(e.target)) return;
  if (relayOnChange(e.target)) return;
  if (aregOnChange(e.target)) return;
  if (plannerOnChange(e.target)) return;
  if (prodOnChange(e.target)) return;
  if (qtOnChange(e.target) || prsOnChange(e.target) || pcsOnChange(e.target)) return;
  // A line's fields answer to their data-action; its unit <select> to data-change, since a select carrying an
  // action would run it on the click that opens it.
  const el = e.target.closest('[data-action="invUpdateLine"], [data-change="invUpdateLine"]');
  if (el) {
    const idx = parseInt(el.dataset.idx);
    const field = el.dataset.field;
    const item = invoiceForm.items[idx];
    if (!item) return;
    const client = invoiceForm.clientId ? S.clients.find(c => c.id === invoiceForm.clientId) : null;
    if (field === 'unit') {
      // Where an override names the part, a rate the record put on the line (or none) is read again for the new unit: an
      // override prices a line only in its own unit (itemRateFor, state.js), so ₹3.83 a piece must not stay on a line
      // switched to KG. A rate typed, or a challan's own, stays as it is.
      const fromRecord = client && itemRateFor(client, invoiceForm.date, item) &&
        (!(item.rate > 0) || item.rate === defaultLineRate(client, invoiceForm.date, item));
      item.unit = el.value;
      // Piece mode: switching to NOS means amount is user-entered, rate is back-calculated
      if (client && client.billingMode === 'piece' && el.value === 'NOS') {
        item.rate = 0;
        item.amount = 0;
        // A challan line's pieces put back: its share of the challan's own amount, not ₹0.
        createPieceShare(item);
      } else if (fromRecord) {
        const ov = itemRateFor(client, invoiceForm.date, item);
        item.rate = defaultLineRate(client, invoiceForm.date, item);
        item._override = !!(ov && ov.fits);
        item._label = item._override ? ov.label : '';
      }
      recalcLineItem(item, client);
      captureOptionalFields();
      renderCreateForm();
    }
  }
  // The challan number, checked for this client the moment it is entered.
  if (e.target.id === 'imChallanNo') { refreshChallanNoWarn(); return; }
  // The invoice's challan number by hand: a PO made from it (a client setting) follows.
  if (e.target.id === 'invChallanNo') { createRefreshDefaults(); return; }
  // The P.O. date follows the challan date until it is typed (createSyncPoDate).
  if (e.target.id === 'invChallanDate') { createRefreshPoDate('challan'); return; }
  if (e.target.id === 'invPODate') { createRefreshPoDate('po'); return; }
  if (e.target.id === 'invDate') {
    invoiceForm.date = e.target.value;
    // The rate on record is dated, so a new invoice date can change every verdict.
    invoiceForm.items.forEach(function(_, i) { refreshInvoiceLineMatch(i); });
  }
  // Register filters — one capture path, so a new filter control cannot end up
  // wired to the click delegate and not to this one.
  if (e.target.id === 'regClientFilter' || e.target.id === 'regMonthFilter' || e.target.id === 'regStateFilter' ||
      e.target.id === 'regDateFrom' || e.target.id === 'regDateTo' || e.target.id === 'regSort') {
    captureRegFilters(e.target.id);
  }
  // IM filters
  if (e.target.id === 'imClientFilter' || e.target.id === 'imStatusFilter') {
    captureIMFilters();
  }
  // Attendance. A <select> speaks through change, never click — and the date
  // input re-renders because the date is what the whole view is showing.
  // The roster's Filter (UI pass 3 §12): the area, the tier, the hands to watch or due a check-in.
  if (e.target.id === 'attRosterArea' || e.target.id === 'attRosterTier' || e.target.id === 'attRosterShow') {
    if (e.target.id === 'attRosterArea') _attRosterArea = e.target.value;
    else if (e.target.id === 'attRosterTier') _attRosterTier = e.target.value;
    else _attRosterFilter = e.target.value;
    if (!e.target.closest('[data-tb-filter-dialog]')) renderAttendance();
    return;
  }
  if (e.target.id === 'attDate') {
    attSetDate(e.target.value);
    return;
  }
  // Area decides whether those hours are plating cost or overhead, so the
  // breakdown below has to move with it. Safe on `change` — the native picker
  // has already closed by the time this fires; it is `click` that would shut it.
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-area')) {
    setAttArea(parseInt(e.target.dataset.id, 10), e.target.value);
    renderAttendance();
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-extra-area')) {
    setAttExtraArea(parseInt(e.target.dataset.idx, 10), e.target.value);
    renderAttendance();
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-extra-kind')) {
    setAttExtraKind(parseInt(e.target.dataset.idx, 10), e.target.value);
    renderAttendance();
    return;
  }
  // A field typed in (a time, an hour count) is saved and the day drawn AROUND it (attRedrawAround, staff.js): a time is
  // complete, and fires this, while it is still being typed, and a number fires it on the blur a tap causes; drawn whole,
  // the field went from under the next key and the button from under the tap.
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-block-from')) {
    attFieldDone(e.target, setAttBlockTime(parseInt(e.target.dataset.idx, 10), 'from', e.target.value));
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-block-to')) {
    attFieldDone(e.target, setAttBlockTime(parseInt(e.target.dataset.idx, 10), 'to', e.target.value));
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-slot')) {
    setAttSlotArea(parseInt(e.target.dataset.id, 10), e.target.dataset.attSlot, e.target.value);
    renderAttendance();
    return;
  }
  if (e.target.hasAttribute && (e.target.hasAttribute('data-att-in') || e.target.hasAttribute('data-att-out'))) {
    attFieldDone(e.target, setAttTime(parseInt(e.target.dataset.id, 10), e.target.hasAttribute('data-att-in') ? 'in' : 'out', e.target.value));
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-ot')) {
    attFieldDone(e.target, setAttOt(parseInt(e.target.dataset.id, 10), e.target.value));
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-hours')) {
    attFieldDone(e.target, setAttHours(parseInt(e.target.dataset.id, 10), e.target.value));
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-area-target')) {
    // A standing norm (areas.js areaTargetCan): asked as a Settings change outside the PIN's window, refused to a role
    // without it. Waiting on the PIN or refused, the field shows what is stored; given, the figure typed is set.
    var tgEl = e.target, tgArea = tgEl.dataset.area, tgV = tgEl.value;
    if (typeof grdGate === 'function' && !grdGate('settings', 'set an area’s complement', function() { setAreaTarget(tgArea, tgV); renderAttendance(); })) { renderAttendance(); return; }
    setAreaTarget(tgArea, tgV);
    attRedrawAround(tgEl);
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-need')) {
    var needOk = attFloorOk();
    if (needOk) setAreaNeedOn(_attDate, e.target.dataset.area, e.target.value);
    attFieldDone(e.target, needOk);
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-block-need')) {
    attFieldDone(e.target, setAttBlockNeed(parseInt(e.target.dataset.idx, 10), e.target.value));
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-extra-hours')) {
    attFieldDone(e.target, setAttExtraHours(parseInt(e.target.dataset.idx, 10), e.target.value));
    return;
  }
  // Client performance: which account is under the lens
  if (e.target.id === 'cpClientSelect') {
    setPerfClientId(e.target.value);
    _cpTimeForm = false;
    renderClientsPage();
    return;
  }
  if (e.target.id === 'cpOverhead') { cpSetOverhead(e.target.value); return; }
  if (e.target.id === 'cpFrom' || e.target.id === 'cpTo') {
    if (e.target.id === 'cpFrom') _cpFrom = e.target.value; else _cpTo = e.target.value;
    renderClientsPage();
    return;
  }
  // Phase 6: Items sort
  if (e.target.id === 'itemsSort') {
    regFilter.itemsSort = e.target.value;
    saveRegFilter();
    _itemsRendered = 0;
    _renderItemsList();
  }
  // Phase 7: History filter changes (client + date range)
  if (e.target.id === 'historyClientFilter') {
    _historyClientFilter = e.target.value;
    _historyShowCount = UI_MORE_ROWS;
    renderHistory();
  }
  if (e.target.id === 'historyDateFrom') {
    _historyDateFrom = e.target.value;
    _historyShowCount = UI_MORE_ROWS;
    renderHistory();
  }
  if (e.target.id === 'historyDateTo') {
    _historyDateTo = e.target.value;
    _historyShowCount = UI_MORE_ROWS;
    renderHistory();
  }
  // A statement's first day (statement.js)
  if (e.target.id === 'soaFrom') { soaFromChanged(e.target.value); return; }
  // Who made it (the change log, changelog.js)
  if (e.target.id === 'historyWho') {
    _historyWho = e.target.value;
    _historyShowCount = UI_MORE_ROWS;
    renderHistory();
  }
  // The kind of event (the tab map, TM6c: a choice in a list, behind Filter on the phone)
  if (e.target.id === 'historyType') {
    _historyType = e.target.value || 'all';
    _historyShowCount = UI_MORE_ROWS;
    renderHistory();
  }
  // Phase 4: IM challan line unit change
  const challanLineEl = e.target.closest('[data-change="invUpdateChallanLine"]');
  if (challanLineEl && challanLineEl.dataset.field === 'unit' && _challanForm) {
    const cidx = parseInt(challanLineEl.dataset.idx);
    const citem = _challanForm.items[cidx];
    if (citem) {
      citem.unit = challanLineEl.value;
      var cclient = _challanForm.clientId ? S.clients.find(function(c) { return c.id === _challanForm.clientId; }) : null;
      if (cclient && cclient.billingMode === 'piece' && challanLineEl.value === 'NOS') {
        // A piece line is priced per piece: the rate on record, not the ₹/kg the line started with.
        citem._auto = { rate: true, amount: true };
        citem.rate = 0; citem.amount = 0;
        lineFillFromRecord(cclient, _challanForm.challanDate || localDateStr(), citem, S.items.find(function(p) { return p.partNumber === citem.partNumber; }));
        lineFillFromCount(cclient, citem);
      } else if (cclient && itemRateFor(cclient, _challanForm.challanDate || localDateStr(), citem) && (!(citem.rate > 0) || (citem._auto && citem._auto.rate))) {
        // Where an override names the part, the record's rate follows the unit (an override prices a line only in its
        // own unit, itemRateFor); a rate typed stays (lineFillFromRecord fills only an empty rate or one it filled).
        lineFillFromRecord(cclient, _challanForm.challanDate || localDateStr(), citem, S.items.find(function(p) { return p.partNumber === citem.partNumber; }));
      }
      recalcChallanLine(citem, cclient);
      captureChallanFields();
      renderAddChallanForm();
    }
  }
}

document.addEventListener('input', function(e) {
  if (stockOnInput(e.target)) return;
  // Every typed field of the credit-note form, held as typed; a <select> speaks through change only.
  if (e.target.tagName === 'INPUT' && /^cnf/.test(e.target.id) && billsCnFormInput(e.target)) return;
  if (e.target.id === 'bankSearch' && bankInput(e.target)) return;
  if (relayOnInput(e.target)) return;
  if (suppOnInput(e.target)) return;
  if (prodOnInput(e.target)) return;
  if (faceOnInput(e.target)) return;
  if (qtOnInput(e.target) || qtSearchInput(e.target) || prsOnInput(e.target) || pcsOnInput(e.target)) return;
  if (e.target.id === 'clientSearch') {
    renderClientList(e.target.value);
  }
  if (e.target.id === 'ceditPoTpl') { clientPoExampleRefresh(e.target); return; }
  if (e.target.id === 'cpMatSearch') { _cpQuery = e.target.value; cpWorkedRedraw(); return; }
  // Attendance hours. Written on every keystroke so nothing is lost, but never
  // re-rendered here: replacing the field mid-entry is what ended the keyboard
  // path in challan entry, and a number input is the same trap.
  // A role that may not enter attendance is told so on the first key, and the field is put back as stored.
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-ot')) {
    if (setAttOt(parseInt(e.target.dataset.id, 10), e.target.value) === false) renderAttendance();
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-hours')) {
    if (setAttHours(parseInt(e.target.dataset.id, 10), e.target.value) === false) renderAttendance();
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-area-target')) {
    if (typeof grdOk !== 'function' || grdOk('settings')) setAreaTarget(e.target.dataset.area, e.target.value);
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-need')) {
    if (attFloorOk()) setAreaNeedOn(_attDate, e.target.dataset.area, e.target.value); else renderAttendance();
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-block-need')) {
    if (setAttBlockNeed(parseInt(e.target.dataset.idx, 10), e.target.value) === false) renderAttendance();
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-att-extra-hours')) {
    if (setAttExtraHours(parseInt(e.target.dataset.idx, 10), e.target.value) === false) renderAttendance();
    return;
  }
  // History search. Debounced so a long log is not rebuilt per keystroke, and
  // focus is restored because renderHistory replaces the input it lives in.
  if (e.target.id === 'historySearch') {
    _historySearch = e.target.value.trim();
    clearTimeout(_historySearchTimer);
    _historySearchTimer = setTimeout(function() {
      var caret = null;
      var el = document.getElementById('historySearch');
      if (el) { try { caret = el.selectionStart; } catch (err) { caret = null; } }
      _historyShowCount = UI_MORE_ROWS;
      renderHistory();
      var restored = document.getElementById('historySearch');
      if (restored) {
        restored.focus();
        if (caret != null && restored.setSelectionRange) restored.setSelectionRange(caret, caret);
      }
    }, 250);
    return;
  }
  // Credit note form: the totals restate as the discount is typed, so the
  // figure being committed is the one on screen. Focus is preserved because
  // the caret position is restored across the re-render.
  if (e.target.dataset.action === 'invCnInput') {
    captureCnForm();
    // Only the discount moves the totals. The date and the vehicle number do
    // not, and re-rendering for them replaced the control being used — which
    // on a date input means tearing the native picker out mid-choice.
    if (e.target.id !== 'cnPct') return;
    var cnId = e.target.id, cnCaret = null;
    try { cnCaret = e.target.selectionStart; } catch (err) { cnCaret = null; }
    renderCreditNoteForm();
    var back = document.getElementById(cnId);
    if (back) {
      back.focus();
      if (cnCaret != null && back.setSelectionRange) {
        try { back.setSelectionRange(cnCaret, cnCaret); } catch (err) {}
      }
    }
    return;
  }
  // Bulk weight entry: price the part as soon as a weight is typed
  if (e.target.dataset.action === 'invWeightInput') {
    updateWeightVerdict(e.target);
  }
  // Part name editing + autocomplete
  if (e.target.dataset.action === 'invEditLinePart') {
    const idx = parseInt(e.target.dataset.idx);
    const item = invoiceForm.items[idx];
    if (item) {
      // The field is the part number (the description shows under the line), as on the challan form below: what is
      // typed takes the description too only where it was empty or said the same as the part it replaces. Both used to
      // take every keystroke, so a challan line's description became its part number and was corrected back onto it.
      const wasPart = item.partNumber;
      item.partNumber = e.target.value;
      if (!item.desc || item.desc === wasPart) item.desc = e.target.value;
      // Typed in, the line is named by what the field holds: emptied, it names no part, whatever its description says.
      item._partTyped = true;

      // Show part autocomplete dropdown
      showPartAutocomplete(idx, e.target.value);

      // Recalc for nos_to_weight: part name change affects weight lookup
      const client = invoiceForm.clientId ? S.clients.find(c => c.id === invoiceForm.clientId) : null;
      if (client && client.billingMode === 'nos_to_weight' && item.unit === 'NOS' && item.qty > 0) {
        recalcLineItem(item, client);
        const amtInput = document.querySelector('[data-field="amount"][data-idx="' + idx + '"]');
        if (amtInput) amtInput.value = formatNum(item.amount);
        updateTotalsDisplay();
      }
      // Also check itemRates override, in the line's own unit (itemRateFor, state.js)
      if (client && client.itemRates && client.itemRates.length > 0) {
        const ov = itemRateFor(client, invoiceForm.date, item);
        if (ov && ov.fits) {
          item.rate = ov.rate;
          item._override = true;
          item._label = ov.label;
          recalcLineItem(item, client);
          const rateInput = document.querySelector('[data-field="rate"][data-idx="' + idx + '"]');
          const amtInput = document.querySelector('[data-field="amount"][data-idx="' + idx + '"]');
          if (rateInput) rateInput.value = formatNum(item.rate);
          if (amtInput) amtInput.value = formatNum(item.amount);
          updateTotalsDisplay();
        }
      }
      refreshInvoiceLineMatch(idx);
    }
    return;
  }
  // Phase 4: IM challan part editing + autocomplete
  if (e.target.dataset.action === 'invEditChallanPart' && _challanForm) {
    var cidx = parseInt(e.target.dataset.idx);
    var citem = _challanForm.items[cidx];
    if (citem) {
      // The field is the part number (the description shows under the line): what is typed takes the description too
      // only where it was empty or said the same, or one keystroke erased a description holding the gauge (the review).
      var wasPart = citem.partNumber;
      citem.partNumber = e.target.value;
      if (!citem.desc || citem.desc === wasPart) citem.desc = e.target.value;
      // Show part autocomplete
      showChallanPartAutocomplete(cidx, e.target.value);
      // Auto-fill rate from client rate card
      var cclient = _challanForm.clientId ? S.clients.find(function(c) { return c.id === _challanForm.clientId; }) : null;
      if (cclient && cclient.itemRates && cclient.itemRates.length > 0) {
        var cov = itemRateFor(cclient, _challanForm.challanDate || localDateStr(), citem);
        if (cov && cov.fits) {
          citem.rate = cov.rate;
          // The record's figure, marked so (item._auto): it follows the line's unit and is replaced by a rate typed.
          citem._auto = citem._auto || {};
          citem._auto.rate = true;
          recalcChallanLine(citem, cclient);
          var rI = document.querySelector('[data-action="invUpdateChallanLine"][data-field="rate"][data-idx="' + cidx + '"]');
          var aI = document.querySelector('[data-action="invUpdateChallanLine"][data-field="amount"][data-idx="' + cidx + '"]');
          if (rI) rI.value = formatNum(citem.rate);
          if (aI) aI.value = formatNum(citem.amount);
        }
      }
      refreshChallanLineMatch(cidx);
    }
    return;
  }
  // Phase 4: IM challan numeric field input
  var challanLineInput = e.target.closest('[data-action="invUpdateChallanLine"]');
  if (challanLineInput && _challanForm && (challanLineInput.dataset.field === 'qty' || challanLineInput.dataset.field === 'rate' || challanLineInput.dataset.field === 'amount' || challanLineInput.dataset.field === 'nosQty')) {
    var cidx2 = parseInt(challanLineInput.dataset.idx);
    var citem2 = _challanForm.items[cidx2];
    if (citem2) {
      // nosQty is integer, others are float
      var cclient2 = _challanForm.clientId ? S.clients.find(function(c) { return c.id === _challanForm.clientId; }) : null;
      var setVal = function(field, v) { var el = document.querySelector('[data-action="invUpdateChallanLine"][data-field="' + field + '"][data-idx="' + cidx2 + '"]'); if (el) el.value = v ? formatNum(v, field === 'qty' ? 3 : 2) : ''; };
      citem2._auto = citem2._auto || {};
      // No figure on a challan is below zero: a negative typed is taken as nothing, and the field says so (the save
      // refuses one that reached the form another way, challanIncomplete).
      if (parseFloat(challanLineInput.value) < 0) challanLineInput.value = '';
      if (challanLineInput.dataset.field === 'nosQty') {
        citem2.nosQty = parseInt(challanLineInput.value) || null;
        // Pieces on a weight line fill the kilograms from kg/pc, into an empty field or one the record filled.
        var hadQty = citem2.qty;
        lineFillFromCount(cclient2, citem2);
        if (citem2._auto.qty && citem2.qty !== hadQty) { setVal('qty', citem2.qty); setVal('amount', citem2.amount); }
        refreshChallanLineMatch(cidx2);
        return;
      }
      citem2[challanLineInput.dataset.field] = parseFloat(challanLineInput.value) || 0;
      // Money to the paisa as it is typed (HR-8), as on the invoice line.
      if (challanLineInput.dataset.field === 'amount') citem2.amount = gstRound(citem2.amount);
      // A figure typed is the operator's: the record never fills over it again.
      citem2._auto[challanLineInput.dataset.field] = false;
      if (cclient2 && cclient2.billingMode === 'piece' && citem2.unit === 'NOS') {
        if (challanLineInput.dataset.field === 'qty') { lineFillFromCount(cclient2, citem2); if (citem2._auto.amount) setVal('amount', citem2.amount); }
        if ((challanLineInput.dataset.field === 'amount' || challanLineInput.dataset.field === 'qty') && !citem2._auto.amount) {
          if (citem2.qty > 0 && citem2.amount > 0) {
            citem2.rate = gstRound(citem2.amount / citem2.qty);
            citem2._auto.rate = false;   // worked back from a typed amount: the operator's, not the record's
            var rI2 = document.querySelector('[data-action="invUpdateChallanLine"][data-field="rate"][data-idx="' + cidx2 + '"]');
            if (rI2) rI2.value = formatNum(citem2.rate);
          }
        }
      } else {
        if (challanLineInput.dataset.field !== 'amount') {
          recalcChallanLine(citem2, cclient2);
          var aI2 = document.querySelector('[data-action="invUpdateChallanLine"][data-field="amount"][data-idx="' + cidx2 + '"]');
          if (aI2) aI2.value = formatNum(citem2.amount);
        }
      }
      refreshChallanLineMatch(cidx2);
    }
    return;
  }
  // Piece count on a KG line: prices nothing, but it is what the weight is checked against.
  const pcsEl = e.target.closest('[data-action="invUpdateLine"][data-field="nosQty"]');
  if (pcsEl) {
    const pItem = invoiceForm.items[parseInt(pcsEl.dataset.idx)];
    if (pItem) { pItem.nosQty = parseInt(pcsEl.value, 10) || null; delete pItem._nosAuto; refreshInvoiceLineMatch(parseInt(pcsEl.dataset.idx)); }
    return;
  }
  // Numeric line item fields — update model + totals only, no full re-render
  const el = e.target.closest('[data-action="invUpdateLine"]');
  if (el && (el.dataset.field === 'qty' || el.dataset.field === 'rate' || el.dataset.field === 'amount')) {
    const idx = parseInt(el.dataset.idx);
    const item = invoiceForm.items[idx];
    if (!item) return;
    const client = invoiceForm.clientId ? S.clients.find(c => c.id === invoiceForm.clientId) : null;
    item[el.dataset.field] = parseFloat(el.value) || 0;
    // Money is kept to the paisa as it is typed (HR-8), so the totals, the rate worked back from it and the saved line
    // read one figure: an invoice was saved at ₹763.998.
    if (el.dataset.field === 'amount') item.amount = gstRound(item.amount);

    if (client && client.billingMode === 'piece' && item.unit === 'NOS') {
      // A line taking PART of a challan: its amount is that share of the challan's
      // own amount, so dispatching 200 of 600 is typing 200 (createPieceShare).
      if (el.dataset.field === 'qty' && createPieceShare(item)) {
        const amtInput = document.querySelector('[data-field="amount"][data-idx="' + idx + '"]');
        if (amtInput) amtInput.value = formatNum(item.amount);
      }
      // Piece mode NOS: amount is user-entered, rate is back-calculated
      if (el.dataset.field === 'amount' || el.dataset.field === 'qty') {
        if (item.qty > 0 && item.amount > 0) {
          item.rate = gstRound(item.amount / item.qty);
          const rateInput = document.querySelector('[data-field="rate"][data-idx="' + idx + '"]');
          if (rateInput) rateInput.value = formatNum(item.rate);
        }
      }
    } else {
      // A KG line from a challan whose pieces nobody typed: they follow the kilograms.
      if (el.dataset.field === 'qty' && createKgPieces(item)) {
        const pcsInput = document.querySelector('[data-field="nosQty"][data-idx="' + idx + '"]');
        if (pcsInput) pcsInput.value = item.nosQty || '';
      }
      // All other modes: amount = qty * rate
      if (el.dataset.field !== 'amount') {
        recalcLineItem(item, client);
        const amtInput = document.querySelector('[data-field="amount"][data-idx="' + idx + '"]');
        if (amtInput) amtInput.value = formatNum(item.amount);
      }
    }
    // Update totals without full DOM replacement
    updateTotalsDisplay();
    refreshZeroReason(idx);
    refreshInvoiceLineMatch(idx);
    if (el.dataset.field === 'qty') refreshImShare();
  }
  if (e.target.dataset.action === 'invZeroNote') {
    var zItem = invoiceForm.items[parseInt(e.target.dataset.idx)];
    if (zItem) zItem.zeroNote = e.target.value;
  }
  if (e.target.dataset.action === 'invOverNote' || e.target.dataset.action === 'invUnitNote') {
    var anItem = invoiceForm.items[parseInt(e.target.dataset.idx)];
    if (anItem) { createAckInit(anItem); anItem[e.target.dataset.action === 'invOverNote' ? 'overNote' : 'unitNote'] = e.target.value; }
  }
  if (e.target.dataset.action === 'invFlagNote' && _challanForm) {
    var fnItem = _challanForm.items[parseInt(e.target.dataset.idx)];
    if (fnItem) fnItem.flagNote = e.target.value;
  }
});

/* Keyboard: suggestion lists, Enter-to-next-field, and challan form shortcuts */
document.addEventListener('keydown', function(e) {
  // 1. An open suggestion list owns the arrow keys and Enter. Without this the
  //    list could only be committed with a pointer — Enter used to return
  //    early here and do nothing at all, which is what stranded the keyboard.
  var openList = e.target.tagName === 'INPUT' ? acListFor(e.target) : null;
  if (openList) {
    if (e.key === 'ArrowDown') { e.preventDefault(); acMoveCursor(openList, 1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); acMoveCursor(openList, -1); return; }
    // Ctrl/Cmd+Enter is "save the challan" and must not be swallowed as a
    // suggestion pick just because a list happens to be open.
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      var pending = acPendingOption(openList);
      if (pending) {
        e.preventDefault();
        acReset();
        // Routed through the same click delegate the pointer path uses, so
        // there is exactly one selection code path to keep correct.
        pending.click();
        return;
      }
    }
  }

  if (e.key === 'Escape') {
    // An open suggestion list or search result closes first, and that is all the key does.
    var listOpen = !!document.querySelector('.inv-combo > .inv-menu:not(.inv-hidden), #invClientResults:not(.inv-hidden), #imChallanClientResults:not(.inv-hidden)');
    dismissAllAutocomplete();
    var searchRes = document.getElementById('invClientResults');
    if (searchRes) searchRes.classList.add('inv-hidden');
    var imSearchRes = document.getElementById('imChallanClientResults');
    if (imSearchRes) imSearchRes.classList.add('inv-hidden');
    if (listOpen) return;
    // Otherwise it closes the top layer the way Back does (the QA sweep, 29 Sep 2026: every dialog but a question
    // ignored Escape): a dialog holding typed work asks first, Settings asks its own way, then the print preview. A
    // question answers cancel (its scrim's own handler, or its observer when shut this way).
    if (navLayerOpen()) { e.preventDefault(); navCloseLayer(); }
    return;
  }

  // 2. Challan form shortcuts, scoped to the form so they cannot fire elsewhere.
  var challanArea = document.getElementById('imAddForm');
  if (_challanForm && challanArea && challanArea.contains(e.target)) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      saveChallan();
      return;
    }
    if (e.altKey && (e.key === 'n' || e.key === 'N')) {
      e.preventDefault();
      captureChallanFields();
      addChallanLine();
      return;
    }
  }
  // The same two keys on Create (P268): Ctrl+Enter saves the invoice (saveInvoice validates, and a refusal puts the cursor
  // on the field it names), Alt+N adds a line and focuses its part.
  var createArea = document.getElementById('createFormArea');
  if (invoiceForm && createArea && createArea.contains(e.target)) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      saveInvoice();
      return;
    }
    if (e.altKey && (e.key === 'n' || e.key === 'N')) {
      e.preventDefault();
      addLineItem();
      return;
    }
  }

  // 3. Enter moves to the next field. Buttons carrying data-kbd-ring join the
  //    chain so the last field of a form steps onto its primary action rather
  //    than dead-ending; unmarked buttons (a line's remove ×) stay out of it,
  //    where a stray Enter would be destructive.
  // Enter in the to-do box adds the task; it is a one-field form.
  if (e.key === 'Enter' && e.target.hasAttribute && e.target.hasAttribute('data-todo-new')) {
    e.preventDefault();
    todoQuickAdd();
    return;
  }
  // A register cell typed by hand: Enter keeps it and goes on to the column's next day (attreg.js aregCellEnter).
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.hasAttribute && e.target.hasAttribute('data-areg-raw')) {
    e.preventDefault();
    aregCellEnter(e.target);
    return;
  }
  // A typed stock line name is committed by Enter (the phone keyboard's Go),
  // not only on blur: it is the last field on its screen, so the step to the
  // next field below would go nowhere and nothing would happen.
  if (e.key === 'Enter' && e.target.hasAttribute && e.target.hasAttribute('data-stock-name')) {
    e.preventDefault();
    stockCommitName(e.target, true);
    return;
  }
  if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
    // In a guided flow, Enter in a field that finishes its step goes on to the step Next (state.js uiFlowEnter).
    if (uiFlowEnter(e)) return;
    e.preventDefault();
    var container = e.target.closest('[data-form], .inv-page-active, .inv-dialog');
    if (!container) container = document.body;
    // A folded section (Optional details) keeps its fields in the page but out of reach,
    // so the chain steps over them rather than dead-ending on a field it cannot focus.
    var focusable = Array.from(container.querySelectorAll(
      'input:not([readonly]):not([type="hidden"]):not(.inv-hidden), select:not(.inv-hidden), textarea:not(.inv-hidden), [data-kbd-ring]'
    )).filter(function(el) { return !el.disabled && !el.closest('details:not([open])'); });
    var curIdx = focusable.indexOf(e.target);
    if (curIdx >= 0 && curIdx < focusable.length - 1) {
      var next = focusable[curIdx + 1];
      // Clear of the bars over the page, not merely inside the window (state.js kbdReveal, P275).
      kbdFocus(next);
      if (next.type === 'number' || next.type === 'text') next.select();
    }
  }
});

/* A part field left closes its own suggestion list a moment later, so a tap on one of its options lands first. Only its own:
   closing every list hid a client search opened inside the moment on another screen, under the cursor (P181). */
document.addEventListener('focusout', function(e) {
  var t = e.target;
  // A client search too (P268): left by Tab, its list stayed open over the form under it.
  if (!(t.dataset && (t.dataset.action === 'invEditLinePart' || t.dataset.action === 'invEditChallanPart' ||
    t.id === 'invClientSearch' || t.id === 'imChallanClientSearch'))) return;
  var combo = t.closest('.inv-combo');
  setTimeout(function() {
    if (!combo || !combo.isConnected || combo.contains(document.activeElement)) return;
    var list = combo.querySelector('.inv-menu');
    if (!list || list.classList.contains('inv-hidden')) return;
    list.classList.add('inv-hidden');
    t.setAttribute('aria-expanded', 'false');
    acReset();
  }, 200);
});


/* The guided flows (state.js, UI pass 3 §11a) kept in step with what is typed: after every input, change and click has been
   handled (these listeners are the last registered), the steps' state, the progress and the preview are worked out again. Enter
   in a field of a step it finishes goes on to the first field of the step Next (the Enter chain above). */
['input', 'change', 'click'].forEach(function(t) {
  document.addEventListener(t, function() { if (document.querySelector('[data-flow]')) uiFlowSync(); });
});
