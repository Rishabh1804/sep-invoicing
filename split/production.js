/* ===== PRODUCTION — the record, what it measures, and what it links to =====
 * What each line (VAT A1, VAT A2, Barrel; pickling as the stage before them) produced each day, and the material
 * in the plant, read two ways (owner, 28 Sep 2026: "This will give us a clearer picture of whats actually happening
 * in the plant daily"). OWNED BY soma-internal, like stock: this tab is a view and an input. Export is always whole,
 * import merges by id and never overwrites, and the history W18–W35 arrives as a private import.
 *
 * The record is events, never levels: pickled, plated, arrived, downtime. A figure is corrected by voiding it (with a
 * reason, never deleted) and entering it again; a hand entry that corrects a record names it (`replaces`).
 * Everything that can be counted is DERIVED on read — the usual line of a part, rack sizes, which plating a pickled
 * load became — so an import that merges by id can never double a counter, and a guess is never saved as a fact.
 */

var PROD_KINDS = ['arrived', 'pickled', 'plated', 'downtime'];
var PROD_BASIS_RANK = { register: 3, relay: 2, hand: 1 };
var PROD_USUAL_DAYS = 5, PROD_USUAL_SHARE = 0.8;
var PROD_COVER_OK = 0.9;

function prodData() {
  if (!S.production || typeof S.production !== 'object' || Array.isArray(S.production)) S.production = {};
  var p = S.production;
  // `pages`: a register page entered on Mine (faces.js, F4), its rows as typed; a page saved again keeps the one before, marked replaced.
  ['entries', 'pastes', 'photos', 'imports', 'pages'].forEach(function(k) { if (!Array.isArray(p[k])) p[k] = []; });
  if (!p.learn || typeof p.learn !== 'object') p.learn = {};
  if (!p.learn.clients || typeof p.learn.clients !== 'object') p.learn.clients = {};
  if (!p.learn.parts || typeof p.learn.parts !== 'object') p.learn.parts = {};
  // A line's shape entered by hand from a message no reader knew (prodparse.js, prodTeachKey): key → {kind, clientId, part, unit, line, slot, at, by}.
  if (!p.learn.lines || typeof p.learn.lines !== 'object') p.learn.lines = {};
  if (!Array.isArray(p.gaugeRules)) p.gaugeRules = [];
  if (!Array.isArray(p.partRules)) p.partRules = [];
  if (!Array.isArray(p.seriesRules)) p.seriesRules = [];
  return p;
}

/* ---------- The gauge a round's size gives ----------
   Owner, 30 Sep 2026: "Mehta's clamp gauge is 25x6 or 30x6 if 150 pieces are done on VAT A1 and 100 pieces on VAT A2, and
   35x6 or 35x8 or 40x6 if 120 pieces and 72 pieces are done in VAT A1." The register writes SSS Mehta's clamps as
   CLAMP with no gauge; the pieces on a round say which gauges it can be. A rule is a client, the part's first word, the
   rack sizes and the gauges they mean (`S.production.gaugeRules`, travelling with the book). The lines the owner named
   are kept on the rule but not required: the pages show 150 on A2 and 120 on A2 as well. A rack in no rule leaves the
   gauge unread. */
function prodGaugeRuleFor(clientId, part, rack) {
  if (clientId == null || !(rack > 0)) return null;
  var w = (prodPartBase(part).toUpperCase().match(/[A-Z]+/) || [''])[0];
  var r = prodData().gaugeRules.find(function(x) { return String(x.clientId) === String(clientId) && x.family === w && (x.racks || []).indexOf(rack) >= 0; });
  return r ? r.gauges.slice() : null;
}

/* ---------- Who plated it ----------
   Owner, 30 Sep 2026: "place workers on the specified production … we'll know who plated what and when, this can be useful
   later when we get replating issues." Read off the day's attendance, never stored: a run in the general shift is the hands
   marked present on its line that day (where they stood, the mark's area); a run outside it (before 8:30 or from 5 PM) is
   the named crew of the OT or night block on its line whose times cover it. A pickling load is the pickling hands present.
   A day with no attendance, or a line nobody stood on, says so rather than naming anyone. */
function prodCrew(e) {
  var rec = e && e.date ? (S.attendance || {})[e.date] : null;
  if (!rec || !rec.marks) return { known: false, why: 'no attendance recorded that day' };
  var areas = e.kind === 'pickled' ? ['pickling-vat', 'pickling-barrel'] : e.line ? [e.line].concat(e.line === 'barrel' ? ['pickling-barrel'] : []) : null;
  if (!areas) return { known: false, why: 'line not known' };
  var t = e.time ? _hhmm(e.time) : null, ot = e.slot === 'ot' || (t != null && (t < 510 || t >= 1020));
  var ids = [], src = 'marks';
  if (ot) {
    (rec.extra || []).forEach(function(x) {
      if (!Array.isArray(x.crew) || !x.crew.length || !x.from || !x.to) return;
      var xa = typeof extraAreas === 'function' ? extraAreas(x) : (x.areas || []);
      if (!xa.some(function(a) { return areas.indexOf(a) >= 0; })) return;
      var a = _hhmm(x.from), b = _hhmm(x.to); if (b <= a) b += 1440;
      var tt = t != null && t < a ? t + 1440 : t;
      if (tt == null || (tt >= a && tt <= b)) x.crew.forEach(function(id) { if (ids.indexOf(String(id)) < 0) ids.push(String(id)); });
    });
    src = 'block';
    // A line's scheduled night (shifts.js): its hands, from their marks and its blocks, when the run is in it (the night needs no
    // EXTRA tag to have a crew).
    var nt = e.line && typeof lineNightOn === 'function' ? lineNightOn(e.line, e.date) : null;
    var tn = t != null && t < 360 ? t + 1440 : t;
    if (nt && tn != null && tn >= nt.start - 60) { var nc = shiftNightCrew(e.date, e.line); if (nc) nc.ids.forEach(function(id) { if (ids.indexOf(String(id)) < 0) ids.push(String(id)); }); src = 'night'; }
  } else {
    Object.keys(rec.marks).forEach(function(id) {
      var m = rec.marks[id], w = staffById(id);
      if (!m || (m.st !== 'P' && m.st !== 'H') || (typeof attMarkOnNight === 'function' && attMarkOnNight(m, e.date))) return;
      if (areas.indexOf(m.area || (w && w.area) || 'flex') >= 0) ids.push(String(id));
    });
  }
  if (!ids.length) return { known: false, why: ot ? 'no OT block on the line names its crew' : 'nobody marked on the line that day' };
  return { known: true, src: src, ids: ids, names: ids.map(function(id) { var w = staffById(id); return w ? w.name : 'a hand since removed'; }) };
}

/* The runs saved at a round no rule named, read again by the rules as they are now: a round named later counts from the
   first (owner, 9 Oct 2026: a round of 108 of Mehta's clamps on VAT A1 is "above 32x6"). What the register read would
   have given: the gauge, or the gauges it can be, from the round. A gauge picked by hand stays. */
function prodGaugeRulesApply() {
  var n = 0, at = Date.now();
  prodData().entries.forEach(function(e) {
    if (!e || e.kind !== 'plated' || e.voidedAt || !e.gaugeUnknown || e.gauge || e.gaugeOptions) return;
    var g = prodGaugeRuleFor(e.clientId, e.part, e.gaugeUnknown);
    if (!g || !g.length) return;
    if (g.length === 1) e.gauge = g[0]; else e.gaugeOptions = g;
    e.gaugeSrc = 'rack'; e.gaugeRuled = { rack: e.gaugeUnknown, at: at };
    delete e.gaugeUnknown;
    n++;
  });
  if (n) prodTouch();
  return n;
}

/* ---------- The series a round's size gives ----------
   Owner, 9 Oct 2026, asked which of Mehta's liners is done at 126 a round and which at 90 or 87: "126 - 150xxxxxx series,
   90/87 - everything else". The floor writes their L.C. Pads and liners as LINER; the pieces on a round say which of them it
   can be, though not which one (`S.production.seriesRules`: a client, the floor's word, the challans' kinds it covers, the
   rack sizes, and the part numbers' start, or every other part where `except`). A run so named is set against those parts'
   challans (prodInPlant) and weighed by them (prodWeighOf). The lines the owner named are kept, not required. */
function prodSeriesFor(e) {
  if (!e || e.clientId == null || e.partNumber || !e.part) return null;
  var w = (prodPartBase(e.part).toUpperCase().match(/[A-Z]+/) || [''])[0], rack = prodEntryRack(e);
  if (!w || !(rack > 0)) return null;
  return prodData().seriesRules.find(function(x) { return String(x.clientId) === String(e.clientId) && x.family === w && (x.racks || []).indexOf(rack) >= 0; }) || null;
}
function prodSeriesPart(rule, pn) {
  var starts = rateKey(pn || '').indexOf(rateKey(rule.prefix || '')) === 0;
  return rule.except ? !starts : starts;
}
function prodSeriesHolds(rule, m, it) {
  if (String(m.clientId) !== String(rule.clientId)) return false;
  var kinds = prodWeighKinds(it.partNumber).concat(prodWeighKinds(it.desc));
  return kinds.some(function(k) { return (rule.kinds || []).indexOf(k) >= 0; }) && prodSeriesPart(rule, it.partNumber || it.desc);
}

function prodGaugeRuleHas(clientId, part) {
  var w = (prodPartBase(part).toUpperCase().match(/[A-Z]+/) || [''])[0];
  return prodData().gaugeRules.some(function(x) { return String(x.clientId) === String(clientId) && x.family === w; });
}

/* ---------- The part a round's size gives ----------
   Owner, 30 Sep 2026: "56 is 3302 on VAT A2, 156 is 3303 on VAT A2. These two are a pair of set they call cover plate. The
   other 3302 is Assy bracket connector that's 50 per round in VAT A1." Samarth sends two parts ending 3302 and the register
   writes its work as TINA, so the code cannot say which; the pieces on a round, on its line, do (`S.production.partRules`:
   client, rack sizes, line, part number, the name the floor gives it). Unlike a gauge rule the line is required: the owner
   named each, and no page contradicts them. A code written that ends the rule's part, or one of the client's other ruled
   parts (the pair is written by either code), is read by the rule and a disagreement said; a code ending a part no rule
   names is kept as written. */
function prodPartRuleFor(clientId, rack, line) {
  if (clientId == null || !(rack > 0)) return null;
  return prodData().partRules.find(function(x) {
    return String(x.clientId) === String(clientId) && (x.racks || []).indexOf(rack) >= 0 && (!x.line || x.line === line);
  }) || null;
}
/* Another client's part at this round on this line, where exactly one rule says so: a round of 50 on A1 under Mehta's
   clamp, where Mehta's rules name no 50 and Samarth's connector is 50 on A1 (owner, 30 Sep 2026: "71 was the last round
   for Mehta and then 50 is Samarth"). Asked, never moved. */
function prodPartRuleOther(clientId, rack, line) {
  if (!(rack > 0)) return null;
  var hits = prodData().partRules.filter(function(x) { return String(x.clientId) !== String(clientId) && (x.racks || []).indexOf(rack) >= 0 && (!x.line || x.line === line); });
  var ids = {}; hits.forEach(function(x) { ids[x.clientId] = true; });
  if (Object.keys(ids).length !== 1) return null;
  var c = (S.clients || []).find(function(x) { return String(x.id) === String(hits[0].clientId); });
  return c ? { name: c.name, partNumber: hits[0].partNumber, partName: hits[0].name || '' } : null;
}
function prodPartRuleRead(clientId, rack, line, part) {
  var r = prodPartRuleFor(clientId, rack, line);
  if (!r) return null;
  var code = prodAliasCode(part), ends = function(pn) { return rateKey(pn).slice(-code.length) === code; };
  if (!code || ends(r.partNumber)) return { partNumber: r.partNumber, name: r.name || '' };
  var ruled = prodData().partRules.some(function(x) { return String(x.clientId) === String(clientId) && ends(x.partNumber); });
  return ruled ? { partNumber: r.partNumber, name: r.name || '', written: code } : { partNumber: null, rulePn: r.partNumber, name: r.name || '', written: code };
}

/* A part carried onto the customer above it under a ditto mark, of a kind that customer has never sent (owner, 30 Sep
   2026: "Samarth doesn't have clamp"). Null when the customer has sent the kind, or the part names no kind; else the
   kind, and the one client whose gauge rule covers it at this round, where exactly one does. */
function prodCarryCheck(clientId, part, rack) {
  var w = (prodPartBase(part).toUpperCase().match(/[A-Z]{3,}/) || [''])[0];
  if (!w) return null;
  if (prodClientParts(clientId).some(function(x) { return (String(x.partNumber) + ' ' + x.desc).toUpperCase().indexOf(w) >= 0; })) return null;
  var owners = {};
  if (rack > 0) prodData().gaugeRules.forEach(function(r) { if (r.family === w && (r.racks || []).indexOf(rack) >= 0 && String(r.clientId) !== String(clientId)) owners[r.clientId] = true; });
  var ids = Object.keys(owners), c = ids.length === 1 ? (S.clients || []).find(function(x) { return String(x.id) === ids[0]; }) : null;
  return c ? { family: w, clientId: c.id, name: c.name } : { family: w, clientId: null };
}

/* ---------- A code two parts end in, matched with the challans ----------
   Owner, 30 Sep 2026: a code two of the client's parts end in ("(0706)") is "checked and matched with recent IM, if
   available in the app. After a few matches it'll become clearer as both would have a different amount of them that can be
   plated in a round"; a group of codes in one figure ("(0706+3713)") is matched the same way. The client's challan lines
   ending in the code, with what is open on them and the last challan's date: the one with a challan open, or received in
   the 45 days before the day, where only one has; else the one plated before at this round on this line. Never learnt for
   the name, since the name is two parts. */
function prodCodeParts(clientId, code, date) {
  var out = {};
  (S.incomingMaterial || []).forEach(function(m) {
    if (String(m.clientId) !== String(clientId) || (date && m.challanDate > date)) return;
    (m.items || []).forEach(function(it) {
      var pn = String(it.partNumber || '').trim(), k = rateKey(pn);
      if (!pn || k.slice(-code.length) !== code) return;
      var o = out[k] || (out[k] = { partNumber: pn, open: 0, last: '', lastNo: '', lastQty: 0 });
      o.open += imLineOpen(it).qty;
      if (m.challanDate > o.last) { o.last = m.challanDate; o.lastNo = m.challanNo || ''; o.lastQty = 0; }
      if (m.challanDate === o.last) o.lastQty += Number(it.nosQty) || Number(it.qty) || 0;
    });
  });
  return Object.keys(out).map(function(k) { return out[k]; });
}
function prodPartRacks(clientId, partNumber, line) {
  var set = {}, k = rateKey(partNumber);
  prodData().entries.forEach(function(e) {
    if (e.voidedAt || e.kind !== 'plated' || e.line !== line || String(e.clientId) !== String(clientId) || !e.partNumber || rateKey(e.partNumber) !== k || e.partSrc === 'round') return;
    (e.rounds || []).forEach(function(r) { var n = r.rack || (!r.batch ? r.qty : null); if (n > 0) set[n] = true; });
  });
  return set;
}
function prodResolveCode(clientId, code, date, line, rack) {
  var c = prodCodeParts(clientId, code, date);
  if (c.length === 1) return { partNumber: c[0].partNumber, how: 'challan', open: c[0].open, lastQty: c[0].lastQty, why: 'the only part of the client’s ending in ' + code };
  if (!c.length) return null;
  var since = isoAddDays(date || localDateStr(), -45);
  var recent = c.filter(function(x) { return x.open > 0 || x.last >= since; });
  if (recent.length === 1) return { partNumber: recent[0].partNumber, how: 'challan', open: recent[0].open, lastQty: recent[0].lastQty, why: 'the one of ' + c.length + ' parts ending in ' + code + ' with a challan open or in the 45 days before' };
  var pool = recent.length ? recent : c;
  var withOpen = pool.filter(function(x) { return x.open > 0; });
  if (withOpen.length === 1) return { partNumber: withOpen[0].partNumber, how: 'challan', open: withOpen[0].open, lastQty: withOpen[0].lastQty, why: 'the one of ' + c.length + ' parts ending in ' + code + ' with a challan open' };
  // The part on the latest challan before the day (owner: "checked and matched with recent IM").
  var latest = pool.reduce(function(a, x) { return x.last > a ? x.last : a; }, '');
  var onLatest = pool.filter(function(x) { return x.last === latest; });
  if (onLatest.length === 1) return { partNumber: onLatest[0].partNumber, how: 'challan', open: onLatest[0].open, lastQty: onLatest[0].lastQty, why: 'the one of ' + c.length + ' parts ending in ' + code + ' on the latest challan' + (onLatest[0].lastNo ? ' (' + onLatest[0].lastNo + ', ' + formatDate(latest) + ')' : '') };
  if (rack > 0 && line) {
    var hit = pool.filter(function(x) { return prodPartRacks(clientId, x.partNumber, line)[rack]; });
    if (hit.length === 1) return { partNumber: hit[0].partNumber, how: 'round', open: hit[0].open, why: 'the one of ' + c.length + ' parts ending in ' + code + ' plated before at a round of ' + rack + ' on this line' };
  }
  return null;
}
function prodCodeGroup(part) {
  var m = /\(\s*(\d{3,5}(?:\s*\+\s*\d{3,5})+)\s*\)/.exec(String(part || ''));
  return m ? m[1].split('+').map(function(x) { return x.trim(); }) : null;
}
function prodEntryRack(e) {
  if (e.partRack) return e.partRack;
  var n = 0;
  (e.rounds || []).forEach(function(r) { var q = r.rack || (!r.batch ? r.qty : 0); if (q > n) n = q; });
  return n || e.rackSize || null;
}
/* For an entry with no part number yet: {partNumber, how, why}, {split: [{partNumber, open}]} for a group, or {why} to ask. */
function prodResolveEntryPart(e, rack) {
  if (e.clientId == null || e.partNumber || !e.part || e.kind === 'downtime') return null;
  var grp = prodCodeGroup(e.part);
  if (grp) {
    var parts = grp.map(function(code) { return prodResolveCode(e.clientId, code, e.date, e.line, null); });
    if (parts.some(function(x) { return !x; })) return { why: 'A figure for ' + e.part + ': not every code matched one of the client’s parts with a recent challan. Pick the parts by hand.' };
    // Shared by what is open on the challans, else by the pieces on each part's latest challan.
    var byOpen = parts.reduce(function(a, x) { return a + x.open; }, 0) > 0;
    if (!byOpen && !parts.reduce(function(a, x) { return a + x.lastQty; }, 0)) return { why: 'A figure for ' + e.part + ', and no challan of its parts to share it by. Enter each part by hand.' };
    return { split: parts.map(function(x) { return { partNumber: x.partNumber, open: byOpen ? x.open : x.lastQty }; }), by: byOpen ? 'the open challans' : 'the latest challans' };
  }
  var code = prodAliasCode(e.part);
  if (!code || prodCodeParts(e.clientId, code, e.date).length < 2) return null;
  return prodResolveCode(e.clientId, code, e.date, e.line, rack != null ? rack : prodEntryRack(e));
}

/* ---------- A round no rule names: flagged until its gauge is picked ----------
   Owner, 30 Sep 2026: "The ones that fall outside the range, raise a flag - resolvable." A run whose round size no gauge rule
   names keeps `gaugeUnknown` (the round) until a gauge is picked on it (Entries → Pick gauge). */
// A run corrected by another entry is not asked about: its correction carries the question on (P127).
function prodGaugeFlagged(e) { return !!(e && e.kind === 'plated' && !e.voidedAt && e.gaugeUnknown && !e.gauge && !prodIndex().replaced[e.id]); }
function prodGaugeChoices(e) {
  var w = (prodPartBase(e.part).toUpperCase().match(/[A-Z]+/) || [''])[0], out = [];
  var add = function(g) { g = String(g || '').toUpperCase().replace(/[×✕]/g, 'X'); if (g && out.indexOf(g) < 0) out.push(g); };
  prodData().gaugeRules.forEach(function(r) { if (String(r.clientId) === String(e.clientId) && r.family === w) (r.gauges || []).forEach(add); });
  (S.incomingMaterial || []).forEach(function(m) {
    if (String(m.clientId) !== String(e.clientId)) return;
    (m.items || []).forEach(function(it) { if ((String(it.partNumber || '') + ' ' + (it.desc || '')).toUpperCase().indexOf(w) >= 0) add(prodGaugeOf(it.partNumber, it.desc)); });
  });
  return out;
}

/* ---------- A floor name and the part it is ----------
   The register writes a part by its floor name, often with its code in brackets ("TINA(0760)", "KUDAL(0706)",
   "TINA(3303)"). A code that ends exactly one of the client's part numbers on its challans and invoices is that part: the
   entry takes it (`partNumber`) and the floor name is learnt for the client (`learn.parts`), so the name alone finds it
   next time. Two parts ending in the code are left for the owner to pick (Entries → Which part?). */
function prodClientParts(clientId) {
  var out = {};
  var master = {};
  (S.items || []).forEach(function(i) { if (i.partNumber && i.desc) master[rateKey(i.partNumber)] = i.desc; });
  var add = function(it) { var pn = String(it.partNumber || it.desc || '').trim(); if (!pn) return; var k = rateKey(pn); out[k] = out[k] || { partNumber: pn, desc: it.desc || master[k] || '', n: 0 }; out[k].n++; };
  (S.incomingMaterial || []).forEach(function(m) { if (String(m.clientId) === String(clientId)) (m.items || []).forEach(add); });
  (S.invoices || []).forEach(function(v) { if (v.status === 'active' && String(v.clientId) === String(clientId)) (v.items || []).forEach(add); });
  return Object.keys(out).map(function(k) { return out[k]; }).sort(function(a, b) { return b.n - a.n; });
}
function prodAliasCode(part) {
  var s = String(part || ''), m = /\(\s*(\d{3,5})\s*\)|[-\s](\d{4})\s*$/.exec(s);
  if (m) return m[1] || m[2];
  // A code written bare ("4706", "0760" under the client's name) is the part's code too (P127): the loads read as no part.
  m = /^\s*(\d{3,5})\s*$/.exec(s);
  return m ? m[1] : null;
}
function prodAliasName(part) { return String(part || '').replace(/[-\s]*\(\s*\d{3,5}\s*\)/, '').replace(/[-\s]+\d{4}\s*$/, '').trim(); }
function prodAliasCandidates(clientId, part) {
  var parts = prodClientParts(clientId), code = prodAliasCode(part), name = prodAliasName(part).toUpperCase();
  var byCode = code ? parts.filter(function(x) { return rateKey(x.partNumber).slice(-code.length) === code; }) : [];
  var byWord = name ? parts.filter(function(x) { return byCode.indexOf(x) < 0 && (String(x.partNumber) + ' ' + x.desc).toUpperCase().indexOf(name) >= 0; }) : [];
  // Two parts ending in the code ("Assy Bracket 3302" against a cover plate and a connector): the one whose description
  // carries every word of the name, when only one does.
  var words = name.split(/[^A-Z]+/).filter(function(w) { return w.length >= 3; });
  var byCodeWords = byCode.length > 1 && words.length ? byCode.filter(function(x) {
    var d = (String(x.partNumber) + ' ' + x.desc).toUpperCase();
    return words.every(function(w) { return d.indexOf(w) >= 0; });
  }) : [];
  return { code: code, byCode: byCode, byCodeWords: byCodeWords, byWord: byWord, all: parts };
}
function prodLearnAlias(clientId, part, gauge, partNumber, how) {
  var p = prodData(), rec = { partNumber: partNumber, gauge: gauge || '', how: how || 'set', at: Date.now() };
  p.learn.parts[prodKey(clientId, part, gauge)] = rec;
  // The name alone ("TINA" of "TINA(3303)") is learnt too, unless it was learnt as another part: one floor name for two
  // parts is ambiguous, and the name alone then finds neither. The owner's own pick wins.
  var nm = prodAliasName(part);
  if (nm && nm !== part) {
    var k2 = prodKey(clientId, nm, gauge), was = p.learn.parts[k2];
    if (how !== 'set' && was && (was.ambiguous || (was.partNumber && rateKey(was.partNumber) !== rateKey(partNumber))))
      p.learn.parts[k2] = { ambiguous: true, parts: (was.parts || [was.partNumber]).concat(was.parts && was.parts.indexOf(partNumber) >= 0 ? [] : [partNumber]), at: Date.now() };
    else p.learn.parts[k2] = rec;
  }
  prodTouch();
}
/* On entries just saved or imported: a bracketed code that names one part is learnt and taken. Returns how many. */
function prodLearnAliases(entries) {
  var n = 0, p = prodData();
  (entries || []).forEach(function(e) {
    if (e.clientId == null || !e.part || e.partNumber || e.kind === 'downtime') return;
    var known = p.learn.parts[prodKey(e.clientId, e.part, e.gauge)];
    if (known && known.partNumber) return;
    var c = prodAliasCandidates(e.clientId, e.part);
    var one = c.byCode.length === 1 ? c.byCode[0] : c.byCodeWords.length === 1 ? c.byCodeWords[0] : null;
    if (one) { prodLearnAlias(e.clientId, e.part, e.gauge, one.partNumber, c.byCode.length === 1 ? 'code' : 'code+name'); e.partNumber = one.partNumber; n++; return; }
    // Two parts end in the code: the recent challans, then the rounds, say which for this entry alone.
    var rs = prodResolveEntryPart(e);
    if (rs && rs.partNumber) { e.partNumber = rs.partNumber; e.partSrc = rs.how; n++; }
  });
  return n;
}
function prodUid(p) { return stockUid(p); }
/* Stored sparsely: an empty field is left out, so a year of entries stays small on a book written whole on every save. */
function prodSparse(e) {
  var o = {};
  Object.keys(e).forEach(function(k) {
    var v = e[k];
    if (v == null || v === '' || v === false || (Array.isArray(v) && !v.length) || k === 'issues' || k === 'clientName' || k === 'lineHint' || k === 'dots') return;
    o[k] = v;
  });
  return o;
}
function prodLive(e) { return !e.voidedAt; }
function prodClientName(id) { var c = (S.clients || []).find(function(x) { return String(x.id) === String(id); }); return c ? c.name : ''; }
/* A picker hands back text; the book's own id is what a key and a match compare against. */
function prodHeldId(v) { var c = (S.clients || []).find(function(x) { return String(x.id) === String(v); }); return c ? c.id : v; }
function prodCtx() {
  return { clients: prodClientIndex(S.clients || [], prodData().learn.clients), roster: (S.staff || []).filter(function(w) { return w.active !== false; }), today: localDateStr(),
    partOwners: prodPartOwners(), gaugeRule: prodGaugeRuleFor, gaugeHas: prodGaugeRuleHas, partRule: prodPartRuleRead, partRuleOther: prodPartRuleOther, carryCheck: prodCarryCheck, resolvePart: prodResolveEntryPart,
    night: typeof lineNightOn === 'function' ? lineNightOn : null, taught: prodData().learn.lines };
}
/* Which clients a part has come from, off the challans and invoices of the last year: part key → client ids. A load
   with no client written whose part only one client has ever sent ("LINER", "188 CD") is read as that client, amber. */
function prodPartOwners() {
  var since = isoAddDays(localDateStr(), -365), out = {};
  var add = function(cid, part) {
    if (cid == null || !part) return;
    var k = prodPartKey(part);
    if (!k || k.length < 3) return;
    var o = out[k] || (out[k] = {});
    o[cid] = true;
  };
  (S.incomingMaterial || []).forEach(function(m) { if ((m.challanDate || '') >= since) (m.items || []).forEach(function(it) { add(m.clientId, it.partNumber); add(m.clientId, it.desc); }); });
  (S.invoices || []).forEach(function(v) { if ((v.date || '') >= since && v.status !== 'cancelled') (v.items || []).forEach(function(it) { add(v.clientId, it.partNumber); }); });
  var single = {};
  Object.keys(out).forEach(function(k) { var ids = Object.keys(out[k]); if (ids.length === 1) single[k] = ids[0]; });
  return single;
}

/* ---------- Keys ---------- */
/* One key for a floor line and a challan line: the client, the part with its gauge text taken out, and the gauge.
   "CLAMP 165X83(40X6)" on a challan and "CLAMP165×83 (40×6)" on the floor are the same part at the same gauge. */
function prodPartKey(part) { return rateKey(prodPartBase(part)); }
function prodGaugeOf(part, desc) { var n = function(s) { return String(s || '').replace(/[×✕]/g, 'X'); }; return lineGauge(n(desc)) || lineGauge(n(part)); }
function prodKey(clientId, part, gauge) { return String(clientId) + '|' + prodPartKey(part) + '|' + (gauge || ''); }
/* The family level serves a line that names only the kind of part and its gauge ("SSS MEHTA / CLAMP(40×6)"): its
   first word ("CLAMP") and the gauge. Coverage at this level is stated wherever it is used. */
function prodFamilyKey(clientId, part, gauge) {
  var w = (prodPartBase(part).toUpperCase().match(/[A-Z]+/) || [''])[0];
  return String(clientId) + '|' + w + '|' + (gauge || '');
}
function prodEntryKey(e) {
  if (e.clientId == null) return null;
  // The entry's own part number (a round's rule, a code) is about this entry; a learnt name is about every entry under it.
  if (e.partNumber) return prodKey(e.clientId, e.partNumber, e.gauge);
  var map = prodData().learn.parts[prodKey(e.clientId, e.part, e.gauge)];
  if (map && map.partNumber) return prodKey(e.clientId, map.partNumber, map.gauge != null ? map.gauge : e.gauge);
  return prodKey(e.clientId, e.part, e.gauge);
}
/* A part named only by its kind and gauge ("CLAMP(40X6)", "BOX CLAMP"): no figure in it once the gauge is out. Such
   a load is matched, and its usual line read, at the family level. */
function prodIsGeneric(part) { return !/\d/.test(prodPartBase(part)); }
function prodEntryFamily(e) { return e.clientId == null ? null : prodFamilyKey(e.clientId, e.partNumber || e.part, e.gauge); }
function prodChallanKey(m, it) { return prodKey(m.clientId, it.partNumber || it.desc, prodGaugeOf(it.partNumber, it.desc)); }

/* ---------- Weight ---------- */
/* An entry's kilograms and where they came from. The client's own card first; the Items Master only for a part
   number held by one gauge (a two-gauge part averaged is right for neither); unknown is null, never 0. */
function prodKg(e) {
  if (e.unit === 'KG') return { kg: e.qty, src: 'kg' };
  if (e.unit2 === 'KG' && e.qty2 != null) return { kg: e.qty2, src: 'kg' };
  if (e.qty == null || e.unit !== 'NOS' || e.clientId == null) return { kg: null, src: null };
  var w = prodKgPerPiece(e.clientId, e.date, e.partNumber || e.part, (e.part || '') + (e.gauge ? ' (' + e.gauge + ')' : ''));
  return w ? { kg: e.qty * w.kg, src: w.src } : { kg: null, src: null };
}
/* A part's kg per piece for one client on one day: the client's own card, then Settings' part weights, then the
   Items Master where the part number is held by one gauge. Null when unknown, never a guess. */
function prodKgPerPiece(clientId, date, part, desc) {
  if (clientId == null || !part) return null;
  // Keyed as prodKey is: the part without its gauge text, and the gauge on its own. The floor writes the gauge into
  // the part ("CLAMP133×83(35×6)") and the card, the part weights and the Items Master hold the part without it, so
  // the whole text found no weight anywhere.
  var pk = prodPartKey(part), g = prodGaugeOf(part, desc);
  if (!pk) return null;
  var client = (S.clients || []).find(function(c) { return String(c.id) === String(clientId); });
  var card = ((client && client.pieceWeights) || []).find(function(r) { return prodPartKey(r.partNumber) === pk; });
  var pw = card ? getPieceWeight(client, date, card.partNumber, g ? '(' + g + ')' : '') : null;
  if (pw && pw.kg) return { kg: pw.kg, src: 'client card' };
  var idx = prodKgIndex(), rows = idx[pk] || { pw: [], it: [] };
  var pwt = prodByGauge(rows.pw, g);
  if (pwt) return { kg: pwt.kg, src: 'part weights' };
  var it = prodByGauge(rows.it, g);
  return it && it.kg ? { kg: it.kg, src: 'items' } : null;
}
/* The part weights and Items Master rows by part key, built once per pass: prodKgPerPiece runs for every entry and every
   open challan line, and keyed every weight and item afresh each time (the review, 30 Sep 2026). Kept only until the
   pass ends (the next tick), so a weight edited afterwards is never read stale. */
var _prodKgIdx = null;
function prodKgIndex() {
  if (_prodKgIdx) return _prodKgIdx;
  var gOf = function(s) { return lineGauge(String(s || '').replace(/[×✕]/g, 'X')); };
  var idx = {}, at = function(k) { return idx[k] || (idx[k] = { pw: [], it: [] }); };
  Object.keys(S.partWeights || {}).forEach(function(k) {
    if (S.partWeights[k] > 0) { var pk = prodPartKey(k); if (pk) at(pk).pw.push({ g: gOf(k), kg: S.partWeights[k] }); }
  });
  (S.items || []).forEach(function(i) {
    var pk = prodPartKey(i.partNumber);
    if (pk) at(pk).it.push({ g: rateKey(i.gauge || '') || gOf(i.partNumber), kg: i.stdWeightKg });
  });
  _prodKgIdx = idx;
  setTimeout(function() { _prodKgIdx = null; }, 0);
  return idx;
}
/* One weight among a part's rows by the card's gauge rule (cardLookup): the rows at the line's gauge, else those with
   none written; a line with no gauge takes a part held by one gauge. Two gauges left is unknown, never averaged. */
function prodByGauge(list, g) {
  var pool = g ? list.filter(function(x) { return x.g === g; }) : [];
  if (!pool.length) pool = list.filter(function(x) { return !x.g; });
  if (!pool.length && !g) pool = list;
  var gs = {};
  pool.forEach(function(x) { gs[x.g] = true; });
  return pool.length && Object.keys(gs).length === 1 ? pool[0] : null;
}

/* ---------- A plated run's weight, by every route the book holds ----------
   Owner, 9 Oct 2026, on Production's tile: "Plated, last recorded day: 7,630 NOS + 150 kg … 0.68 t known, 14% of the pieces
   weighed … is not uniform enough to draw a full picture of what happened. We have data to analyse and represent it in a
   better way." The floor counts pieces and names a part by its kind ("CLAMP", "LINER", "Z(BKT)"), and only a part named
   exactly found a weight (prodKg: the client's card, part weights, the Items Master): on the owner's book 12% of the pieces
   plated in September were weighed. A run is now weighed by the surest route the book holds, and says which (`how`):
   - written: kilograms on the run itself;
   - record: the part's kg a piece on record (prodKg), for the part the floor name was learnt as too, or, for a client billed
     by the piece, its piece rate over its ₹ a kg (the arithmetic of the Items Master's derived weights: exact for tonnage);
     or, for a name that writes one size ("clamp 165x83(40x6)"), the client's part of that size and gauge however it is
     spelt ("CLAMP 165X83 (NT)"), where the client's parts of that size and gauge weigh alike (owner, 9 Oct 2026: "Mehta's
     clamp have real weight values calculated in our data, maybe it is not linking to the production data due to part being
     unassigned");
   - challans: the challan lines In plant set the plating against (its own part, or the kind and gauge at the family level,
     oldest open first), each at its own kg a piece: its kilos over its count, its weight on record, or a piece client's
     amount over its ₹ a kg. Pieces past what those lines hold go at the same kg a piece;
   - kind: the client's own challans of that kind of part in the year before (CLAMP, LINER; BKT is BRACKET), at the run's
     gauge or the gauges its round allows: the median kg a piece by pieces, the middle 80% kept as the range (`low`, `high`);
   - default: the client's own kg a piece where nothing links the run to a part (owner, 9 Oct 2026: "Default Mehta to 0.560
     kg per unit, adjustable"), before a kind whose parts weigh wide apart (the middle 80% more than half its median across:
     Mehta's clamps of every gauge run 0.18 to 0.85 kg), after one whose agree (their pads, 0.28 to 0.31);
   - null: none of these. Never a guess past them: the pieces are named, with the move that weighs them. */
var PROD_WEIGH_NARROW = 0.5;
var PROD_WEIGH_SYN = { BKT: 'BRACKET', BRKT: 'BRACKET', BRAKET: 'BRACKET', BRACKETS: 'BRACKET', CLAMPS: 'CLAMP', CLMP: 'CLAMP' };
var PROD_WEIGH_SKIP = { NT: 1, UT: 1, NO: 1, NOS: 1, PC: 1, PCS: 1, KG: 1, KGS: 1, MM: 1, AND: 1, THE: 1, OF: 1, FOR: 1, WITH: 1, NEW: 1, OLD: 1 };
var PROD_WEIGH_DAYS = 365;
/* The words a part's kind can be read from, in order: the letters of the part (a gauge, a size and a code carry none), each
   of two letters or more, an abbreviation spelt out. */
function prodWeighKinds(text) {
  return String(text || '').toUpperCase().replace(/\(\s*\d+\s*X\s*\d+\s*\)/g, ' ').replace(/[^A-Z]+/g, ' ').split(' ')
    .filter(function(w) { return w.length >= 2 && !PROD_WEIGH_SKIP[w]; }).map(function(w) { return PROD_WEIGH_SYN[w] || w; });
}
/* A challan line's kg a piece, or null: its kilos over its count, its weight on record, a piece client's amount over its
   ₹ a kg (no override: an override is a negotiated figure with no weight in it). */
function prodLineKgPc(m, it, client) {
  var unit = it.unit || 'KG';
  if (unit === 'KG' && it.nosQty > 0 && it.qty > 0) return { kg: it.qty / it.nosQty, src: 'challan' };
  if (unit !== 'NOS' || !(it.qty > 0)) return null;
  var w = prodKgPerPiece(m.clientId, m.challanDate, it.partNumber || it.desc, it.desc);
  if (w && w.kg > 0) return w;
  if (client && client.billingMode === 'piece' && it.amount > 0) {
    var ri = getLineItemRate(client, m.challanDate || localDateStr(), it.partNumber);
    if (!ri._override && ri.ratePerKg > 0) return { kg: it.amount / it.qty / ri.ratePerKg, src: 'rate card' };
  }
  return null;
}
/* What the weighing reads, worked out once a book: In plant's attribution of every run to its challan lines, and the
   clients' challan lines by kind. Kept until the book changes (a save moves _bookWrites, a new book is a new S). */
var _prodWeighIdx = null;
function prodWeighIndex() {
  var p = prodData();
  if (_prodWeighIdx && _prodWeighIdx.s === S && _prodWeighIdx.w === _bookWrites && _prodWeighIdx.v === _prodVer && _prodWeighIdx.p === p) return _prodWeighIdx;
  var clients = {};
  (S.clients || []).forEach(function(c) { clients[String(c.id)] = c; });
  // Each run's share of the challan lines In plant set it against: [{pcs, kg}] (kg null where the line has no weight).
  var alloc = {}, plant = prodInPlant({});
  (plant.lines || []).forEach(function(r) {
    var lu = r.R.NOS != null ? 'NOS' : 'KG', w = null;
    if (lu === 'NOS') w = r.it.unit === 'KG' && r.kpp ? r.kpp : prodLineKgPc(r.m, r.it, clients[String(r.m.clientId)]);
    r.A.L.forEach(function(a) {
      if (!a.e || !a.e.id || a.e.unit !== 'NOS') return;
      var list = alloc[a.e.id] || (alloc[a.e.id] = []);
      // A line held in kilos took the run's pieces through its kg a piece (In plant's own conversion).
      if (lu === 'KG') { if (r.kpp && r.kpp.kg > 0) list.push({ pcs: a.q / r.kpp.kg, kg: a.q }); }
      else list.push({ pcs: a.q, kg: w ? a.q * w.kg : null });
    });
  });
  // Every client's challan lines with a kg a piece, by kind: {clientId|KIND: [{date, g, kg, pcs}]}; and by the size a part
  // writes (cpPartIdentity): {clientId|165X83: [{g, kg, name}]}.
  var kinds = {}, sizes = {};
  (S.incomingMaterial || []).forEach(function(m) {
    if (m.clientId == null) return;
    var c = clients[String(m.clientId)];
    (m.items || []).forEach(function(it, li) {
      var w = prodLineKgPc(m, it, c);
      if (!w || !(w.kg > 0) || w.kg > 100) return;
      var pcs = (it.unit || 'KG') === 'KG' ? it.nosQty : it.qty;
      var g = prodGaugeOf(it.partNumber, it.desc), seen = {}, idn = cpPartIdentity(it.partNumber || '', it.desc || '');
      if (PROD_SIZE_RE.test(idn.base)) (sizes[m.clientId + '|' + idn.base] = sizes[m.clientId + '|' + idn.base] || []).push({ g: idn.gauge || g, kg: w.kg, name: it.partNumber || it.desc || '' });
      prodWeighKinds(it.partNumber).concat(prodWeighKinds(it.desc)).forEach(function(k) {
        if (seen[k]) return;
        seen[k] = true;
        (kinds[m.clientId + '|' + k] = kinds[m.clientId + '|' + k] || []).push({ date: m.challanDate || '', g: g, kg: w.kg, pcs: pcs, lid: m.id + '#' + li, pn: it.partNumber || it.desc || '' });
      });
    });
  });
  _prodWeighIdx = { s: S, w: _bookWrites, v: _prodVer, p: p, alloc: alloc, kinds: kinds, sizes: sizes, byId: {} };
  return _prodWeighIdx;
}
/* The median and the middle 80% of kg a piece over lines, each counted by its pieces. */
function prodWeighSpread(rows) {
  var list = rows.slice().sort(function(a, b) { return a.kg - b.kg; }), tot = list.reduce(function(s, x) { return s + x.pcs; }, 0);
  var at = function(q) { var run = 0; for (var i = 0; i < list.length; i++) { run += list[i].pcs; if (run >= q * tot) return list[i].kg; } return list[list.length - 1].kg; };
  return { kg: at(0.5), low: at(0.1), high: at(0.9), n: list.length };
}
/* The part a run's floor name was learnt as, or null. */
function prodWeighLearnt(e) {
  if (e.partNumber || e.clientId == null || !e.part) return null;
  var map = prodData().learn.parts[prodKey(e.clientId, e.part, e.gauge)];
  return map && map.partNumber ? map.partNumber : null;
}
function prodWeigh(e) {
  if (!e || e.qty == null) return { kg: null, how: null };
  var w0 = prodKg(e);
  if (w0.kg != null) return { kg: w0.kg, how: w0.src === 'kg' ? 'written' : 'record', src: w0.src };
  if (e.unit !== 'NOS' || e.clientId == null) return { kg: null, how: null };
  var idx = prodWeighIndex();
  if (e.id && idx.byId[e.id]) return idx.byId[e.id];
  var res = prodWeighOf(e, idx);
  if (e.id) idx.byId[e.id] = res;
  return res;
}
function prodWeighOf(e, idx) {
  var client = (S.clients || []).find(function(c) { return String(c.id) === String(e.clientId); }) || null;
  var desc = (e.part || '') + (e.gauge ? ' (' + e.gauge + ')' : '');
  // On record: the part the name was learnt as, then a piece client's rate card for the part.
  var pn = e.partNumber || prodWeighLearnt(e) || e.part;
  if (pn !== (e.partNumber || e.part)) {
    var wl = prodKgPerPiece(e.clientId, e.date, pn, desc);
    if (wl && wl.kg > 0) return { kg: e.qty * wl.kg, how: 'record', src: wl.src + ', as ' + pn, kgPc: wl.kg };
  }
  if (client && client.billingMode === 'piece') {
    var pr = getPieceRate(client, e.date, pn, desc), per = clientLadderRate(client, e.date);
    if (pr && pr.rate > 0 && per > 0) return { kg: e.qty * pr.rate / per, how: 'record', src: 'rate card', kgPc: pr.rate / per };
  }
  var bySize = prodWeighBySize(e, idx);
  if (bySize) return bySize;
  // From the challans the plating was set against.
  var al = idx.alloc[e.id] || [], pcs = 0, kg = 0;
  al.forEach(function(a) { if (a.kg != null) { pcs += a.pcs; kg += a.kg; } });
  if (pcs > 0.0005 && kg > 0) return { kg: e.qty * kg / pcs, how: 'challans', src: 'challans', kgPc: kg / pcs, part: Math.min(1, pcs / e.qty) };
  // By its kind: the client's challans of that kind, at its gauge (or the gauges its round allows), in the year before.
  var gs = e.gauge ? [e.gauge] : (e.gaugeOptions || []), from = isoAddDays(e.date, -PROD_WEIGH_DAYS), to = isoAddDays(e.date, 1);
  var words = prodWeighKinds(e.partNumber || e.part), kind = null;
  // A round a series rule names: the usual weight of that series' parts (the 150 series of Mehta's pads at 0.28 to 0.31 kg),
  // over every kind the rule covers, never the floor word's own kind (their LINER is their pads and liners both).
  var ser = prodSeriesFor(e);
  if (ser) {
    var seenL = {}, srows = [];
    (ser.kinds || []).forEach(function(kd) {
      (idx.kinds[e.clientId + '|' + kd] || []).forEach(function(x) {
        if (seenL[x.lid] || x.date < from || x.date > to || !prodSeriesPart(ser, x.pn)) return;
        seenL[x.lid] = true; srows.push(x);
      });
    });
    if (srows.length >= 2) {
      var ss = prodWeighSpread(srows);
      kind = { kg: e.qty * ss.kg, how: 'kind', src: ser.name || ser.family, kgPc: ss.kg, low: e.qty * ss.low, high: e.qty * ss.high, lines: ss.n, gauges: gs.slice(), spread: ss.kg > 0 ? (ss.high - ss.low) / ss.kg : null, series: ser.id };
    }
    words = [];
  }
  for (var i = 0; i < words.length; i++) {
    var rows = (idx.kinds[e.clientId + '|' + words[i]] || []).filter(function(x) {
      return x.date >= from && x.date <= to && (!gs.length || gs.indexOf(x.g) >= 0 || (e.gauge && !x.g));
    });
    if (rows.length < 2) continue;
    var sp = prodWeighSpread(rows);
    kind = { kg: e.qty * sp.kg, how: 'kind', src: words[i], kgPc: sp.kg, low: e.qty * sp.low, high: e.qty * sp.high, lines: sp.n, gauges: gs.slice(), spread: sp.kg > 0 ? (sp.high - sp.low) / sp.kg : null };
    break;
  }
  // The client's own default a piece (owner, 9 Oct 2026: "Default Mehta to 0.560 kg per unit, adjustable"), set on the client:
  // before a kind whose parts weigh wide apart, after one whose parts agree.
  var dk = client ? +client.defaultKgPc : 0;
  if (dk > 0 && dk <= 100 && (!kind || !(kind.spread <= PROD_WEIGH_NARROW))) return { kg: e.qty * dk, how: 'default', src: 'the client’s default', kgPc: dk };
  return kind || { kg: null, how: null };
}
/* A floor name that writes one size is the client's part of that size and gauge, however each is spelt: "clamp
   165x83(40x6)" is CLAMP 165X83 (NT) at 40X6. Its weight where every one of the client's parts of that size (and gauge, where
   the run or its round says one) weighs within 5% of the others; two products of one size are never guessed between. A
   name writing several sizes ("CLAMP 85X81, 101X81, 133X81") names no one part and is left to the routes after. */
var PROD_SIZE_RE = /^\d{2,4}X\d{2,4}(X\d{1,4})?$/;
function prodWeighBySize(e, idx) {
  if (e.clientId == null) return null;
  var text = String(e.partNumber || e.part || '').toUpperCase().replace(/[×✕*]/g, 'X');
  if ((text.replace(/\([^)]*\)/g, ' ').match(/\d{2,4}\s*X\s*\d{2,4}/g) || []).length !== 1) return null;
  var idn = cpPartIdentity(e.partNumber || e.part || '', e.part || '');
  if (!PROD_SIZE_RE.test(idn.base)) return null;
  var gs = e.gauge ? [e.gauge] : idn.gauge ? [idn.gauge] : (e.gaugeOptions || []);
  var rows = (idx.sizes[e.clientId + '|' + idn.base] || []).filter(function(r) { return !gs.length || gs.indexOf(r.g) >= 0; });
  if (!rows.length) return null;
  var kgs = rows.map(function(r) { return r.kg; }), lo = Math.min.apply(null, kgs), hi = Math.max.apply(null, kgs);
  if (!(lo > 0) || hi > lo * 1.05) return null;
  var kg = numMedian(kgs);
  return { kg: e.qty * kg, how: 'record', src: 'its size: ' + rows[0].name, kgPc: kg };
}
/* A counted plated run in pieces that no route weighs (Entries' "Not weighed", the To-do's follow-up). */
function prodIsUnweighed(e, idx) {
  idx = idx || prodIndex();
  return !!e && e.kind === 'plated' && !e.voidedAt && e.unit === 'NOS' && e.qty != null && !!idx.countedSet[e.id] && prodWeigh(e).kg == null;
}
/* A plated weight said one way everywhere: tonnes from a tonne, kilograms under it; "≈" where any of it is estimated, "≥"
   where pieces nothing weighs are left out of it (the figure is then the least it can be). */
function prodKgFig(kg, est, atLeast) {
  if (!(kg > 0)) return '';
  return (atLeast ? '≥ ' : est ? '≈ ' : '') + (kg >= 1000 ? formatNum(kg / 1000, 2) + ' t' : formatNum(kg, 0) + ' kg');
}
/* A weight the app worked out, not the part's own: the challans' share, the client's default, the kind's usual ("≈"). */
function prodWeighEst(w) { return !!w && (w.how === 'challans' || w.how === 'default' || w.how === 'kind'); }

/* ---------- The index (derived on read, never stored) ---------- */
/* Keyed on the version bumped by every write AND the identity of S.production, so a GitHub pull or a Settings
   import (adoptState replaces S whole) can never leave a stale index behind. */
var _prodVer = 0, _prodIdx = null;
function prodTouch() { _prodVer++; _prodIdx = null; }
function prodIndex() {
  var p = prodData();
  if (_prodIdx && _prodIdx.ver === _prodVer && _prodIdx.store === p && _prodIdx.n === p.entries.length) return _prodIdx;
  var live = p.entries.filter(prodLive);
  var replaced = {};
  live.forEach(function(e) { if (e.replaces) replaced[e.replaces] = e.id; });
  var byId = {};
  p.entries.forEach(function(e) { byId[e.id] = e; });
  var counted = prodCountPlated(live, replaced, byId);
  var idx = { ver: _prodVer, store: p, n: p.entries.length, live: live, byId: byId, replaced: replaced, counted: counted.counted, also: counted.also, countedSet: counted.set, countWhy: counted.why };
  var tw = prodRegisterTwins(counted.counted, byId);
  idx.twin = tw.twin; idx.twinSkip = tw.skip;
  idx.usual = prodUsualLines(idx);
  idx.racks = prodRackSizes(idx);
  idx.match = prodMatchAll(idx);
  _prodIdx = idx;
  return idx;
}

/* Which plated entries measure a line's output. Per (date, line, general|ot) the complete records are ranked
   register → relay; a standalone hand entry fills a slot neither covers, and a hand entry that `replaces`
   one takes that record's basis and place. The others are ALSO REPORTED: shown, never added or netted — the
   register is one row per jig load on one line, the relay one figure per block, and they measure different
   populations. On a day with the supervisor's whole-day barrel list, an in-roll barrel OT block is also reported
   beside it (the owner could not say which the list covers, 28 Sep 2026).

   A standalone hand entry of a client the slot's register (or relay) holds no run of is other work, and counts beside it
   (owner, 4 Nov 2026: a client typed by hand on a shift whose register page never named it had been left out, and could not
   be moved). Where the client is on the register, it is the same work told twice, and stays also reported. The owner's own
   word on an entry wins either way (`countSet: {how: 'count' | 'leave', at, by}`, prodCountSet). `why` says which rule
   placed each entry, for the row that explains it (prodCountWhyText). */
function prodCountPlated(live, replaced, byId) {
  var groups = {}, counted = [], also = [], set = {}, why = {}, named = {}, namedReg = {};
  live.forEach(function(e) {
    if (e.kind !== 'plated' || replaced[e.id]) return;
    var basis = e.replaces && byId[e.replaces] ? (byId[e.replaces].basis || 'hand') : (e.basis || 'hand');
    var sg = e.slot === 'ot' ? 'ot' : 'general';
    var k = e.date + '|' + (e.line || '-') + '|' + sg;
    // A correction of a hand entry is a hand entry still: judged by its client as the run it replaces was (a correction of a run
    // counted beside the register had fallen out of the count).
    var x = { e: e, basis: basis, standalone: basis === 'hand' };
    (groups[k] = groups[k] || []).push(x);
    // The clients the day's register and messages name on the line, over both slots and the barrel's day list (Vulcanus M-1, M-2:
    // a register run is split at 5 PM and a hand run typed on the other slot read as other work): by id, and by the name written
    // (M-4, H-1: a run read with no client of the book, or a firm held twice, is still the client its name says).
    if (!x.standalone) {
      var nk = e.date + '|' + (e.line || '-'), key = prodCountNameKey(e.clientId != null ? prodClientName(e.clientId) || e.client : e.client);
      // Twice: every record the day's line holds (what a hand run is set against), and the register's alone (what a message run
      // is set against: owner, 5 Nov 2026).
      [named, basis === 'register' ? namedReg : null].forEach(function(m) {
        if (!m) return;
        var n = m[nk] || (m[nk] = { ids: {}, names: [], blind: false });
        if (e.clientId != null) n.ids[String(e.clientId)] = true;
        if (key) n.names.push(key);
        // A run read with no client of the book: its name may be a spelling the book does not hold, so it may be any client's.
        if (e.clientId == null) n.blind = true;
      });
    }
  });
  var barrelDay = {};
  live.forEach(function(e) { if (e.kind === 'plated' && e.line === 'barrel' && e.slot === 'day' && !replaced[e.id]) barrelDay[e.date] = true; });
  Object.keys(groups).forEach(function(k) {
    var g = groups[k], best = 0;
    g.forEach(function(x) { if (!x.standalone) best = Math.max(best, PROD_BASIS_RANK[x.basis] || 1); });
    var parts = k.split('|'), none = { ids: {}, names: [], blind: false }, n = named[parts[0] + '|' + parts[1]] || none, nr = namedReg[parts[0] + '|' + parts[1]] || none;
    var holds = function(m, x) {
      var hk = prodCountNameKey(prodClientName(x.e.clientId) || x.e.client);
      return !!(m.ids[String(x.e.clientId)] || (hk && m.names.some(function(nm) { return prodCountNameSame(nm, hk); })));
    };
    g.forEach(function(x) {
      var keep, w;
      if (!best) { keep = true; w = 'only'; }
      // A run of the supervisor's message, of a client the register never names on the line that day, is work the register did not
      // write: it waits for the owner's approval, then counts (owner, 5 Nov 2026: "Wait for approval and then added towards
      // plating"). Approved is Count it (`countSet`), declined Leave it out; a run naming no client stays outranked.
      else if (x.basis === 'relay' && best === PROD_BASIS_RANK.register && x.e.clientId != null && !holds(nr, x)) { keep = false; w = 'await'; }
      else if (!x.standalone) { keep = (PROD_BASIS_RANK[x.basis] || 1) === best; w = keep ? 'rank' : 'outranked'; }
      else if (x.e.clientId == null) { keep = false; w = 'noclient'; }
      else {
        if (holds(n, x)) { keep = false; w = 'same'; }
        // A register run naming no client may be this one (Vulcanus H-1): left out, Count it offered.
        else if (n.blind) { keep = false; w = 'unsure'; }
        else { keep = true; w = 'other'; }
      }
      if (keep && parts[1] === 'barrel' && parts[2] === 'ot' && barrelDay[parts[0]] && x.basis === 'relay') { keep = false; w = 'barrelday'; }
      var cs = x.e.countSet;
      if (cs && (cs.how === 'count' || cs.how === 'leave')) { keep = cs.how === 'count'; w = 'set'; }
      why[x.e.id] = { how: w, basis: x.basis, best: best, blind: w === 'await' && nr.blind };
      if (keep) { counted.push(x.e); set[x.e.id] = true; } else also.push(x.e);
    });
  });
  return { counted: counted, also: also, set: set, why: why };
}
/* A client's name as the count compares it: its letters, its legal ending dropped (PVT, LTD, PRIVATE, LIMITED, CO). */
function prodCountNameKey(name) {
  var k = relayKey(String(name || '').toUpperCase().replace(/\b(PVT|PRIVATE|LTD|LIMITED|CO|COMPANY|P)\b\.?/g, ' '));
  return k.length >= 3 ? k : '';
}
/* Two names one client: alike, or one the start of the other (a register writes the short form). */
function prodCountNameSame(a, b) { return a === b || (Math.min(a.length, b.length) >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)); }
/* What placed an entry in or out of the count, in words (the row's fold and the pane). */
var PROD_BASIS_WORD = { 3: 'the register', 2: 'the supervisor’s message', 1: 'an entry by hand' };
function prodCountWhyText(e, idx) {
  var w = idx.countWhy && idx.countWhy[e.id];
  if (!w || e.voidedAt || e.kind !== 'plated') return null;
  var by = PROD_BASIS_WORD[w.best] || 'another record', counted = !!idx.countedSet[e.id];
  if (w.how === 'set') {
    var cs = e.countSet || {};
    return { counted: counted, set: true, text: (counted ? 'Added: set by hand' : 'Left out: set by hand') + (cs.by ? ', ' + cs.by : '') + (cs.at ? ', ' + formatDate(isoOf(new Date(cs.at))) : '') + '. The rule no longer decides it.' };
  }
  if (w.how === 'other') return { counted: true, text: 'Added beside ' + by + ': it holds no run of this client on this line that day.' };
  if (w.how === 'same') return { counted: false, text: 'Not added: ' + by + ' holds a run of this client on this line that day, so this is taken as the same work.' };
  if (w.how === 'noclient') return { counted: false, text: 'Not added: ' + by + ' counts this shift, and this run names no client.' };
  if (w.how === 'unsure') return { counted: false, text: 'Not added: ' + by + ' holds a run naming no client on this day, which may be this work. Count it if it is not.' };
  if (w.how === 'await') return { counted: false, await: true, text: 'Waiting for your approval: the register holds no run of this client on this line that day, so this may be work it did not write' +
    (w.blind ? ' (it holds a run naming no client, which may be this one)' : '') + '. Add to plating once checked, or leave it out.' };
  if (w.how === 'outranked') return { counted: false, text: 'Not added: ' + by + ' counts this shift.' };
  if (w.how === 'barrelday') return { counted: false, text: 'Not added: the supervisor’s barrel list counts the whole day.' };
  return null;
}
/* The owner's word on whether a run counts: 'count', 'leave', or null to put it back to the rule. */
async function prodCountSet(id, how) {
  var e = prodIndex().byId[id];
  if (!e || e.kind !== 'plated' || e.voidedAt) return;
  if (!grdOk('voids') && !(await guardAsk('voids', how ? (how === 'count' ? 'count a run' : 'leave a run out') : 'put a run back to the rule'))) return;
  e = prodIndex().byId[id];
  if (!e || e.voidedAt) return;
  if (how) e.countSet = { how: how, at: Date.now(), by: stockBy() }; else delete e.countSet;
  prodTouch();
  saveState();
  renderProduction();
  showToast(how === 'count' ? 'Added to the day’s plating' : how === 'leave' ? 'Left out of the day’s plating' : 'Counted by the rule again', 'success');
}

/* One run saved twice from two register sources (owner, 4 Nov 2026: two photos of one page, or a photo and the page typed on
   Mine, both count, and the day read double). Counted register runs of one day, line, unit (a barrel's batches run side by side:
   Vulcanus H-2) and client, the same figure in the same unit, whose times overlap (touching is not overlapping, L-1), from two
   different pages, photos, messages or imports (a correction is its root's source, M-5; one import's rows are one source, H-3),
   are copies: said on each, never one dropped (which is the owner's: void one). Copies cluster (two photos and a page are three,
   L-3). `twin[id]` is the cluster's other ids; `twinSkip[id]` the copies after the first saved, left out of the 60-day measures
   (pace, a tank's load) until the owner settles them (M-3). A pair the owner kept (`twinOk` on either, naming the other) is not
   raised. */
function prodRegisterTwins(counted, byId) {
  var by = {}, twin = {}, skip = {};
  counted.forEach(function(e) {
    if (e.basis !== 'register' || e.qty == null || e.clientId == null || e.voidedAt) return;
    var k = e.date + '|' + (e.line || '-') + '|' + (e.unitId || e.barrel || '') + '|' + String(e.clientId) + '|' + e.qty + '|' + (e.unit || '');
    (by[k] = by[k] || []).push(e);
  });
  var clock = function(t) { var m = t ? _hhmm(t) : null; return m == null ? null : m < PROD_DAY_START ? m + 1440 : m; };
  var span = function(e) { var a = clock(e.time), b = clock(e.to); if (a == null) a = b; if (b == null) b = a; return a == null ? null : [a, b < a ? b + 1440 : b]; };
  var root = function(e) { return prodRoot(e, byId); };
  var src = function(e) { var r = root(e) || e; return r.pageId ? 'page:' + r.pageId : r.photoId ? 'photo:' + r.photoId : r.importId ? 'imp:' + r.importId : r.msgHash ? 'msg:' + r.msgHash : 'id:' + r.id; };
  var meet = function(a, b) { var sa = span(a), sb = span(b); if (!sa || !sb) return false; return Math.max(sa[0], sb[0]) < Math.min(sa[1], sb[1]) || (sa[0] === sb[0] && sa[1] === sb[1]); };
  // Kept apart by the owner, compared root to root: a correction of either run keeps the word (Cipher M-1). The word is read off
  // the run and its root alike, since a correction may carry it.
  var kept = function(a, b) {
    var ra = root(a) || a, rb = root(b) || b, oka = prodTwinOkIds(a).concat(prodTwinOkIds(ra)), okb = prodTwinOkIds(b).concat(prodTwinOkIds(rb));
    return oka.indexOf(rb.id) >= 0 || oka.indexOf(b.id) >= 0 || okb.indexOf(ra.id) >= 0 || okb.indexOf(a.id) >= 0;
  };
  Object.keys(by).forEach(function(k) {
    var g = by[k];
    if (g.length < 2) return;
    for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) {
      var a = g[i], b = g[j];
      if (src(a) === src(b) || kept(a, b) || !meet(a, b)) continue;
      (twin[a.id] = twin[a.id] || []).push(b.id); (twin[b.id] = twin[b.id] || []).push(a.id);
    }
    // The first saved of each cluster stands in the measures; the copies after it wait.
    var inCl = g.filter(function(e) { return twin[e.id]; }).sort(function(x, y) { return (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1); });
    var seen = {};
    inCl.forEach(function(e) {
      if (seen[e.id]) return;
      var stack = [e.id], cl = [];
      while (stack.length) { var id = stack.pop(); if (seen[id]) continue; seen[id] = true; cl.push(id); (twin[id] || []).forEach(function(o) { if (!seen[o]) stack.push(o); }); }
      // A copy is a run of another source than the first saved: two runs of one photo joined through a third are two runs (Cipher L-7).
      var first = src(e);
      cl.forEach(function(id) { if (id !== e.id && byId && byId[id] && src(byId[id]) !== first) skip[id] = true; });
    });
  });
  return { twin: twin, skip: skip };
}
/* An entry's first record: a correction followed back to the run it corrects. */
function prodRoot(e, byId) { var n = 0; while (e && e.replaces && byId && byId[e.replaces] && n++ < 20) e = byId[e.replaces]; return e; }
/* The runs an entry was kept apart from (`twinOk: {ids, at, by}`; an older `id` read as one). */
function prodTwinOkIds(e) { var t = e && e.twinOk; return !t ? [] : Array.isArray(t.ids) ? t.ids : t.id ? [t.id] : []; }
function prodTwinOf(e, idx) { idx = idx || prodIndex(); var t = idx.twin[e.id]; return t && t.length ? idx.byId[t[0]] || null : null; }
function prodTwinsOf(e, idx) { idx = idx || prodIndex(); return (idx.twin[e.id] || []).map(function(id) { return idx.byId[id]; }).filter(Boolean); }
/* Two runs the check paired that are two runs (the same figure of one client twice on a shift): kept apart for good. */
async function prodTwinOk(id) {
  var idx = prodIndex(), e = idx.byId[id], os = e ? prodTwinsOf(e, idx) : [];
  if (!e || !os.length) return;
  if (!grdOk('voids') && !(await guardAsk('voids', 'keep two runs'))) return;
  e = prodIndex().byId[id];
  if (!e) return;
  // This run is kept apart from every copy it was paired with; the copies left may still be one run saved twice, and stay paired.
  var at = Date.now(), who = stockBy();
  // Written as roots: the word holds when either run is corrected (Cipher M-1).
  var byId = prodIndex().byId;
  e.twinOk = { ids: prodTwinOkIds(e).concat(os.map(function(o) { return (prodRoot(o, byId) || o).id; })).filter(function(id, i, a) { return a.indexOf(id) === i; }), at: at, by: who };
  prodTouch();
  saveState();
  renderProduction();
  showToast('Kept as two runs', 'success');
}

/* The usual line of a part: distinct days on each line, from plated entries whose line was WRITTEN or SET — never
   an inferred one, so the pattern cannot feed itself. Usual at 5+ days with 80%+ on one line. */
function prodUsualLines(idx) {
  var days = {};
  idx.counted.forEach(function(e) {
    if (!e.line || (e.lineSrc !== 'written' && e.lineSrc !== 'set')) return;
    [prodEntryKey(e), prodEntryFamily(e) && 'F:' + prodEntryFamily(e)].forEach(function(k) {
      if (!k) return;
      var d = days[k] || (days[k] = {});
      (d[e.line] = d[e.line] || {})[e.date] = true;
    });
  });
  var out = {};
  Object.keys(days).forEach(function(k) {
    var counts = {}, total = 0, top = null;
    Object.keys(days[k]).forEach(function(l) { counts[l] = Object.keys(days[k][l]).length; total += counts[l]; if (!top || counts[l] > counts[top]) top = l; });
    var share = total ? counts[top] / total : 0;
    out[k] = { line: top, days: counts[top], total: total, share: share, counts: counts,
      kind: total >= PROD_USUAL_DAYS && share >= PROD_USUAL_SHARE ? 'usual' : share >= 0.6 ? 'mostly' : 'moves' };
  });
  return out;
}
function prodUsualLine(key) { return (prodIndex().usual || {})[key] || null; }

/* A named part's usual round on a line: the size the register counts most for it there, from 5 rounds with that size half
   of them. A run naming only a kind of part has none: a kind mixes sizes whose racks differ (Mehta's clamps run 150 or 120 a
   round by gauge, and 72 of a larger one). */
function prodUsualRack(e) {
  if (!e.line || e.clientId == null) return null;
  var named = !!e.partNumber;
  if (!named) { var map = prodData().learn.parts[prodKey(e.clientId, e.part, e.gauge)]; named = !!(map && map.partNumber); }
  if (!named) return null;
  var seen = prodIndex().racks[e.line + '|' + prodEntryKey(e)] || {}, total = 0, top = null;
  Object.keys(seen).forEach(function(z) { total += seen[z]; if (top == null || seen[z] > seen[top]) top = +z; });
  return total >= 5 && top != null && seen[top] >= total / 2 ? top : null;
}
/* Rack sizes seen per line and part, counted over rounds actually counted (a START or struck round is not). */
function prodRackSizes(idx) {
  var out = {};
  idx.counted.forEach(function(e) {
    if (!e.line) return;
    var k = e.line + '|' + (prodEntryKey(e) || '');
    var o = out[k] || (out[k] = {});
    // A round's own figure is a rack; a batch's (an END row's "96×7+5") is a total, whose rack is its written factor.
    (e.rounds || []).forEach(function(r) {
      if (r.struck || r.start) return;
      if (r.rack) o[r.rack] = (o[r.rack] || 0) + (r.n || 1);
      else if (!r.batch && r.qty > 0) o[r.qty] = (o[r.qty] || 0) + 1;
    });
    if (e.rackSize && e.racks) o[e.rackSize] = (o[e.rackSize] || 0) + e.racks;
  });
  return out;
}

/* A register read against the rack sizes this book has seen on that line for that part. A size never counted
   there (with three or more rounds on record) is amber: a misread figure or a new jig, the photo decides. A round of
   half the usual rack on VAT A2 is only said (the line runs half racks of the long parts). Adds to each row's issues. */
function prodRackCheck(rd, line) {
  line = line !== undefined ? line : rd && rd.line;
  if (!rd || !line) return rd;
  var racks = prodIndex().racks;
  rd.runs.forEach(function(run) {
    if (run.clientId == null) return;
    var seen = racks[line + '|' + prodEntryKey(run)] || {}, sizes = Object.keys(seen).map(Number), total = 0, top = null;
    sizes.forEach(function(z) { total += seen[z]; if (top == null || seen[z] > seen[top]) top = z; });
    if (total < 3) return;
    (run.rows || []).forEach(function(row) {
      var z = row.rackSize || (row.batch ? null : row.qty);
      if (!z || row.start || seen[z] || (row.rackSize == null && row.rounds == null && row.qty != null && row.qty !== Math.round(row.qty))) return;
      if (line === 'vat-a2' && top && Math.abs(z * 2 - top) < 0.5) row.issues.push({ tone: 'info', code: 'halfrack', text: 'Half the usual rack of ' + top + ' on VAT A2.' });
      else if (!row.rackSize && !row.rounds) row.issues.push({ tone: 'amber', code: 'rack', text: z + ' has not been seen as a round of this part on ' + PROD_LINE_LABEL[line] + ' (usually ' + top + '). Check it against the photo.' });
      else if (row.rackSize && !seen[row.rackSize]) row.issues.push({ tone: 'amber', code: 'rack', text: 'A rack of ' + row.rackSize + ' has not been seen for this part on ' + PROD_LINE_LABEL[line] + ' (usually ' + top + ').' });
    });
  });
  return rd;
}

/* A pickled load → the plating it became: the same part, plated the same day at or after the pickling time (less
   half an hour), or the next working day before noon; earliest first until the load's quantity is reached, or up
   to the next load of the part when no quantity was written. What this infers — the line, a missing quantity — is
   SHOWN, never stored; `set.matchIds` is the owner's own answer and wins. */
function prodMatchAll(idx) {
  var plated = {}, pickled = {}, out = {}, used = {};
  // A plated entry sits in its part's pool and its family's; a load draws from its part's, or its family's when it
  // names only the kind of part. One `used` across both, so no plating is claimed twice. Named parts go first.
  idx.counted.forEach(function(e) {
    var k = prodEntryKey(e), f = prodEntryFamily(e);
    if (k) (plated[k] = plated[k] || []).push(e);
    if (f) (plated['F:' + f] = plated['F:' + f] || []).push(e);
  });
  idx.live.forEach(function(e) {
    if (e.kind !== 'pickled' || idx.replaced[e.id]) return;
    var k = prodIsGeneric(e.partNumber || e.part) ? (prodEntryFamily(e) && 'F:' + prodEntryFamily(e)) : prodEntryKey(e);
    if (k) (pickled[k] = pickled[k] || []).push(e);
  });
  var cmp = function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.time || '').localeCompare(String(b.time || '')); };
  Object.keys(pickled).sort(function(a, b) { return (a.indexOf('F:') === 0) - (b.indexOf('F:') === 0); }).forEach(function(k) {
    var loads = pickled[k].sort(cmp), pool = (plated[k] || []).slice().sort(cmp);
    loads.forEach(function(load, li) {
      if (load.set && load.set.matchIds !== undefined) {
        var ids = load.set.matchIds || [];
        out[load.id] = prodMatchResult(ids.map(function(id) { return idx.byId[id]; }).filter(Boolean), load, true);
        ids.forEach(function(id) { used[id] = true; });
        return;
      }
      var next = loads[li + 1];
      var got = [], sum = 0;
      pool.forEach(function(p) {
        if (used[p.id]) return;
        if (load.qty != null && load.unit === p.unit && sum >= load.qty) return;
        if (!prodMatchWindow(load, p)) return;
        if (load.qty == null && next && cmp(p, next) >= 0 && (next.date === p.date)) return;
        got.push(p); used[p.id] = true;
        if (p.unit === load.unit && p.qty != null) sum += p.qty;
      });
      out[load.id] = prodMatchResult(got, load, false);
    });
  });
  // A load its part linked to nothing (docs/ENTRY_FACES.md, F2): the register writes a part as the floor names it, often its
  // kind alone ("CLAMP", the gauge read off its round as one of a few) or a code ("KUDAL(0706)"), and a load entered on a face
  // names the book's part ("CLAMP 165X83 (NT)", "9001 0000 0706"). Such a load takes, in the same window, a run of its client
  // sharing a 4-digit code with it, else a run of its kind at a gauge that fits (a run's gauges read off its round included,
  // which the family's key above cannot hold); a named load only a run naming its kind alone, never a run naming another part.
  // Never a run linked above, so no link a part or a family made moves. Measured on the owner's book (the material-flow study,
  // 10 Oct 2026): the part alone linked 26 of 165 loads, the client, the code and the kind 140.
  var byClient = {};
  idx.counted.forEach(function(p) { if (p.clientId != null) (byClient[String(p.clientId)] = byClient[String(p.clientId)] || []).push(p); });
  Object.keys(byClient).forEach(function(c) { byClient[c].sort(cmp); });
  var codes = function(e) { return (String((e.part || '') + ' ' + (e.partNumber || '')).match(/\d+/g) || []).filter(function(x) { return x.length === 4; }); };
  // The floor writes a client's pads and liners as LINER (the series rules, prodSeriesFor): one kind for the match.
  var kinds = function(e) { return prodWeighKinds((e.part || '') + ' ' + (e.partNumber || '')).map(function(k) { return PROD_MATCH_SYN[k] || k; }); };
  var fits = function(load, p) {
    if (!load.gauge) return true;
    if (p.gauge) return p.gauge === load.gauge;
    return !(p.gaugeOptions && p.gaugeOptions.length) || p.gaugeOptions.indexOf(load.gauge) >= 0;
  };
  idx.live.filter(function(e) {
    var m = out[e.id];
    return e.kind === 'pickled' && e.clientId != null && !idx.replaced[e.id] && m && !m.set && !m.ids.length;
  }).sort(cmp).forEach(function(load) {
    var lc = codes(load), lk = kinds(load), generic = prodIsGeneric(load.partNumber || load.part);
    var cand = (byClient[String(load.clientId)] || []).filter(function(p) { return !used[p.id] && prodMatchWindow(load, p) && fits(load, p); });
    var by = 'code', pool = lc.length ? cand.filter(function(p) { return codes(p).some(function(c) { return lc.indexOf(c) >= 0; }); }) : [];
    if (!pool.length && lk.length) {
      by = 'kind';
      pool = cand.filter(function(p) { return (generic || prodIsGeneric(p.partNumber || p.part)) && kinds(p).some(function(k) { return lk.indexOf(k) >= 0; }); });
    }
    if (!pool.length) return;
    var got = [], sum = 0;
    // To the load's quantity, as above; a load with no quantity takes the first run alone, since nothing says where it ends.
    pool.forEach(function(p) {
      if (used[p.id] || (got.length && (load.qty == null || (load.unit === p.unit && sum >= load.qty)))) return;
      got.push(p); used[p.id] = true;
      if (p.unit === load.unit && p.qty != null) sum += p.qty;
    });
    out[load.id] = prodMatchResult(got, load, false);
    out[load.id].by = by;
  });
  return out;
}
var PROD_MATCH_SYN = { PAD: 'LINER', PADS: 'LINER', LINEAR: 'LINER', LINERS: 'LINER' };
/* The matcher's window: the same day from half an hour before the load, or the next working day before noon. */
function prodMatchWindow(load, p) {
  var nextWd = isoAddDays(load.date, new Date(load.date + 'T00:00:00').getDay() === 6 ? 2 : 1);
  var sameDay = p.date === load.date && (!p.time || !load.time || relayParseHhmm(p.time) >= relayParseHhmm(load.time) - 30);
  return sameDay || (p.date === nextWd && (!p.time || relayParseHhmm(p.time) < 720));
}
function prodMatchResult(list, load, set) {
  var lines = {}, qty = 0, unitOk = true;
  list.forEach(function(p) { if (p.line) lines[p.line] = true; if (p.qty != null && p.unit === load.unit) qty += p.qty; else unitOk = false; });
  var ls = Object.keys(lines);
  return { ids: list.map(function(p) { return p.id; }), lines: ls, line: ls.length === 1 ? ls[0] : null, split: ls.length > 1, qty: list.length && unitOk ? qty : null, set: set };
}

/* A pickled load's line as the page shows it: written or set, else inferred from its plating, else unknown with
   the usual line of its part as a hint (a chip the owner taps; never applied by itself). */
function prodLoadLine(e) {
  if (e.line) return { line: e.line, how: e.lineSrc === 'set' ? 'set' : 'written' };
  var m = prodIndex().match[e.id];
  if (m && m.line) return { line: m.line, how: 'plating' };
  if (m && m.split) return { line: null, how: 'split', lines: m.lines };
  var k = prodIsGeneric(e.partNumber || e.part) ? (prodEntryFamily(e) && 'F:' + prodEntryFamily(e)) : prodEntryKey(e);
  var u = k ? prodUsualLine(k) : null;
  return { line: null, how: 'unknown', hint: u && u.kind === 'usual' ? u : null, family: !!(k && k.indexOf('F:') === 0) };
}

/* ---------- Where the pickling hand says a load is going, against where it was plated ----------
   Owner, 17 Nov 2026: "[The pickling hand] gives us Pickling data, he should also be able to give us data whether the pickled material is going to
   VAT A1, VAT A2 or one the barrels. That should feed into our data and we can cross check hand written production against it, if it
   starts aligning we can skip one step and get reliable data." The load carries his word (`dest`, written on Mine, in his message or by
   hand), kept apart from the line the owner sets (`line`) and from the line read off its plating (prodMatchAll), so the two can be
   compared; nothing is inferred from it yet. Which step it may replace is the owner's to decide on the measure below (17 Nov 2026). */
function prodLoadDest(e) {
  if (!e || e.kind !== 'pickled' || !e.dest) return null;
  var m = prodIndex().match[e.id];
  if (m && m.line) return { dest: e.dest, plated: m.line, verdict: m.line === e.dest ? 'agree' : 'differ' };
  if (m && m.split) return { dest: e.dest, plated: null, lines: m.lines, verdict: m.lines.indexOf(e.dest) >= 0 ? 'split' : 'differ' };
  return { dest: e.dest, plated: null, verdict: 'unmatched' };
}
/* The measure: over `days` to today, the loads pickled, those he gave a line for, those a plating was found for, and how many agree;
   by the line he named and by week (Monday). A load re-pickled counts as any other. A load with no plating found is neither agreement
   nor disagreement: it is said apart, since the barrel keeps no register. */
function prodDestCheck(days) {
  var idx = prodIndex(), today = localDateStr(), from = isoAddDays(today, -((days || 56) - 1));
  var out = { from: from, to: today, loads: 0, given: 0, matched: 0, agree: 0, differ: 0, split: 0, unmatched: 0, byLine: {}, weeks: {}, differs: [] };
  PROD_LINES.forEach(function(l) { out.byLine[l] = { given: 0, matched: 0, agree: 0 }; });
  idx.live.forEach(function(e) {
    if (e.kind !== 'pickled' || idx.replaced[e.id] || e.date < from || e.date > today) return;
    out.loads++;
    var d = prodLoadDest(e);
    if (!d || !out.byLine[d.dest]) return;
    out.given++; out.byLine[d.dest].given++;
    var wd = new Date(e.date + 'T00:00:00').getDay(), mon = isoAddDays(e.date, -((wd + 6) % 7));
    var w = out.weeks[mon] = out.weeks[mon] || { mon: mon, given: 0, matched: 0, agree: 0 };
    w.given++;
    out[d.verdict]++;
    if (d.verdict === 'unmatched') return;
    out.matched++; out.byLine[d.dest].matched++; w.matched++;
    if (d.verdict === 'agree') { out.byLine[d.dest].agree++; w.agree++; }
    else if (d.verdict === 'differ') out.differs.push(e);
  });
  out.weeks = Object.keys(out.weeks).sort().map(function(k) { return out.weeks[k]; });
  return out;
}

/* A day's power cuts, as one list. The pickling hand's messages and the register's power log report the same cut
   twice, a minute or two apart. A cut from one source is joined to a cut from ANOTHER source that overlaps it or began
   within ten minutes of it (the earliest cut, the latest return); two cuts in one source are two cuts, however close
   (25 Sep's log: 11:16–11:21 and 11:26–12:00). So a cut is never counted twice, and never merged away. */
function prodDowntimeDay(date) {
  // The source is the log or message a cut was read from. An imported entry keeps its own photo or message where the
  // file carries one; else the file and what reported it (the register, the pickling hand) stand in, since one file
  // holds every report of a cut and keying on the file alone counted one cut twice.
  var list = prodIndex().live.filter(function(e) { return e.kind === 'downtime' && e.date === date && relayParseHhmm(e.time) != null; })
    // A cut entered on Mine is one of the day's log (`logId`): two close cuts entered there are two, as two in one photo are.
    .map(function(e) { return { from: relayParseHhmm(e.time), to: relayParseHhmm(e.to), ids: [e.id], srcs: [e.photoId || e.pasteId || e.logId || (e.importId ? e.importId + '|' + (e.basis || '') : e.id)] }; })
    .sort(function(a, b) { return a.from - b.from; });
  var out = [];
  list.forEach(function(x) {
    var hit = out.find(function(y) {
      return y.srcs.indexOf(x.srcs[0]) < 0 && (Math.abs(x.from - y.from) <= 10 || (y.to != null && x.from <= y.to && (x.to == null || x.to >= y.from)));
    });
    if (hit) {
      hit.ids = hit.ids.concat(x.ids); hit.srcs = hit.srcs.concat(x.srcs);
      if (x.from < hit.from) hit.from = x.from;
      if (x.to != null && (hit.to == null || x.to > hit.to)) hit.to = x.to;
      return;
    }
    out.push(x);
  });
  return out.sort(function(a, b) { return a.from - b.from; }).map(function(x) {
    return { time: prodHhmm(x.from), to: x.to == null ? null : prodHhmm(x.to), min: x.to != null && x.to > x.from ? x.to - x.from : 0, ids: x.ids, reports: x.srcs.length };
  });
}

/* ---------- Record coverage ---------- */
/* A line-day is recorded when a counted plated entry exists for it. A day nobody recorded is a gap, never 0. */
function prodLineDays(from, to) {
  var out = {};
  PROD_LINES.forEach(function(l) { out[l] = {}; });
  prodIndex().counted.forEach(function(e) { if (e.line && out[e.line] && e.date >= from && e.date <= to) out[e.line][e.date] = true; });
  return out;
}
function prodCoverage(from, to) {
  var wd = statsWorkingDays(from, to), ld = prodLineDays(from, to), res = {};
  PROD_LINES.forEach(function(l) {
    var n = Object.keys(ld[l]).length, last = Object.keys(ld[l]).sort().pop() || null;
    res[l] = { days: n, of: wd, share: wd ? n / wd : 0, last: last };
  });
  return res;
}
/* The lines with a general-shift record counted, by day: {date: {line: true}}. */
function prodGeneralLines() {
  var gen = {};
  prodIndex().counted.forEach(function(e) { if (e.slot !== 'ot' && e.line) (gen[e.date] = gen[e.date] || {})[e.line] = true; });
  return gen;
}
/* The plating lines a day's marks put heads on: {line: true}. */
function prodStaffedLines(day) {
  var staffed = {};
  if (!day || !day.marks) return staffed;
  Object.keys(day.marks).forEach(function(id) {
    var mk = day.marks[id];
    // A hand in for the night (shifts.js) is no head of the general shift: the line's night is its own.
    if (!mk || (mk.st && mk.st !== 'P' && mk.st !== 'H') || (typeof attMarkOnNight === 'function' && attMarkOnNight(mk))) return;
    var a = mk.area || '';
    if (a === 'vat-a1' || a === 'vat-a2' || a === 'barrel') staffed[a] = true;
  });
  return staffed;
}
/* A complete day: attendance recorded, and every line that had heads that day has a general-shift record. */
function prodCompleteDays(from, to) {
  var att = S.attendance || {}, out = [];
  var gen = prodGeneralLines();
  for (var d = from, g = 0; d <= to && g < 400; d = isoAddDays(d, 1), g++) {
    var day = att[d];
    if (!day || !day.marks) continue;
    var lines = Object.keys(prodStaffedLines(day));
    if (!lines.length) continue;
    if (lines.every(function(l) { return gen[d] && gen[d][l]; })) out.push(d);
  }
  return out;
}

/* Plated output of a line on a day: the pieces and the kilograms, each run weighed by the surest route the book holds
   (prodWeigh): `by` the kilograms by route, `est` those estimated (from the challans or by kind), `low` / `high` the range the
   kind estimates allow, `unweighed` the pieces no route weighs. Rework is named apart (it counts as work). */
function prodDayLine(date, line) {
  var r = { nos: 0, kg: 0, pieces: 0, weighedPieces: 0, unweighed: 0, rounds: 0, entries: [], rework: 0,
    by: { written: 0, record: 0, challans: 0, 'default': 0, kind: 0 }, est: 0, low: 0, high: 0, kgWritten: 0, kgRounds: 0, roundsWeighed: 0, kgFull: 0, racked: {} };
  // A round two runs share (a row of the register written "MEHTA+GENERAL / LINER+188CD / 39+50") is in each run at the same
  // time: each share is part of one round, so it is full by what the round held, never part-full by its own share.
  var at = {};
  prodIndex().counted.forEach(function(e) {
    if (e.date !== date || e.line !== line || e.qty == null) return;
    var seen = {};
    (e.rounds || []).forEach(function(x) { if (!x.struck && x.time && !seen[x.time]) { seen[x.time] = true; at[x.time] = (at[x.time] || 0) + 1; } });
  });
  prodIndex().counted.forEach(function(e) {
    if (e.date !== date || e.line !== line || e.qty == null) return;
    r.entries.push(e);
    if (e.rework) r.rework++;
    var w = prodWeigh(e);
    if (e.unit === 'NOS') { r.nos += e.qty; r.pieces += e.qty; if (w.kg != null) r.weighedPieces += e.qty; else r.unweighed += e.qty; }
    else if (e.unit === 'KG') r.kgWritten += e.qty;
    if (w.kg != null) {
      r.kg += w.kg; r.by[w.how] += w.kg;
      r.low += w.low != null ? w.low : w.kg; r.high += w.high != null ? w.high : w.kg;
      if (prodWeighEst(w)) r.est += w.kg;
    }
    // A batch written as racks × rounds ("96×7+5", an END row) is its rounds, not one; a round shared by k runs is 1/k in each.
    var n = 0;
    (e.rounds || []).forEach(function(x) { if (!x.struck) n += x.n > 0 ? x.n : at[x.time] > 1 ? 1 / at[x.time] : 1; });
    if (!e.rounds && e.racks) n += e.racks;
    r.rounds += n;
    // The kilos of the runs whose rounds were counted, with those rounds: a round's load is read over these alone, since a
    // run written without its rounds (a slot typed as text, the barrel list) adds kilos and no round.
    if (n > 0) {
      // At full racks: each round at its part's fullest, the run's own fullest round (the rack a batch writes, the part's rule)
      // or the part's usual round on the line where that is more, so what a round holds splits into how full the racks were
      // and what the parts weigh (owner, 9 Oct 2026: "We'll do both").
      var full = Math.max(prodEntryRack(e) || 0, prodUsualRack(e) || 0) || (e.qty / n), cap = Math.max(e.qty, n * full);
      // Round by round where the rounds carry the run's pieces: a shared round is full as it was.
      var rq = (e.rounds || []).filter(function(x) { return !x.struck; }), qs = rq.reduce(function(t, x) { return t + (x.qty > 0 ? x.qty : 0); }, 0);
      if (rq.length && Math.abs(qs - e.qty) < 0.5) cap = Math.max(e.qty, rq.reduce(function(t, x) {
        var q = x.qty > 0 ? x.qty : 0;
        return t + (at[x.time] > 1 ? q : Math.max(q, (x.n > 0 ? x.n : 1) * full));
      }, 0));
      if (w.kg != null) { r.kgRounds += w.kg; r.roundsWeighed += n; r.kgFull += e.qty > 0 ? w.kg / e.qty * cap : w.kg; }
      // Each part's rounds, for the parts run at part-full racks: the pieces against the pieces full racks hold.
      if (e.unit === 'NOS' && e.qty > 0) {
        var pk = (e.clientId != null ? String(e.clientId) : '?' + (e.client || '')) + '|' + (e.partNumber || e.part || '');
        var rp = r.racked[pk] || (r.racked[pk] = { clientId: e.clientId, client: e.client || '', part: e.partNumber || e.part || '', gauge: e.gauge || '', n: 0, qty: 0, cap: 0, kgLost: 0, fulls: {} });
        rp.n += n; rp.qty += e.qty; rp.cap += cap; rp.fulls[Math.round(full)] = true;
        if (w.kg != null) rp.kgLost += (cap - e.qty) * w.kg / e.qty;
      }
    }
  });
  r.weighedShare = r.pieces ? r.weighedPieces / r.pieces : 1;
  // Shares of a round add up to whole rounds; a third three times is not exactly one in floating point.
  r.rounds = Math.round(r.rounds * 1000) / 1000; r.roundsWeighed = Math.round(r.roundsWeighed * 1000) / 1000;
  return r;
}
/* A day's plating over the three lines, as Production's tile reads it (Overview; Floor → Day): the tonnes are the figure
   only where 90% of the pieces are weighed, else the pieces are (with any kilo lines' kg). `lines` holds each line with
   a record that day. */
function prodDayPlated(date) {
  var o = { kg: 0, nos: 0, weighed: 0, kgLines: 0, est: 0, unweighed: 0, lines: {} };
  PROD_LINES.forEach(function(l) {
    var r = prodDayLine(date, l);
    o.kg += r.kg; o.nos += r.nos; o.weighed += r.weighedPieces; o.kgLines += r.kgWritten; o.est += r.est; o.unweighed += r.unweighed;
    if (r.entries.length) o.lines[l] = true;
  });
  o.share = o.nos ? o.weighed / o.nos : 1;
  o.whole = o.share >= 0.9;
  // One unit: the tonnes, "≈" where any run is estimated; only a day nothing weighs is its pieces.
  o.text = o.kg > 0 ? prodKgFig(o.kg, o.est > 0.0005, o.unweighed > 0) : Math.round(o.nos).toLocaleString('en-IN') + ' NOS';
  o.sub = prodPlatedSub(o.nos, o.kgLines, o.kg, o.est, o.unweighed);
  return o;
}
/* What a plated figure rests on, in a line: what was recorded, how much of the weight is estimated, what nothing weighs. */
function prodPlatedSub(pieces, kgWritten, kg, est, unweighed) {
  var rec = [pieces ? Math.round(pieces).toLocaleString('en-IN') + ' pieces' : '', kgWritten ? formatNum(kgWritten, 0) + ' kg' : ''].filter(Boolean).join(' and ');
  return [rec ? rec + ' recorded' : '', !(kg > 0) ? '' : est > 0.0005 ? Math.round(est / kg * 100) + '% of the weight estimated' : unweighed ? '' : 'every run weighed',
    unweighed ? Math.round(unweighed).toLocaleString('en-IN') + ' pieces not weighed' : ''].filter(Boolean).join(' · ');
}
/* ---------- A day's plating, the whole picture ----------
   One figure in one unit for the day, with how much of it is estimated, each line's runs on the clock, the clients, the
   pieces nothing weighs (named, with the move that weighs them), the cuts and the loads; against two shifts' capacity and
   the plant's usual day. Read by Production's day card (prodview.js), Floor → Day and Pulse; worked out, never stored. */
function prodDayPicture(date) {
  var pic = { date: date, lines: {}, ran: [], kg: 0, est: 0, low: 0, high: 0, pieces: 0, kgWritten: 0, unweighed: 0, runs: 0,
    by: { written: 0, record: 0, challans: 0, 'default': 0, kind: 0 }, clients: [], names: [], dflt: [], spans: {}, from: null, to: null };
  var clients = {}, names = {}, dflt = {};
  PROD_LINES.forEach(function(l) {
    var r = prodDayLine(date, l);
    pic.lines[l] = r;
    pic.spans[l] = [];
    if (!r.entries.length) return;
    pic.ran.push(l);
    pic.kg += r.kg; pic.est += r.est; pic.low += r.low; pic.high += r.high; pic.pieces += r.pieces; pic.kgWritten += r.kgWritten;
    pic.unweighed += r.unweighed; pic.runs += r.entries.length;
    Object.keys(r.by).forEach(function(k) { pic.by[k] += r.by[k]; });
    r.entries.forEach(function(e) {
      var w = prodWeigh(e), ck = e.clientId != null ? String(e.clientId) : '?' + (e.client || '');
      var c = clients[ck] || (clients[ck] = { clientId: e.clientId, name: e.clientId != null ? prodClientName(e.clientId) || e.client || '' : e.client || 'No client written', kg: 0, est: 0, pieces: 0, kgWritten: 0, unweighed: 0 });
      if (w.kg != null) { c.kg += w.kg; if (prodWeighEst(w)) c.est += w.kg; }
      // A run weighed at its client's default: named with the client, so the default can be checked and changed.
      if (w.how === 'default') { var dd = dflt[ck] || (dflt[ck] = { clientId: e.clientId, client: c.name, kgPc: w.kgPc, pieces: 0, kg: 0 }); dd.pieces += e.qty; dd.kg += w.kg; }
      if (e.unit === 'NOS') { c.pieces += e.qty; if (w.kg == null) c.unweighed += e.qty; } else if (e.unit === 'KG') c.kgWritten += e.qty;
      if (w.kg == null && e.unit === 'NOS') {
        var nk = ck + '|' + String(e.part || '').toUpperCase();
        var n = names[nk] || (names[nk] = { clientId: e.clientId, client: c.name, part: e.part || '', pieces: 0, id: e.id, lines: [] });
        n.pieces += e.qty;
        if (l && n.lines.indexOf(l) < 0) n.lines.push(l);
      }
      // On the clock: a run from its start to its last round; one with no time (the barrel list is the whole day's) is not drawn.
      var a = relayParseHhmm(e.time), b = relayParseHhmm(e.to);
      if (a == null) return;
      if (a < PROD_DAY_START) a += 1440;
      if (b == null) b = a; else { if (b < PROD_DAY_START) b += 1440; if (b < a) b += 1440; }
      pic.spans[l].push({ from: a, to: b, e: e });
      if (pic.from == null || a < pic.from) pic.from = a;
      if (pic.to == null || b > pic.to) pic.to = b;
    });
  });
  pic.clients = Object.keys(clients).map(function(k) { return clients[k]; }).sort(function(a, b) { return b.kg - a.kg || b.pieces - a.pieces; });
  pic.names = Object.keys(names).map(function(k) { return names[k]; }).sort(function(a, b) { return b.pieces - a.pieces; });
  pic.dflt = Object.keys(dflt).map(function(k) { return dflt[k]; }).sort(function(a, b) { return b.kg - a.kg; });
  // The lines that had heads on the general shift and no record of it: the day's figure is short of them.
  var att = (S.attendance || {})[date], staffed = prodStaffedLines(att), gen = prodGeneralLines()[date] || {};
  pic.attendance = !!(att && att.marks && Object.keys(att.marks).length);
  pic.missing = PROD_LINES.filter(function(l) { return staffed[l] && !gen[l]; });
  pic.weighedShare = pic.pieces ? (pic.pieces - pic.unweighed) / pic.pieces : 1;
  pic.cuts = typeof powerCuts === 'function' ? powerCuts(date, date) : [];
  pic.loads = prodDayLoads(date).length;
  pic.capacity = Math.max(STATS_CAPACITY_KG_DAY, typeof statsCapacityKg === "function" ? statsCapacityKg(date, date) : 0);
  pic.usual = prodUsualDay(date);
  // Each line's units on the day (the plant register) and its heads against the day's number (Floor → Day's own reading).
  var byArea = {};
  if (pic.attendance && typeof areaStats === 'function') areaStats(date, date).rows.forEach(function(a) { byArea[a.id] = a; });
  pic.equip = {}; pic.crew = {};
  PROD_LINES.forEach(function(l) {
    if (typeof pltCapacity === 'function') { var cap = pltCapacity(l, date); if (cap.n) pic.equip[l] = cap; }
    var fl = typeof FLR_LINES !== 'undefined' ? FLR_LINES.find(function(x) { return x.id === l; }) : null;
    if (fl && pic.attendance) pic.crew[l] = flrStaffing(date, fl, byArea, true);
  });
  // What the day's work is worth at the rates on record (what it will bill), and the labour the day's record holds.
  pic.worth = prodDayWorth(date);
  pic.labour = pic.attendance && typeof labourForRange === 'function' ? labourForRange(date, date).total : null;
  return pic;
}
/* What a day's plating is worth at its clients' rates on record: a piece client's part at its piece rate, a run in kilos at
   the client's ₹ a kg, a run in pieces at the client's ₹ a kg over its weight (estimated where the weight is). Rework is
   not billed and is left out (owner, 28 Sep 2026). `line` keeps one line's runs (owner, 10 Oct 2026: "As we are calculating
   production, why don't we calculate the earnings?"). {amount, est, runs priced, unpriced: pieces with no rate (a run with
   no client written among them), unpricedKg: kilos written with none, names: what is not priced, by client and floor name;
   kg and amountKg: the kilos of the priced runs that have a weight and what they earned, so a rupee a kilo is read over the
   same runs as its kilos, never over a piece-priced run nothing weighs; kgEst: some of those kilos estimated, so the rupee a
   kilo is too, though a piece rate's amount is exact; pieces and kgWritten: the work it was read over}. */
function prodDayWorth(date, line) {
  var o = { amount: 0, est: false, unpriced: 0, unpricedKg: 0, runs: 0, kg: 0, amountKg: 0, kgEst: false, pieces: 0, kgWritten: 0, names: [] };
  var names = {};
  var miss = function(e, client) {
    if (e.unit === 'NOS') o.unpriced += e.qty; else if (e.unit === 'KG') o.unpricedKg += e.qty;
    var k = (e.clientId != null ? String(e.clientId) : '?' + (e.client || '')) + '|' + String(e.part || '').toUpperCase();
    var n = names[k] || (names[k] = { clientId: client ? client.id : null, client: client ? client.name : e.client || 'No client written', part: e.part || '', pieces: 0, kg: 0, id: e.id });
    if (e.unit === 'NOS') n.pieces += e.qty; else if (e.unit === 'KG') n.kg += e.qty;
  };
  prodIndex().counted.forEach(function(e) {
    if (e.date !== date || e.kind !== 'plated' || e.qty == null || e.rework || (line && e.line !== line)) return;
    if (e.unit === 'NOS') o.pieces += e.qty; else if (e.unit === 'KG') o.kgWritten += e.qty;
    var client = e.clientId == null ? null : (S.clients || []).find(function(c) { return String(c.id) === String(e.clientId); });
    if (!client) { miss(e, null); return; }
    var pn = e.partNumber || prodWeighLearnt(e) || e.part || '', desc = (e.part || '') + (e.gauge ? ' (' + e.gauge + ')' : '');
    var rr = getRateOnRecord(client, e.date, { partNumber: pn, desc: desc, unit: e.unit === 'KG' ? 'KG' : 'NOS' });
    var w = prodWeigh(e), amt = null, est = false;
    if (rr && rr.rate > 0 && rr.fits !== false) {
      if (rr.unit === 'piece' && e.unit === 'NOS') amt = rr.rate * e.qty;
      else if (rr.unit === 'kg' && w.kg != null) { amt = rr.rate * w.kg; est = prodWeighEst(w); }
    }
    if (amt == null) {
      var per = clientLadderRate(client, e.date);
      if (per > 0 && w.kg != null) { amt = per * w.kg; est = prodWeighEst(w); }
    }
    if (amt == null) { miss(e, client); return; }
    if (est) o.est = true;
    o.amount += amt; o.runs++;
    if (w.kg != null && w.kg > 0) { o.kg += w.kg; o.amountKg += amt; if (prodWeighEst(w)) o.kgEst = true; }
  });
  o.amount = gstRound(o.amount); o.amountKg = gstRound(o.amountKg);
  o.names = Object.keys(names).map(function(k) { return names[k]; }).sort(function(a, b) { return b.pieces - a.pieces || b.kg - a.kg; });
  // The share of the work with a rate: the pieces and the kilos written each, the lower of the two.
  o.pricedShare = Math.min(o.pieces ? 1 - o.unpriced / o.pieces : 1, o.kgWritten ? 1 - o.unpricedKg / o.kgWritten : 1);
  return o;
}
/* ---------- A line against its usual day and its week against the four before ----------
   Owner, 10 Oct 2026, on Floor's day: "corrections and comparisons are missing". A line's day in a few figures (what it plated
   and what it earned), kept until the book changes, so a line's sixty days are read once: its usual day is the median of them,
   and its week to the day is set against the same days of the four weeks before. */
var _prodDaySum = null;
function _prodDayMemo() {
  var p = prodData();
  if (!_prodDaySum || _prodDaySum.s !== S || _prodDaySum.w !== _bookWrites || _prodDaySum.v !== _prodVer || _prodDaySum.p !== p) _prodDaySum = { s: S, w: _bookWrites, v: _prodVer, p: p, m: {} };
  return _prodDaySum.m;
}
function prodLineDaySum(date, line) {
  var memo = _prodDayMemo(), k = 'd|' + date + '|' + line;
  if (memo[k]) return memo[k];
  var r = prodDayLine(date, line), wo = prodDayWorth(date, line);
  return (memo[k] = { runs: r.entries.length, kg: r.kg, est: r.est > 0.0005, pieces: r.pieces, unweighed: r.unweighed, weighed: r.weighedShare,
    worth: wo.amount, worthEst: wo.est, priced: wo.runs, unpriced: wo.unpriced, unpricedKg: wo.unpricedKg, pricedShare: wo.pricedShare, kgPriced: wo.kg, kgPricedEst: wo.kgEst, amountKg: wo.amountKg });
}
/* A line's usual day before this one: the median of its recorded days in the 60 before it, five at least: its kilos over the days
   with nine tenths of their pieces weighed (the plant's usual day's rule, prodUsualDay), its earnings over the days with nine
   tenths of the work priced. {kg, kgDays, worth, worthDays}; a figure null where fewer than five days qualify. */
function prodLineUsual(line, date) {
  var memo = _prodDayMemo(), key = 'u|' + date + '|' + line;
  if (memo[key]) return memo[key];
  var from = isoAddDays(date, -60), days = {}, kgs = [], worths = [];
  prodIndex().counted.forEach(function(e) { if (e.kind === 'plated' && e.line === line && e.date >= from && e.date < date) days[e.date] = true; });
  Object.keys(days).forEach(function(d) {
    var x = prodLineDaySum(d, line);
    if (x.kg > 0 && x.weighed >= 0.9) kgs.push(x.kg);
    if (x.worth > 0 && x.pricedShare >= 0.9) worths.push(x.worth);
  });
  return (memo[key] = { kg: kgs.length >= 5 ? numMedian(kgs) : null, kgDays: kgs.length, worth: worths.length >= 5 ? gstRound(numMedian(worths)) : null, worthDays: worths.length });
}
/* A line's pay week to the day (Sunday on) against the same days of the four weeks before: the kilos and the earnings, each a
   recorded day's average, since a day with no record is a gap, never a zero (the record began partway through a week, and a
   week's total would read that week low). The day still running is left out of both sides (it reads low until it ends), so on a
   week's first day there is nothing yet. A week before counts with nine tenths of its pieces weighed (for its earnings: of its
   work priced); the four are taken together over the weeks that count, two at least. `line` null is the three lines together,
   a day recorded on any of them. */
function prodLineWeek(line, day) {
  var memo = _prodDayMemo(), key = 'w|' + day + '|' + (line || '');
  if (memo[key] !== undefined) return memo[key];
  var today = localDateStr(), ws = attWeekStartOf(day), end = day < today ? day : isoAddDays(today, -1);
  if (end < ws) return (memo[key] = null);
  var n = isoDaysBetween(ws, end), lines = line ? [line] : PROD_LINES;
  var sum = function(from) {
    var o = { runs: 0, days: 0, kg: 0, est: false, pieces: 0, unweighed: 0, worth: 0, worthEst: false, worthDays: 0, workPcs: 0, unpriced: 0 };
    for (var k = 0; k <= n; k++) {
      var d = isoAddDays(from, k), any = false, priced = false;
      lines.forEach(function(l) {
        var x = prodLineDaySum(d, l);
        if (!x.runs) return;
        any = true; o.runs += x.runs; o.kg += x.kg; o.est = o.est || x.est; o.pieces += x.pieces; o.unweighed += x.unweighed;
        if (x.priced) priced = true;
        o.worth += x.worth; o.worthEst = o.worthEst || x.worthEst;
        // The share priced, a day's lines weighing as their pieces (one, a line in kilos only).
        var wgt = x.pieces || 1; o.workPcs += wgt; o.unpriced += wgt * (1 - x.pricedShare);
      });
      if (any) o.days++;
      if (priced) o.worthDays++;
    }
    o.weighed = o.pieces ? 1 - o.unweighed / o.pieces : 1;
    o.priced = o.workPcs ? 1 - o.unpriced / o.workPcs : 1;
    o.worth = gstRound(o.worth);
    o.kgDay = o.days ? o.kg / o.days : null;
    o.worthDay = o.worthDays ? o.worth / o.worthDays : null;
    return o;
  };
  var cur = sum(ws), before = [1, 2, 3, 4].map(function(w) { return sum(isoAddDays(ws, -7 * w)); });
  var kgB = before.filter(function(b) { return b.days && b.weighed >= 0.9; }), wB = before.filter(function(b) { return b.worthDays && b.priced >= 0.9 && b.worth > 0; });
  var per = function(list, f, d) { var t = list.reduce(function(a, b) { return a + b[f]; }, 0), dd = list.reduce(function(a, b) { return a + b[d]; }, 0); return dd ? t / dd : null; };
  return (memo[key] = { from: ws, to: end, cur: cur,
    kgDayBefore: kgB.length >= 2 ? per(kgB, 'kg', 'days') : null, kgWeeks: kgB.length,
    worthDayBefore: wB.length >= 2 ? per(wB, 'worth', 'worthDays') : null, worthWeeks: wB.length });
}
/* What a kilo costs the plant as of a day, to set the day's earnings against: the live cost over the 90 days to it (Stats' own,
   on the invoices' weighed kilos), else the full cost typed in Settings. {perKg, live, from, to}; null with neither. Kept a day at
   a time until the book changes: Lines' week asks for seven days in a draw, and one kept day worked the live cost out every time. */
var _prodCostRef = null;
function prodCostRef(date) {
  if (!_prodCostRef || _prodCostRef.s !== S || _prodCostRef.w !== _bookWrites) _prodCostRef = { s: S, w: _bookWrites, m: {} };
  if (Object.prototype.hasOwnProperty.call(_prodCostRef.m, date)) return _prodCostRef.m[date];
  var from = isoAddDays(date, -89), v = null;
  var inv = statsInvoices().filter(function(i) { return i.date && i.date >= from && i.date <= date; });
  var w = inv.length ? weighLines(inv) : { kg: 0 };
  if (w.kg > 0) { try { var c = liveCost(from, date, w.kg); if (c && c.perKg > 0) v = { perKg: c.perKg, live: true, from: from, to: date }; } catch (e) { v = null; } }
  if (!v && S.defaultCostPerKg > 0) v = { perKg: Number(S.defaultCostPerKg), live: false, from: from, to: date };
  _prodCostRef.m[date] = v;
  return v;
}
var PROD_DAY_START = 360;   // the shop's day on the clock: 6 AM, when the morning block starts, to 6 AM the next
/* The plant's usual day before this one: the median kilograms of the recorded days in the 60 before it, each with nine
   tenths of its pieces weighed (a day mostly unweighed would read low), and at least five of them. Null otherwise. */
function prodUsualDay(date) {
  var from = isoAddDays(date, -60), days = {};
  prodIndex().counted.forEach(function(e) { if (e.kind === 'plated' && e.date >= from && e.date < date) days[e.date] = true; });
  var kgs = Object.keys(days).map(function(d) {
    var kg = 0, pcs = 0, un = 0;
    PROD_LINES.forEach(function(l) { var r = prodDayLine(d, l); kg += r.kg; pcs += r.pieces; un += r.unweighed; });
    return pcs && un / pcs > 0.1 ? null : kg;
  }).filter(function(x) { return x != null && x > 0; });
  return kgs.length >= 5 ? numMedian(kgs) : null;
}
/* A day under its usual: under four fifths of it, one judge for the day card ("Under a usual day") and Home's Plated each day
   (its light days). False where no usual day is known. */
var PROD_DAY_UNDER = 0.8;
function prodDayUnder(kg, usual) { return usual != null && usual > 0 && kg != null && kg < usual * PROD_DAY_UNDER; }

/* ---------- A line's efficiency on a day ----------
   Owner, 9 Oct 2026: "where it says VAT A1 did a particular amount of production, calculate its efficiency as well, we can
   do a follow up if needed. That is how the colour code of the gradient for cards in this tab will be decided. Barrel is
   also a special case as 50% of it is down." What the line plated against what its working units could plate in the time it
   ran, every input said so it can be checked:
   - a round: the kg a round of the line's units working that day (the plant register, read as found before it was set up);
     the share of the line's kg a round that stood down is said, and half or more down colours the card. Once what a tank
     takes a round is firm on the register (prodTankLoad), it is that times the tanks working, in place of the kg typed;
   - how long a round takes: the line's own pace (the planner's: set, else the register's rounds over three months, else
     assumed, and it says which);
   - the time it ran: the general shift (8:30 AM to 5 PM) where it ran or had heads on it, and each overtime run from its
     start to its end (a morning run with no end ends at 8:30), less the power cuts inside that time;
   - what it plated: the day's weight (prodWeigh), "≈" where estimated.
   Where the register counted the rounds, it is split into the load (the counted rounds' kilos a round, of what a round holds)
   and the pace (the rounds' worth run, of the rounds the time allowed): pace × load is the figure. A run written without its
   rounds (a slot typed as text) adds kilos and no round, so the load is read over the counted rounds alone. A figure missing
   is said, never guessed: the line is then not judged. */
var PROD_EFF_OK = 0.75, PROD_EFF_LOW = 0.5;

/* ---------- What a tank takes a round ----------
   Owner, 9 Oct 2026: "Each register line on A1 includes 3 tanks out of the 4 available, 150 kg/3 = 50 kg an hour per tank
   inside VAT A1 area. If confidence on rack capacity becomes high it should override defaults. Each register line on A2
   includes 2 tanks." A round of the register is every tank working on the line that day (the plant register's units
   available), so a round's kilos over those tanks is what a tank took. Over the 60 days to the day: the median kg a round and
   a tank, the rounds and days it rests on, and how many of those rounds rest on a part's own weight: its kilos written, a
   weight on record, or the challans it was set against (owner, the same day: "Mehta's clamp have real weight values
   calculated in our data"), never a client's default or the kind's usual. Firm at 30 rounds on 5 days with 80% of them so
   weighed; then prodLineEfficiency reads it in place of the kg a round typed on the units, the default set before anything
   was measured. Kept with the weighing index, so a save works it out again. */
var PROD_TANK_DAYS = 60, PROD_TANK_ROUNDS = 30, PROD_TANK_DAYS_MIN = 5, PROD_TANK_LINKED = 0.8;

/* ---------- How long a round takes, measured ----------
   Owner, 9 Oct 2026, asked whether the register's pace should replace the one set once it is firm, as the tank's round does:
   "Yes". A shift's pace on a line (the general shift, or an overtime block on its own) is the span of its register runs (the
   first start to the last round), less the power cuts inside it, over the intervals between its rounds: one fewer than the
   rounds where each round is logged (VAT A1), as many as the rounds where a batch's END carries them (VAT A2, "3×156"). The
   median over the shifts of the 60 days to today with 8 rounds or more; firm at 5 such shifts, it is the line's pace in the
   efficiency in place of the one set (the planner keeps its own). */
var PROD_PACE_ROUNDS = 8, PROD_PACE_SHIFTS = 5;
function prodLinePace(line) {
  var iso = localDateStr(), widx = prodWeighIndex(), memo = widx.pace || (widx.pace = {});
  if (memo[line]) return memo[line];
  var from = isoAddDays(iso, -(PROD_TANK_DAYS - 1)), days = {};
  prodIndex().counted.forEach(function(e) {
    if (e.kind !== 'plated' || e.line !== line || e.basis !== 'register' || !Array.isArray(e.rounds) || e.date < from || e.date > iso) return;
    if (prodIndex().twinSkip[e.id]) return;   // a copy saved twice waits (Vulcanus M-3)
    var a = relayParseHhmm(e.time), b = relayParseHhmm(e.to);
    if (a == null || b == null) return;
    // On the shop's day: a time before 6 AM (before a scheduled night's end) is that night's, past midnight.
    var nt = typeof lineNightOn === 'function' ? lineNightOn(line, e.date) : null, edge = nt ? Math.max(PROD_DAY_START, nt.end - 1440) : PROD_DAY_START;
    if (a < edge) a += 1440; if (b < edge) b += 1440;
    if (b < a) b += 1440;
    // A block of overtime is its own span: the hour between the shift's last round and the evening's first is no round. A scheduled
    // night is a shift of its own, apart from the morning's and the evening's overtime, its break off its span.
    var sl = nt && a >= nt.start - 60 ? 'night' : e.slot === 'ot' ? 'ot' : 'general';
    var k = e.date + '|' + sl, d = days[k] || (days[k] = { date: e.date, a: a, b: b, n: 0, batch: false, seen: {}, brk: sl === 'night' ? nt.breakMin : 0 });
    // A round two runs share is written in each at the same time: one round of the line.
    e.rounds.forEach(function(x) {
      if (x.struck) return;
      if (x.n > 1 || x.batch) { d.n += x.n > 0 ? x.n : 1; d.batch = true; return; }
      if (x.time && d.seen[x.time]) return;
      if (x.time) d.seen[x.time] = true;
      d.n++;
    });
    if (a < d.a) d.a = a; if (b > d.b) d.b = b;
  });
  var list = [];
  Object.keys(days).forEach(function(k) {
    var d = days[k], iv = d.batch ? d.n : d.n - 1;
    if (d.n < PROD_PACE_ROUNDS || !(iv > 0)) return;
    var cut = 0;
    (typeof powerCuts === 'function' ? powerCuts(d.date, d.date) : []).forEach(function(c) {
      if (c.from == null) return;
      var ca = c.from, cb = c.to == null ? c.from : c.to;
      if (cb < ca) cb += 1440;
      cut += Math.max(0, Math.min(cb, d.b) - Math.max(ca, d.a));
    });
    var span = d.b - d.a - cut - (d.brk || 0);
    if (span > 0) list.push(span / iv);
  });
  var o = { line: line, shifts: list.length, every: list.length ? numMedian(list) : null };
  o.firm = o.every != null && list.length >= PROD_PACE_SHIFTS;
  o.why = !list.length ? 'no shift on the register with ' + PROD_PACE_ROUNDS + ' rounds in the 60 days' : o.firm ? '' : list.length + ' of the ' + PROD_PACE_SHIFTS + ' shifts it needs';
  memo[line] = o;
  return o;
}
function prodTankLoad(line, iso) {
  iso = iso || localDateStr();
  var widx = prodWeighIndex(), memo = widx.tank || (widx.tank = {}), key = line + '|' + iso;
  if (memo[key]) return memo[key];
  var from = isoAddDays(iso, -(PROD_TANK_DAYS - 1)), tanks = {}, perRound = [], perTank = [], days = {}, linked = 0;
  var skipTw = prodIndex().twinSkip || {};
  var mine = function(e) { return e.kind === 'plated' && e.line === line && e.basis === 'register' && Array.isArray(e.rounds) && e.qty > 0 && e.date >= from && e.date <= iso && !skipTw[e.id]; };
  var single = function(x) { return !x.struck && x.qty > 0 && !(x.n > 1) && !x.batch && x.time; };
  // A round two runs share is in each at the same time: one round, its kilos the shares' together, counted only when every
  // share is weighed (half a round is not a round's load).
  var shares = {}, joint = {};
  prodIndex().counted.forEach(function(e) { if (mine(e)) e.rounds.forEach(function(x) { if (single(x)) shares[e.date + '|' + x.time] = (shares[e.date + '|' + x.time] || 0) + 1; }); });
  prodIndex().counted.forEach(function(e) {
    if (!mine(e)) return;
    var w = prodWeigh(e);
    if (w.kg == null) return;
    var kgPc = w.kg / e.qty, own = !prodWeighEst(w) || w.how === 'challans';
    if (tanks[e.date] === undefined) { var cap = typeof pltCapacity === 'function' ? pltCapacity(line, e.date, true) : null; tanks[e.date] = cap && cap.nAvail > 0 ? cap.nAvail : 0; }
    var t = tanks[e.date];
    e.rounds.forEach(function(x) {
      if (x.struck || !(x.qty > 0)) return;
      if (single(x) && shares[e.date + '|' + x.time] > 1) {
        var j = joint[e.date + '|' + x.time] || (joint[e.date + '|' + x.time] = { kg: 0, got: 0, own: true, t: t, date: e.date });
        j.kg += x.qty * kgPc; j.got++; if (!own) j.own = false;
        return;
      }
      // A batch written as racks × a rack ("3×156") is that many rounds of its share.
      var k = x.n > 0 ? x.n : 1, kg = x.qty / k * kgPc;
      for (var i = 0; i < k; i++) { perRound.push(kg); if (t) perTank.push(kg / t); if (own) linked++; }
      days[e.date] = true;
    });
  });
  Object.keys(joint).forEach(function(key) {
    var j = joint[key];
    if (j.got < shares[key]) return;
    perRound.push(j.kg); if (j.t) perTank.push(j.kg / j.t); if (j.own) linked++;
    days[j.date] = true;
  });
  var n = perRound.length, nDays = Object.keys(days).length, share = n ? linked / n : 0;
  var o = { line: line, from: from, to: iso, rounds: n, days: nDays, linked: linked, share: share,
    perRound: n ? numMedian(perRound) : null, perTank: perTank.length ? numMedian(perTank) : null };
  o.firm = n >= PROD_TANK_ROUNDS && nDays >= PROD_TANK_DAYS_MIN && share >= PROD_TANK_LINKED;
  o.why = !n ? 'no rounds counted on the register in the 60 days' : o.firm ? '' : [
    n < PROD_TANK_ROUNDS ? n + ' of the ' + PROD_TANK_ROUNDS + ' rounds it needs' : '',
    nDays < PROD_TANK_DAYS_MIN ? nDays + ' of the ' + PROD_TANK_DAYS_MIN + ' days it needs' : '',
    share < PROD_TANK_LINKED ? Math.round(share * 100) + '% of the rounds from a part’s own weight, firm at ' + Math.round(PROD_TANK_LINKED * 100) + '%' : ''].filter(Boolean).join(', ');
  memo[key] = o;
  return o;
}
function prodLineEfficiency(date, line) {
  var r = prodDayLine(date, line);
  var o = { line: line, date: date, kg: r.kg, est: r.est > 0.0005, unweighed: r.unweighed, pieces: r.pieces, rounds: r.rounds, ran: r.entries.length > 0,
    eff: null, pace: null, load: null, possible: null, minutes: null, cutMin: 0, noEnd: 0, avail: null, tone: 'neutral', word: '', why: '' };
  var cap = typeof pltCapacity === 'function' ? pltCapacity(line, date) : null;
  if (cap && cap.n) { o.n = cap.n; o.nAvail = cap.nAvail; o.kgAvail = cap.kgAvail; o.kgTotal = cap.kgTotal; o.byKg = cap.byKg; o.avail = cap.pct; o.down = cap.down; o.unitWord = cap.units.every(function(u) { return u.kind === 'barrel'; }) ? 'barrel' : 'tank'; }
  // What a tank takes a round, measured on the register; firm, it takes the place of the kg a round typed on the units (owner,
  // 9 Oct 2026: "If confidence on rack capacity becomes high it should override defaults"). The latest measure judges every
  // day, so the days are on one basis: a tank's round is the tank's, and only the tanks working are the day's.
  var T = prodTankLoad(line, localDateStr());
  o.tank = T; o.kgSrc = o.byKg ? 'typed' : null;
  if (T.firm && T.perRound != null) {
    if (o.n && o.nAvail && T.perTank != null) { o.kgTyped = o.byKg ? o.kgAvail : null; o.kgAvail = T.perTank * o.nAvail; o.kgSrc = 'measured'; }
    else if (!o.n) { o.kgAvail = T.perRound; o.kgSrc = 'measured'; }
  }
  var L = null;
  try { var B = typeof plnBase === 'function' ? plnBase() : null; L = B && B.lines ? B.lines[line] : null; } catch (e) { L = null; }
  if (L && L.every > 0) { o.every = L.every; o.everySrc = L.src; }
  // The register's own pace, firm, in place of the one set (owner, 9 Oct 2026: "Yes").
  var P = prodLinePace(line);
  o.cycle = P;
  if (P.firm) { o.everySet = o.every || null; o.everySetSrc = o.everySrc || null; o.every = P.every; o.everySrc = 'measured'; }
  // The time it ran, on the shop's day (6 AM to 6 AM the next): windows merged, the cuts inside them taken out.
  var att = (S.attendance || {})[date], staffed = !!prodStaffedLines(att)[line];
  var wins = [];
  if (staffed || r.entries.some(function(e) { return e.slot !== 'ot' && e.slot !== 'day'; })) wins.push([RELAY_GENERAL, RELAY_GENERAL_OUT]);
  var night0 = typeof lineNightOn === 'function' ? lineNightOn(line, date) : null, dayEdge = night0 ? Math.max(PROD_DAY_START, night0.end - 1440) : PROD_DAY_START;
  var on = function(m) { return m < dayEdge ? m + 1440 : m; };
  // A line's scheduled night (shifts.js; owner, 29 Oct 2026): a night it ran is judged against the night's plating time, its start
  // to when the crew stops, less the break, whatever the runs' own times; the barrel against its whole running day, the mornings
  // and evenings running with no crew.
  var night = night0, run = line === 'barrel' && typeof barrelRunOn === 'function' ? barrelRunOn(date) : null;
  var inNight = function(e) { var t = relayParseHhmm(e.time); return night && t != null && on(t) >= night.start - 60; };
  // A night with a record is judged against its plating time; one with heads and no record is said so, its time kept out of what
  // the line could have plated until there is a record.
  var ranNight = !!night && r.entries.some(function(e) { return e.slot === 'ot' && inNight(e); });
  if (night && !ranNight && (((typeof shiftNightCrew === 'function' ? shiftNightCrew(date, line) : null) || {}).heads > 0)) o.nightMissing = true;
  if (ranNight) { wins.push([night.start, night.stop]); o.night = { start: night.start, stop: night.stop, end: night.end, breakMin: night.breakMin, plateMin: night.plateMin }; }
  if (run && r.entries.length) { wins = [[run.from, run.to]]; o.run = { from: run.from, to: run.to }; }
  r.entries.forEach(function(e) {
    if (e.slot !== 'ot' || (ranNight && inNight(e)) || o.run) return;
    var a = relayParseHhmm(e.time), b = relayParseHhmm(e.to);
    if (a == null) { o.noEnd++; return; }
    a = on(a);
    if (b == null) { if (a < RELAY_GENERAL) b = RELAY_GENERAL; else { o.noEnd++; return; } } else { b = on(b); if (b < a) b += 1440; }
    wins.push([a, b]);
  });
  wins.sort(function(x, y) { return x[0] - y[0]; });
  var merged = [];
  wins.forEach(function(w) { var last = merged[merged.length - 1]; if (last && w[0] <= last[1]) last[1] = Math.max(last[1], w[1]); else merged.push([w[0], w[1]]); });
  var span = merged.reduce(function(s2, w) { return s2 + (w[1] - w[0]); }, 0);
  (typeof powerCuts === 'function' ? powerCuts(date, date) : []).forEach(function(c) {
    if (c.from == null) return;
    // powerCuts runs a cut past midnight on past 1440; on the 6 AM day, a cut before 6 AM is the night's end.
    var a = on(c.from), b = c.to == null ? a : c.to + (c.from < PROD_DAY_START ? 1440 : 0);
    if (b < a) b += 1440;
    merged.forEach(function(w) { o.cutMin += Math.max(0, Math.min(b, w[1]) - Math.max(a, w[0])); });
  });
  o.windows = merged;
  // The break is taken at no fixed time, so a cut inside the night is where it went first: only what is left of it is taken off.
  var nightCut = 0;
  if (o.night) (typeof powerCuts === 'function' ? powerCuts(date, date) : []).forEach(function(c) {
    if (c.from == null) return;
    var a = on(c.from), b = c.to == null ? a : c.to + (c.from < dayEdge ? 1440 : 0);
    if (b < a) b += 1440;
    nightCut += Math.max(0, Math.min(b, o.night.stop) - Math.max(a, o.night.start));
  });
  o.minutes = Math.max(0, span - o.cutMin - (o.night ? Math.max(0, o.night.breakMin - nightCut) : 0));
  // Judged only with every input: a record, the units' kg a round, a pace and some time.
  var missing = staffed && !(prodGeneralLines()[date] || {})[line];
  if (!o.ran && !staffed && !o.nightMissing) { o.word = 'Did not run'; return o; }
  // `missing` is what Lines' verdict and Floor's head read to say so: without it, heads and no record read "Did not run".
  if ((missing || o.nightMissing) && !o.ran) { o.tone = 'warning'; o.word = 'No record'; o.why = missing ? 'heads on the general shift, nothing recorded' : 'heads on the night, nothing recorded'; o.missing = true; return o; }
  if (!o.kgSrc && !o.n) o.why = 'no unit on the plant register';
  else if (!o.kgSrc) o.why = 'set the kg a round of every unit';
  else if (!o.every) o.why = 'no pace for the line';
  else if (!(o.minutes > 0)) o.why = 'no time worked recorded';
  if (!o.why) {
    var roundsPossible = o.minutes / o.every;
    o.roundsPossible = roundsPossible;
    o.possible = o.kgAvail * roundsPossible;
    if (o.possible > 0) o.eff = o.kg / o.possible;
    // How it splits (owner, 9 Oct 2026: "We'll do both, so solutions for efficiency can be worked out"), four factors whose
    // product is the figure:
    // - the time: the rounds run against the rounds the hours allowed; every round the register counted, and kilos written
    //   without rounds as rounds' worth at a weighed round's kilos;
    // - the load, a weighed round's kilos against the line's round, two ways: the racks (how full each round was, against its
    //   part's fullest round) and the parts (what a full round of the day's parts weighs); racks × parts is the load;
    // - the weighed share: a round with no weight adds no kilos, so the figure reads low by what it would have held.
    if (r.roundsWeighed > 0 && o.kgAvail > 0 && o.eff != null) {
      var avgRound = r.kgRounds / r.roundsWeighed;
      o.load = avgRound / o.kgAvail;
      if (r.kgFull > 0) { o.racks = r.kgRounds / r.kgFull; o.fullRound = r.kgFull / r.roundsWeighed; o.parts = o.fullRound / o.kgAvail; }
      o.kgNoRounds = Math.max(0, r.kg - r.kgRounds); o.roundsUnweighed = Math.max(0, r.rounds - r.roundsWeighed);
      o.roundsOnly = o.kgNoRounds < 0.5;
      o.roundsRun = r.rounds + o.kgNoRounds / avgRound;
      o.pace = o.roundsRun / roundsPossible;
      o.weighed = o.roundsRun > 0 ? o.kg / (o.roundsRun * avgRound) : null;
    }
    // The parts run at part-full racks, the most kilos short first (pieces where no weight is known).
    o.partFull = Object.keys(r.racked).map(function(k) { return r.racked[k]; }).filter(function(p) { return p.cap > 0 && p.qty / p.cap < 0.97; })
      .sort(function(a, b) { return b.kgLost - a.kgLost || (b.cap - b.qty) - (a.cap - a.qty); });
  }
  // The colour: the efficiency, then a line half or more down (owner: "Barrel is also a special case"), then a missing record.
  var rank = { neutral: 0, ok: 1, info: 1, warning: 2, danger: 3 }, worst = function(t) { if (rank[t] > rank[o.tone]) o.tone = t; };
  if (o.eff != null) {
    // Over a round measured on the register is heavier rounds or a quicker pace than usual; over a typed one, a figure to check.
    if (o.eff > 1.1) { o.tone = 'info'; o.over = true; o.word = o.kgSrc === 'measured' ? 'Over its usual' : 'Over what its units can do'; o.why = o.kgSrc === 'measured' ? 'heavier rounds or a quicker pace than the line’s usual' : 'check the kg a round or the pace'; }
    else { o.tone = o.eff >= PROD_EFF_OK ? 'ok' : o.eff >= PROD_EFF_LOW ? 'warning' : 'danger'; o.word = Math.round(o.eff * 100) + '% efficient'; }
  } else o.word = 'Not judged';
  if (o.avail != null && o.avail <= 0.5) { worst('danger'); o.halfDown = true; }
  if (missing) { worst('warning'); o.missing = true; }
  if (o.nightMissing) { worst('warning'); o.why = o.why || 'heads on the night, nothing recorded for it'; }
  return o;
}

/* The plant's efficiency on a day: what the lines it could judge plated, against what their working units could plate in the
   time each ran (prodLineEfficiency, line by line). Null where no line is judged. */
function prodDayEfficiency(date) {
  var kg = 0, possible = 0, n = 0, lines = {};
  PROD_LINES.forEach(function(l) { var o = prodLineEfficiency(date, l); lines[l] = o; if (o.eff != null && (o.eff <= 1.1 || o.kgSrc === 'measured')) { kg += o.kg; possible += o.possible; n++; } });
  var eff = possible > 0 ? kg / possible : null;
  return { eff: eff, lines: lines, n: n, kg: kg, possible: possible, tone: eff == null ? 'neutral' : eff >= PROD_EFF_OK ? 'ok' : eff >= PROD_EFF_LOW ? 'warning' : 'danger' };
}
/* A day's pickling loads, earliest first: what Production → Lines lists on Pickling, and Floor → Day's Pickling card. */
function prodDayLoads(date) {
  var idx = prodIndex();
  return idx.live.filter(function(e) { return e.kind === 'pickled' && e.date === date && !idx.replaced[e.id]; })
    .sort(function(a, b) { return String(a.time || '').localeCompare(String(b.time || '')); });
}

/* ---------- Material in plant ---------- */
/* Two readings of what is in the plant, and the gap between them.
   BOOK = Σ the open share of every challan line (imLineOpen), unwindowed: the same figure as Home's unbilled.
   FLOOR = the same open lines, split by what the floor recorded: plating and pickling of a part are attributed to
   its challan lines OLDEST OPEN FIRST, carried-in lines included (numerator and denominator from one population).
   Per line: waiting to pickle, pickled and not plated, plated and not invoiced. The unit is the floor's: pieces
   where the challan counts them (a KG line's nosQty), else kilograms. Rework is work, never billing, and is left
   out. Arrived entries (the pickling hand's incoming messages) are a floor receipt count of their own, shown
   beside the book's receipts, never merged into them. */
function prodInPlant(opts) {
  opts = opts || {};
  var idx = prodIndex(), today = localDateStr(), since = opts.since || isoAddDays(today, -30);
  var lines = [], byKey = {}, invDate = {};
  (S.invoices || []).forEach(function(v) { if (v && v.id) invDate[v.id] = v.date || ''; });
  (S.incomingMaterial || []).forEach(function(m) {
    if (opts.clientId != null && String(m.clientId) !== String(opts.clientId)) return;
    (m.items || []).forEach(function(it) {
      var o = imLineOpen(it);
      var k = prodChallanKey(m, it), fam = prodFamilyKey(m.clientId, it.partNumber || it.desc, prodGaugeOf(it.partNumber, it.desc));
      var nosLine = it.unit === 'NOS', kgLine = it.unit === 'KG', hasNos = nosLine || it.nosQty > 0;
      var rec = { m: m, it: it, key: k, fam: fam, date: m.challanDate || '', open: o, amount: o.amount,
        R: { NOS: hasNos ? (nosLine ? (it.qty || 0) : (it.nosQty || 0)) : null, KG: kgLine ? (it.qty || 0) : null },
        openQ: { NOS: hasNos ? (nosLine ? o.qty : o.nos) : null, KG: kgLine ? o.qty : null },
        P: { NOS: 0, KG: 0 }, L: { NOS: 0, KG: 0 }, A: { P: [], L: [] } };
      // Received by the kilo with no count, and the part's kg per piece known: the pieces are worked out, because the
      // floor counts pieces. Said as worked out, with the weight and where it came from.
      // A kilo line that also counts its pieces carries its own kg per piece; that wins over any card.
      var kpp = kgLine && it.nosQty > 0 && it.qty > 0 ? { kg: it.qty / it.nosQty, src: 'challan' } : prodKgPerPiece(m.clientId, m.challanDate, it.partNumber || it.desc, it.desc);
      if (kpp && kpp.kg > 0) rec.kpp = kpp;
      if (kgLine && !hasNos && rec.kpp) {
        rec.R.NOS = Math.round((it.qty || 0) / kpp.kg);
        rec.openQ.NOS = Math.round(o.qty / kpp.kg);
        rec.derived = true;
      }
      // A line billed whole is closed on its last invoice's day: plating recorded after that is of other material.
      if (it.invoiced) {
        var ids = it.invoiceIds && it.invoiceIds.length ? it.invoiceIds : (it.invoiceId ? [it.invoiceId] : []);
        rec.closedOn = ids.map(function(id) { return invDate[id] || ''; }).sort().pop() || '';
      }
      lines.push(rec);
      (byKey[k] = byKey[k] || []).push(rec);
    });
  });
  Object.keys(byKey).forEach(function(k) { byKey[k].sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }); });
  var noChallan = {}, famUsed = 0, arrived = {}, over = {};
  var alloc = function(e, field) {
    var k = prodEntryKey(e);
    if (!k || e.qty == null || !e.unit || e.unit === 'BAG') return;
    var pool = byKey[k], ser = !pool ? prodSeriesFor(e) : null;
    if (ser) {
      // A round a series rule names (Mehta's LINER at 126 is one of their 150 series): that series' challan lines, oldest first.
      pool = lines.filter(function(r) { return prodSeriesHolds(ser, r.m, r.it); }).sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
      if (pool.length) famUsed++;
    } else if (!pool && prodIsGeneric(e.partNumber || e.part)) {
      // Only a record naming just the kind and gauge is set against the family; a named part with no challan of its
      // own is on the floor with no challan, never someone else's.
      var fk = prodFamilyKey(e.clientId, e.partNumber || e.part, e.gauge);
      // A gauge read only as one of a few (the rack's rule) is set against the family's challans at any of them.
      var fks = !e.gauge && e.gaugeOptions ? e.gaugeOptions.map(function(g) { return prodFamilyKey(e.clientId, e.partNumber || e.part, g); }) : [fk];
      pool = lines.filter(function(r) { return fks.indexOf(r.fam) >= 0; });
      if (pool.length) famUsed++;
    }
    var left = e.qty, u = e.unit, held = 0, before = 0;
    (pool || []).forEach(function(r) {
      if (left <= 0) return;
      // A line held in the other unit takes the entry through the part's kg per piece: kilograms plated of a part
      // the challan counts, or pieces of one it weighs. With no weight known it cannot be compared, and is left.
      // Everything is set against the line in the unit it is shown in: pieces wherever it has a count.
      var lu = r.R.NOS != null ? 'NOS' : 'KG', f = 1;
      if (lu !== u) { if (!r.kpp) return; f = u === 'KG' ? 1 / r.kpp.kg : r.kpp.kg; }
      if (r.date && r.date > isoAddDays(e.date, 1)) return;
      if (r.closedOn !== undefined && (!r.closedOn || r.closedOn < e.date)) return;
      // What the challans it could go against hold, and how much of that was taken before it, in the entry's own unit.
      held += r.R[lu] / f; before += r[field][lu] / f;
      var room = r.R[lu] - r[field][lu];
      if (room <= 0) return;
      var take = Math.min(room, left * f);
      r[field][lu] += take; left -= take / f;
      // Which entry filled the line, in order: what is still open on it is its latest plating (the rule ages that).
      r.A[field].push({ e: e, q: take });
    });
    // A load's share no challan line had room for (a face's load is checked against it, faces.js): past what its challans hold
    // where some challan of it was open to it (`held`), else all of it, which is the load with no challan (prodLoadNoChallan).
    if (field === 'P' && left > 0.0005) over[e.id] = { left: left, unit: u, held: held, before: before };
    // Left over, on the floor with no challan: one row per part, its pickling and its plating kept apart. The same
    // material pickled and then plated is one lot, so the row holds the larger stage, never the two added.
    if (left > 0.0005) {
      var nk = (e.clientId == null ? '?' : e.clientId) + '|' + (e.part || '') + '|' + u;
      var nc = noChallan[nk] || (noChallan[nk] = { clientId: e.clientId, client: e.client, part: e.part, qty: 0, unit: u, field: field, oldest: e.date, L: 0, P: 0 });
      nc[field] += left; nc.qty = Math.max(nc.L, nc.P); nc.field = nc.L > 0 ? 'L' : 'P';
      if (e.date < nc.oldest) nc.oldest = e.date;
    }
  };
  var sortE = function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.time || '').localeCompare(String(b.time || '')); };
  idx.counted.slice().sort(sortE).forEach(function(e) { if (!e.rework && (opts.clientId == null || String(e.clientId) === String(opts.clientId))) alloc(e, 'L'); });
  idx.live.filter(function(e) { return e.kind === 'pickled' && !e.rework && !idx.replaced[e.id]; }).sort(sortE)
    .forEach(function(e) { if (opts.clientId == null || String(e.clientId) === String(opts.clientId)) alloc(e, 'P'); });
  idx.live.forEach(function(e) {
    if (e.kind !== 'arrived' || e.date < since) return;
    var k = prodEntryKey(e); if (!k || e.qty == null) return;
    var a = arrived[k] || (arrived[k] = { NOS: 0, KG: 0 }); if (e.unit === 'NOS' || e.unit === 'KG') a[e.unit] += e.qty;
  });
  // Per open line, in its floor unit.
  var rows = [];
  lines.forEach(function(r) {
    var u = r.R.NOS != null ? 'NOS' : 'KG';
    var R = r.R[u] || 0, openQ = r.openQ[u] || 0, I = Math.max(0, R - openQ), L = Math.min(R, r.L[u]), P = Math.min(R, Math.max(r.P[u], L));
    var platedNotInvoiced = Math.max(0, Math.min(openQ, L - I));
    var pickledNotPlated = Math.max(0, Math.min(openQ - platedNotInvoiced, P - Math.max(L, I)));
    var waiting = Math.max(0, openQ - platedNotInvoiced - pickledNotPlated);
    if (openQ <= 0.0005 && platedNotInvoiced <= 0) return;
    rows.push({ r: r, unit: u, R: R, I: I, L: r.L[u], P: r.P[u], open: openQ, amount: r.amount, platedNotInvoiced: platedNotInvoiced, pickledNotPlated: pickledNotPlated, waiting: waiting,
      floorRecorded: r.L[u] > 0 || r.P[u] > 0, derived: !!r.derived, kpp: r.kpp || null, openKg: r.openQ.KG });
  });
  var cov = prodCoverage(since, today), covShare = Math.min.apply(null, PROD_LINES.map(function(l) { return cov[l].share; }));
  var book = rows.reduce(function(s, x) { return s + x.amount; }, 0);
  var unweighed = rows.filter(function(x) { return x.unit === 'KG'; });
  return { rows: rows, unweighed: unweighed.length, unweighedKg: unweighed.reduce(function(s, x) { return s + x.open; }, 0), noChallan: Object.keys(noChallan).map(function(k) { return noChallan[k]; }), arrived: arrived, famUsed: famUsed, over: over,
    book: gstRound(book), coverage: cov, coverShare: covShare, floorOk: covShare >= PROD_COVER_OK, since: since, lines: lines };
}

/* ---------- Links: Stats, labour by line, the To-do ---------- */
/* Stats → In one line: the floor's plated tonnage on complete days against ~2 t a shift. Nothing is said with no
   production in the range — never a zero. */
function prodPlatedSummary(from, to) {
  var days = prodCompleteDays(from, to);
  if (!days.length) return null;
  var kg = 0, pieces = 0, weighed = 0, est = 0;
  days.forEach(function(d) { PROD_LINES.forEach(function(l) { var r = prodDayLine(d, l); kg += r.kg; pieces += r.pieces; weighed += r.weighedPieces; est += r.est; }); });
  return { days: days.length, working: statsWorkingDays(from, to), kg: kg, est: est, perDay: kg / days.length, capacity: STATS_CAPACITY_KG_DAY, weighedShare: pieces ? weighed / pieces : 1 };
}
function prodStatsRowHtml(from, to) {
  var s = prodPlatedSummary(from, to);
  if (!s) return '';
  // Two facts in its meta; how it was weighed is a badge (the tab map, TM2b: a row says two things, a third is a badge, §3b-11).
  var notWeighed = s.weighedShare < 0.995 ? Math.round((1 - s.weighedShare) * 100) : 0, est = s.est > 0.0005 ? Math.round(s.est / s.kg * 100) : 0;
  var badge = notWeighed ? '<span class="inv-badge inv-badge-warning" title="' + escHtml(notWeighed + '% of the pieces not weighed') + '">' + notWeighed + '% not weighed</span>'
    : est ? '<span class="inv-badge inv-badge-info" title="' + escHtml(est + '% of the weight estimated') + '">' + est + '% estimated</span>' : '';
  // The row is the door to Production (U2R §24f: its link went; the row opens it).
  return '<button type="button" class="inv-row inv-row-2 inv-row-flow" id="statsPlated" data-action="invSwitchTab" data-tab="pageProduction"><span class="inv-row-main"><span class="inv-row-title">Plated (floor) ' + badge + '</span>' +
    '<span class="inv-row-meta inv-row-wrap" title="' + escHtml('Capacity: ~2 t a shift, two shifts') + '">' + escHtml((est ? '≈ ' : '') + formatNum(s.kg / 1000, 1) + ' t on ' + s.days + ' complete day' + (s.days === 1 ? '' : 's') + ' of ' + s.working + ' · ' +
      Math.round(s.perDay / s.capacity * 100) + '% of capacity') + '</span></span>' + iconSvg('next', 'inv-widget-chev') + '</button>';
}

/* Labour ₹/kg by line: variable labour (the pool, the daily tier, OT, the EXTRA) of each area, divided by the kg
   that line plated, over the SAME days — days with attendance and a usable production record (kg weighed on 90% of
   its pieces). The VAT side's pickling hands are split between A1 and A2 by that day's kg. The monthly crew is the
   standing crew and is not by line. What was excluded is said: a one-day range credits no weekly rest, and a closed
   month paid on a slip puts monthly OT on the hand's home area, so neither is a line's figure here. */
var PROD_LINE_AREAS = { 'vat-a1': ['vat-a1'], 'vat-a2': ['vat-a2'], barrel: ['barrel', 'pickling-barrel'] };
function prodLabourByLine(from, to) {
  var res = {}, skipped = 0, days = 0;
  PROD_LINES.forEach(function(l) { res[l] = { cost: 0, kg: 0, days: 0 }; });
  for (var d = from, g = 0; d <= to && g < 120; d = isoAddDays(d, 1), g++) {
    if (!S.attendance || !S.attendance[d]) continue;
    var lab = labourForRange(d, d), areas = lab.byArea || {}, used = false;
    var dayKg = {};
    PROD_LINES.forEach(function(l) { var r = prodDayLine(d, l); if (r.entries.length && r.weighedShare >= 0.9 && r.kg > 0) dayKg[l] = r.kg; });
    var vatKg = (dayKg['vat-a1'] || 0) + (dayKg['vat-a2'] || 0);
    PROD_LINES.forEach(function(l) {
      var cost = 0;
      PROD_LINE_AREAS[l].forEach(function(a) { cost += (areas[a] || {}).cost || 0; });
      if ((l === 'vat-a1' || l === 'vat-a2') && areas['pickling-vat'] && vatKg > 0 && dayKg[l]) cost += areas['pickling-vat'].cost * dayKg[l] / vatKg;
      if (dayKg[l]) { res[l].cost += cost; res[l].kg += dayKg[l]; res[l].days++; used = true; }
    });
    if (used) days++; else skipped++;
  }
  PROD_LINES.forEach(function(l) { res[l].perKg = res[l].kg > 0 && res[l].days >= 5 ? res[l].cost / res[l].kg : null; res[l].cost = gstRound(res[l].cost); });
  return { lines: res, days: days, skipped: skipped };
}

/* The two To-do rules. Both read only what was captured here (never the imported history, which would raise a
   flood on the first day), leave rework out (replating is not billed twice), and carry the tone in their sig so a
   snoozed amber task comes back when it turns red. */
var PROD_RULES = [['prodPlatedUnbilled', 'Production: plated and not invoiced'], ['prodPickledNoChallan', 'Production: pickled with no open challan'], ['prodGaugeUnknown', 'Production: a round no gauge rule names'],
  ['prodUnweighed', 'Production: pieces plated with no weight'], ['prodTwice', 'Production: a register run saved twice'],
  ['prodApprove', 'Production: a message run waiting for approval']];
PROD_RULES.forEach(function(r) { TODO_RULES.push(r); TODO_CHECK_DEFAULTS[r[0]] = true; });
TODO_CHECK_DEFAULTS.prodPlatedDays = 3;
function prodGo(tab, extra) { return Object.assign({ kind: 'production', tab: tab }, extra || {}); }
/* Working days after a, up to and including b: the one counter, statsWorkingDays (Sundays out). */
function prodWorkingDaysBetween(a, b) { return statsWorkingDays(isoAddDays(a, 1), b); }

TODO_RULE_FNS.prodPlatedUnbilled = function() {
  var cfg = todoCfg(), N = cfg.prodPlatedDays || 3, today = localDateStr(), since = isoAddDays(today, -45);
  var idx = prodIndex(), byClient = {};
  var own = function(e) { return e.src !== 'import' && !e.rework && e.date >= since && e.qty != null && e.clientId != null; };
  if (!idx.counted.some(own)) return [];
  var plant = prodInPlant({ since: since });
  plant.rows.forEach(function(x) {
    if (x.platedNotInvoiced <= 0) return;
    var cid = x.r.m.clientId;
    // A client set not invoiced (clients.js, noInvoice): what it has plated is never "not invoiced".
    if ((S.clients || []).some(function(c) { return String(c.id) === String(cid) && c.noInvoice; })) return;
    // What is still open on a line is its latest plating: invoicing takes the oldest first. The age is that plating's,
    // and only what was captured here counts, never the imported history. It was aged from the part's oldest plating
    // in 45 days (billed or not) and counted the whole line, the history's share included.
    var inv = x.I, open = [];
    x.r.A.L.forEach(function(a) {
      var billed = Math.min(a.q, Math.max(0, inv)), left = a.q - billed;
      inv -= a.q;
      if (left > 0.0005 && own(a.e)) open.push({ e: a.e, q: left });
    });
    if (!open.length) return;
    var qty = open.reduce(function(s, o) { return s + o.q; }, 0);
    var oldest = open.map(function(o) { return o.e.date; }).sort()[0];
    var age = prodWorkingDaysBetween(oldest, today);
    if (age < N) return;
    var c = byClient[cid] || (byClient[cid] = { nos: 0, kg: 0, parts: {}, oldest: oldest, age: age });
    if (x.unit === 'NOS') c.nos += qty; else c.kg += qty;
    c.parts[x.r.it.partNumber || x.r.it.desc] = true;
    if (oldest < c.oldest) { c.oldest = oldest; c.age = age; }
  });
  return Object.keys(byClient).map(function(cid) {
    var c = byClient[cid], n = Object.keys(c.parts).length, tone = c.age >= 2 * N ? 'red' : 'amber', name = prodClientName(cid) || 'Client ' + cid;
    var what = (c.nos ? Math.round(c.nos).toLocaleString('en-IN') + ' NOS' : '') + (c.nos && c.kg ? ' + ' : '') + (c.kg ? formatNum(c.kg, 1) + ' kg' : '');
    return { key: 'prodPlatedUnbilled:' + cid, rule: 'prodPlatedUnbilled', tone: tone, clientId: cid, title: name + ': ' + what + ' plated, not invoiced',
      sub: todoPlural(n, 'part') + ' · oldest plated ' + formatDate(c.oldest) + ' (' + todoPlural(c.age, 'working day') + ')',
      why: 'Production · rule: ' + N + ' working days', facts: [['Plated, not invoiced', what], ['Parts', String(n)], ['Oldest', formatDate(c.oldest)]],
      clears: 'Invoice these parts, or void a plated entry that was wrong.', go: prodGo('plant', { client: cid }), goLabel: 'Open in plant',
      sig: tone + '|' + cid + '|' + c.oldest + '|' + n };
  });
};
/* A pickled load the rule "pickled with no open challan" counts, and the one test Entries → No challan lists by, so
   "Open the loads" shows the loads the task counted: captured here (never the imported history), not rework, not
   void or corrected, in the last 30 days and a working day old, and no challan line of its part open on the day (or
   billed on or after it). A named part must be on the challan by name; only a load naming just the kind and gauge
   matches by family. The list used to take any challan of the part or its family, open or not, and the rule counted
   loads since corrected. */
function prodLoadNoChallan(e, idx, today) {
  today = today || localDateStr();
  if (e.kind !== 'pickled' || e.voidedAt || e.src === 'import' || e.rework || (idx || prodIndex()).replaced[e.id]) return false;
  if (e.date < isoAddDays(today, -30) || prodWorkingDaysBetween(e.date, today) < 1) return false;
  if (e.clientId == null) return true;
  // A client set not invoiced (clients.js, noInvoice) sends no challan: its loads are never "with no open challan".
  if ((S.clients || []).some(function(c) { return String(c.id) === String(e.clientId) && c.noInvoice; })) return false;
  var k = prodEntryKey(e), fk = prodFamilyKey(e.clientId, e.partNumber || e.part, e.gauge);
  var top = isoAddDays(e.date, 1), generic = !!e.part && prodIsGeneric(e.partNumber || e.part);
  return !(prodChallanLines()[String(e.clientId)] || []).some(function(l) {
    if (l.date > top) return false;
    if (e.part && (generic ? prodChLineFam(l) : prodChLineKey(l)) !== (generic ? fk : k)) return false;
    return l.open || l.inv >= e.date;
  });
}
/* Every challan line by client, for the test above: its challan's date, whether it is open, and the latest date of an
   invoice that billed it ('' for none); its key and family key worked out the first time a load asks. The test had scanned
   every challan of the book for every load (on the owner's book of 8 Dec 2026, half of every to-do pass, which ran on
   each move between screens). Built once for the piece of work that asks (a to-do pass, a list of entries) and dropped
   when it ends (a microtask), so a line changed in place is read by the next one; inside it, a save or another challan
   drops it too. */
var _prodChLines = null;
function prodChallanLines() {
  var im = S.incomingMaterial || [], w = typeof _bookWrites === 'number' ? _bookWrites : 0;
  var c = _prodChLines;
  if (c && c.s === S && c.w === w && c.im === im && c.n === im.length && c.ni === (S.invoices || []).length) return c.by;
  var invDate = {}, by = {};
  (S.invoices || []).forEach(function(x) { if (x && x.id != null) invDate[x.id] = x.date; });
  im.forEach(function(m) {
    var list = by[String(m.clientId)] || (by[String(m.clientId)] = []);
    (m.items || []).forEach(function(it) {
      var inv = '';
      (it.invoiceIds || []).forEach(function(id) { var d = invDate[id]; if (d && d > inv) inv = d; });
      list.push({ m: m, it: it, date: m.challanDate || '', open: imLineOpen(it).qty > 0, inv: inv });
    });
  });
  var mine = _prodChLines = { s: S, w: w, im: im, n: im.length, ni: (S.invoices || []).length, by: by };
  var drop = function() { if (_prodChLines === mine) _prodChLines = null; };
  if (typeof queueMicrotask === 'function') queueMicrotask(drop); else Promise.resolve().then(drop);
  return by;
}
function prodChLineKey(l) { if (l.key === undefined) l.key = prodChallanKey(l.m, l.it); return l.key; }
function prodChLineFam(l) {
  if (l.fam === undefined) l.fam = prodFamilyKey(l.m.clientId, l.it.partNumber || l.it.desc, prodGaugeOf(l.it.partNumber, l.it.desc));
  return l.fam;
}
TODO_RULE_FNS.prodGaugeUnknown = function() {
  var by = {};
  prodData().entries.forEach(function(e) {
    if (!prodGaugeFlagged(e)) return;
    var k = e.clientId == null ? '-' : String(e.clientId), c = by[k] || (by[k] = { n: 0, rounds: {}, oldest: e.date });
    c.n++; c.rounds[e.gaugeUnknown] = true; if (e.date < c.oldest) c.oldest = e.date;
  });
  return Object.keys(by).map(function(k) {
    var c = by[k], sizes = Object.keys(c.rounds).map(Number).sort(function(a, b) { return a - b; }).join(', ');
    return { key: 'prodGaugeUnknown:' + k, rule: 'prodGaugeUnknown', tone: 'amber', clientId: k === '-' ? undefined : k, title: (k === '-' ? 'No client' : prodClientName(k) || 'Client ' + k) + ': ' + todoPlural(c.n, 'run') + ' with the gauge unknown',
      sub: 'Rounds of ' + sizes + ', none in the gauge rules', why: 'Production · a round of a size no gauge rule names',
      facts: [['Runs', String(c.n)], ['Rounds', sizes], ['Oldest', formatDate(c.oldest)]], clears: 'Pick the gauge on each run (Production → Entries → Gauge unknown → Pick gauge), or void it.',
      go: prodGo('entries', { flag: 'gauge' }), goLabel: 'Open the runs', sig: 'amber|' + k + '|' + c.n };
  });
};
TODO_RULE_FNS.prodPickledNoChallan = function() {
  var today = localDateStr(), idx = prodIndex();
  var own = idx.live.filter(function(e) { return prodLoadNoChallan(e, idx, today); });
  if (!own.length) return [];
  var byClient = {}, outside = [];
  own.forEach(function(e) {
    if (e.clientId == null) { outside.push(e); return; }
    var c = byClient[e.clientId] || (byClient[e.clientId] = { n: 0, oldest: e.date });
    c.n++; if (e.date < c.oldest) c.oldest = e.date;
  });
  var tasks = Object.keys(byClient).map(function(cid) {
    var c = byClient[cid], age = prodWorkingDaysBetween(c.oldest, today), tone = age >= 3 ? 'red' : 'amber';
    return { key: 'prodPickledNoChallan:' + cid, rule: 'prodPickledNoChallan', tone: tone, clientId: cid, title: (prodClientName(cid) || 'Client ' + cid) + ': ' + todoPlural(c.n, 'load') + ' pickled with no open challan',
      sub: 'Oldest ' + formatDate(c.oldest), why: 'Production · pickled, and no challan of that part open on the day',
      facts: [['Loads', String(c.n)], ['Oldest', formatDate(c.oldest)]], clears: 'Enter the challan (Challans → Add challan), correct the load to the challan’s part (Production → Entries → Correct), or void the load.',
      go: prodGo('entries', { client: cid, flag: 'nochallan' }), goLabel: 'Open the loads', sig: tone + '|' + cid + '|' + c.oldest + '|' + c.n };
  });
  if (outside.length) {
    var names = {}; outside.forEach(function(e) { names[e.client || '?'] = true; });
    tasks.push({ key: 'prodPickledNoChallan:outside', rule: 'prodPickledNoChallan', tone: 'amber', title: todoPlural(outside.length, 'load') + ' pickled for a client not in the book',
      sub: Object.keys(names).slice(0, 3).join(', '), why: 'Production · the client named is not in Clients', facts: [['Loads', String(outside.length)]],
      clears: 'Add the client, or pick the client on the load.', go: prodGo('entries', { flag: 'noclient' }), goLabel: 'Open the loads', sig: 'amber|' + outside.length });
  }
  return tasks;
};

/* Pieces plated in the last 30 days that nothing weighs, one task a client (owner, 9 Oct 2026: "a list of those pieces whose
   weights are missing so we can do a follow up"). Amber: the day's weight reads low by them, and a line's efficiency with it.
   The imported history counts too: a weight set once weighs every day. Clears when each name is weighed. */
TODO_RULE_FNS.prodUnweighed = function() {
  var since = isoAddDays(localDateStr(), -30), idx = prodIndex(), byClient = {};
  idx.counted.forEach(function(e) {
    if (e.date < since || e.clientId == null || !prodIsUnweighed(e, idx)) return;
    var c = byClient[e.clientId] || (byClient[e.clientId] = { pieces: 0, names: {} });
    c.pieces += e.qty;
    var k = String(e.part || '?');
    c.names[k] = (c.names[k] || 0) + e.qty;
  });
  return Object.keys(byClient).map(function(cid) {
    var c = byClient[cid], names = Object.keys(c.names).sort(function(a, b) { return c.names[b] - c.names[a]; });
    return { key: 'prodUnweighed:' + cid, rule: 'prodUnweighed', tone: 'amber', clientId: cid,
      title: (prodClientName(cid) || 'Client ' + cid) + ': ' + Math.round(c.pieces).toLocaleString('en-IN') + ' pieces plated with no weight',
      sub: names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : ''), why: 'Production · plated in pieces, and no weight for the part anywhere in the book',
      facts: [['Pieces, 30 days', Math.round(c.pieces).toLocaleString('en-IN')], ['Names', names.join(', ')]],
      clears: 'Which part? reads the floor’s name as one of the client’s parts; Set its weight puts a kg a piece on the client’s card. Until then the day’s weight and the line’s efficiency read low.',
      go: prodGo('entries', { client: cid, flag: 'unweighed' }), goLabel: 'Open the runs', sig: 'amber|' + cid + '|' + names.join('|') };
  });
};

/* A register run saved twice from two sources (prodRegisterTwins), one task a day, the newest first: both count until the copy is
   voided, so the day's plating and the line's efficiency read high by it. Amber; the owner's. */
// The owner's: Void and Two runs, keep both need the voids permission (Vulcanus L-7). The last 30 days only, as the other rules.
TODO_RULE_NEED.prodTwice = 'owner';
TODO_RULE_FNS.prodTwice = function() {
  var idx = prodIndex(), days = {}, since = isoAddDays(localDateStr(), -30);
  Object.keys(idx.twin || {}).forEach(function(id) {
    var e = idx.byId[id];
    if (!e || e.voidedAt || e.date < since) return;
    var d = days[e.date] || (days[e.date] = { runs: 0, extra: {}, copies: 0, ids: [], lines: {} });
    d.runs++; d.ids.push(id); d.lines[e.line || '-'] = true;
    // A copy after the first saved is what is counted twice (a cluster of three counts two extra).
    if (idx.twinSkip[id]) { d.copies++; if (e.qty) d.extra[e.unit || 'NOS'] = (d.extra[e.unit || 'NOS'] || 0) + e.qty; }
  });
  return Object.keys(days).sort().reverse().map(function(day) {
    var d = days[day], pairs = d.copies, lines = Object.keys(d.lines).map(function(l) { return l === '-' ? 'line unknown' : PROD_LINE_LABEL[l] || l; });
    return { key: 'prodTwice:' + day, rule: 'prodTwice', tone: 'amber',
      title: formatDate(day) + ': ' + todoPlural(pairs, 'register run') + ' saved twice',
      sub: lines.join(', '), why: 'Production · the same run from two register sources (a photo and a page, or two photos of one page)',
      facts: [['Day', formatDate(day)], ['Copies', String(pairs)], ['Counted twice', Object.keys(d.extra).map(function(u) { return prodQtyText(Math.round(d.extra[u] * 100) / 100, u); }).join(' + ') || '–']],
      clears: 'Void the copy of each pair, or Two runs, keep both where they are two runs. Until then the day’s plating and the line’s efficiency read high.',
      go: prodGo('entries', { flag: 'twice', day: day }), goLabel: 'Open the pairs', sig: 'amber|' + day + '|' + d.ids.sort().join('|') };
  });
};

/* The runs of the supervisor's message waiting for the owner's approval (prodCountPlated's 'await': a client the register never
   names on the line that day), one task a day, the newest first. Not in the day's plating until approved, so the day reads low by
   them until then. Amber; the owner's (Count it and Leave it out need the voids permission). The last 30 days, as the other rules. */
TODO_RULE_NEED.prodApprove = 'owner';
TODO_RULE_FNS.prodApprove = function() {
  var idx = prodIndex(), days = {}, since = isoAddDays(localDateStr(), -30);
  Object.keys(idx.countWhy || {}).forEach(function(id) {
    var e = idx.byId[id], w = idx.countWhy[id];
    if (!e || w.how !== 'await' || e.voidedAt || idx.replaced[id] || e.date < since) return;
    var d = days[e.date] || (days[e.date] = { ids: [], qty: {}, lines: {}, clients: {} });
    d.ids.push(id); d.lines[e.line || '-'] = true; d.clients[prodClientName(e.clientId) || e.client || '?'] = true;
    if (e.qty) d.qty[e.unit || 'NOS'] = (d.qty[e.unit || 'NOS'] || 0) + e.qty;
  });
  return Object.keys(days).sort().reverse().map(function(day) {
    var d = days[day], lines = Object.keys(d.lines).map(function(l) { return l === '-' ? 'line unknown' : PROD_LINE_LABEL[l] || l; });
    return { key: 'prodApprove:' + day, rule: 'prodApprove', tone: 'amber',
      title: formatDate(day) + ': ' + todoPlural(d.ids.length, 'run') + ' from the supervisor’s message to approve',
      sub: lines.join(', ') + ' · ' + Object.keys(d.clients).join(', '),
      why: 'Production · a client the register never names on that line that day: work it may not have written',
      facts: [['Day', formatDate(day)], ['Runs', String(d.ids.length)], ['Waiting', Object.keys(d.qty).map(function(u) { return prodQtyText(Math.round(d.qty[u] * 100) / 100, u); }).join(' + ') || '–']],
      clears: 'Count it adds a run to the day’s plating; Leave it out keeps it out. Until then the day’s plating and the line’s efficiency leave it out.',
      go: prodGo('entries', { flag: 'approve', day: day }), goLabel: 'Open the runs', sig: 'amber|' + day + '|' + d.ids.sort().join('|') };
  });
};

/* ---------- Export and import (sep-production v1) ---------- */
function prodExport() {
  var p = prodData();
  var meta = document.querySelector('meta[name="app-build"]');
  var obj = { format: 'sep-production', version: 1, exportedAt: new Date().toISOString(), build: meta ? meta.getAttribute('content') : '',
    entries: p.entries, pastes: p.pastes, photos: p.photos, imports: p.imports, pages: p.pages, learn: p.learn,
    // The reasons and fixes a cut names by id (powercause.js): without them a cut's reason is an id nobody can read.
    powerCauses: typeof pcsList === 'function' ? pcsList() : [] };
  downloadJson('sep-production-' + localDateStr() + '.json', obj, 1);
}
/* Merge by id, never overwrite. A client is kept by id only when the book holds that id under the same name;
   otherwise it is found by name, and a name the book does not hold is counted, never invented. */
function prodMergeImport(obj, fileName) {
  var src = obj && obj.format === 'sep-production' ? obj : (obj && obj.production) || null;
  if (!src || !Array.isArray(src.entries)) return { ok: false };
  var p = prodData(), have = {}, ctx = prodCtx(), added = 0, skipped = 0, unknown = 0, bad = 0;
  p.entries.forEach(function(e) { have[e.id] = true; });
  var imp = { id: prodUid('PI'), at: Date.now(), by: stockBy(), file: fileName || '', exportedAt: src.exportedAt || '', build: src.build || '' };
  src.entries.forEach(function(e0) {
    if (!e0 || typeof e0 !== 'object' || !e0.id || have[e0.id]) { skipped++; return; }
    // A quantity is a number, never text: isFinite('300') is true, and a string qty added into a sum concatenates.
    var num = function(v) { return v == null || (typeof v === 'number' && isFinite(v)); };
    if (PROD_KINDS.indexOf(e0.kind) < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(e0.date || '') || !num(e0.qty) || !num(e0.qty2) ||
      (e0.unit != null && ['NOS', 'KG', 'BAG'].indexOf(e0.unit) < 0) || (e0.line != null && PROD_LINES.indexOf(e0.line) < 0)) { bad++; return; }
    var e = {};
    Object.keys(e0).forEach(function(k) { e[k] = e0[k]; });
    if (e.clientId != null) {
      var held = (S.clients || []).find(function(c) { return String(c.id) === String(e.clientId); });
      // Kept only where the name written is the held client's own (or reads as it): a name that reads as another
      // client used to keep the wrong id, since any match passed.
      var named = e.client ? prodMatchClient(e.client, ctx.clients) : null;
      if (!held || (e.client && relayKey(held.name) !== relayKey(e.client) && !(named && String(named.id) === String(held.id)))) e.clientId = null;
    }
    if (e.clientId == null && e.client) { var hit = prodMatchClient(e.client, ctx.clients); if (hit) e.clientId = hit.id; }
    if (e.clientId == null && e.kind !== 'downtime' && (e.client || e.part)) unknown++;
    if (!e.src) e.src = 'import';
    e.importId = e.importId || imp.id;
    prodLearnAliases([e]);
    p.entries.push(prodSparse(e));
    have[e.id] = true;
    added++;
  });
  var ph = {}; p.pastes.forEach(function(x) { ph[x.id] = true; ph['h' + x.hash] = true; });
  (src.pastes || []).forEach(function(x) { if (x && x.id && !ph[x.id] && !ph['h' + x.hash]) { p.pastes.push(x); ph[x.id] = true; } });
  var fh = {}; p.photos.forEach(function(x) { fh[x.id] = true; fh['s' + x.sha] = true; });
  (src.photos || []).forEach(function(x) { if (x && x.id && !fh[x.id] && !fh['s' + x.sha]) { p.photos.push(x); fh[x.id] = true; } });
  // A register page entered on Mine, by id: its runs are entries above, and a page the file marks replaced keeps saying so.
  var gh = {}; p.pages.forEach(function(x) { gh[x.id] = x; });
  (src.pages || []).forEach(function(x) {
    if (!x || typeof x !== 'object' || !x.id || !/^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) return;
    var mine = gh[x.id];
    if (!mine) { p.pages.push(x); gh[x.id] = x; }
    else if (x.replacedBy && !mine.replacedBy) { mine.replacedBy = x.replacedBy; mine.replacedAt = x.replacedAt || null; }
  });
  // A lesson names a client by the id of the book that wrote the file. It is kept only for an id the file's own entries show
  // under that client's name in this book (the entries' check), or a spelling that itself reads as the client: an id the two
  // books give to different clients would point the lesson at the wrong one (P127).
  var trusted = {}, heldOf = function(id) { return (S.clients || []).find(function(c) { return String(c.id) === String(id); }); };
  src.entries.forEach(function(e0) {
    if (!e0 || typeof e0 !== 'object' || e0.clientId == null || !e0.client) return;
    var held = heldOf(e0.clientId), named = prodMatchClient(e0.client, ctx.clients);
    if (held && (relayKey(held.name) === relayKey(e0.client) || (named && String(named.id) === String(held.id)))) trusted[String(held.id)] = true;
  });
  var fromL = src.learn && typeof src.learn === 'object' ? src.learn : {};
  Object.keys(fromL.clients || {}).forEach(function(key) {
    if (key in p.learn.clients) return;
    var held = heldOf(fromL.clients[key]), named = held ? prodMatchClient(key, ctx.clients) : null;
    if (held && (trusted[String(held.id)] || relayKey(held.name) === relayKey(key) || (named && String(named.id) === String(held.id)))) p.learn.clients[key] = held.id;
  });
  Object.keys(fromL.parts || {}).forEach(function(key) {
    if (key in p.learn.parts) return;
    var cid = key.split('|')[0];
    if (trusted[cid] && heldOf(cid) && fromL.parts[key] && typeof fromL.parts[key] === 'object') p.learn.parts[key] = fromL.parts[key];
  });
  // A line taught by hand names its client by id, as a part's lesson does: kept only for a client the file's entries vouch for.
  Object.keys(fromL.lines || {}).forEach(function(key) {
    var t = fromL.lines[key];
    if (key in p.learn.lines || !t || typeof t !== 'object') return;
    if (t.clientId != null && !(trusted[String(t.clientId)] && heldOf(t.clientId))) return;
    p.learn.lines[key] = t;
  });
  var causes = typeof pcsMergeImport === 'function' ? pcsMergeImport(src.powerCauses) : 0;
  imp.counts = { entries: added, skipped: skipped, unknownClient: unknown, refused: bad };
  if (causes) imp.counts.causes = causes;   // the power causes the file brought (powercause.js), only where it brought any
  if (added || causes) p.imports.push(imp);
  prodTouch();
  return { ok: true, added: added, skipped: skipped, unknown: unknown, bad: bad, causes: causes };
}
