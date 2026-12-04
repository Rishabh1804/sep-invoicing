/* ===== ATTENDANCE RELAY: the supervisor's in-time and out-time messages =====
   Staff → Day → Paste message (and Home → Paste message). The supervisor posts
   two rolls a day to the WhatsApp group: an IN-TIME roll (who stood where, from
   which slot, who is absent, and the EXTRA hours booked to each line) and an
   OUT-TIME roll (who left when: 5 pm, 8 pm, midnight, the night hold). This reads
   both into the day the Staff tab already keeps, and shows every line with what
   was read BEFORE anything is saved — the same contract as the stock paste.

   The house rules it applies are the ones the hand decode has used since August
   (soma-internal/analysis/sep-attendance-seed-*.json), and the parser was
   calibrated against those decoded days:
   - hours are the clock span FLOORED to the whole hour (8:30 → 5:00 pays 8;
     6:00 → 5:00 pays 11), no lunch deduction on a 6 AM start;
   - a monthly or daily hand's OT is hours over 8; an hourly hand is paid every
     hour and carries no OT;
   - the gate keeper stands 7 AM to 7 PM unless the roll says otherwise (BM);
   - a hand the out-time roll does not name left at 5 PM with the general shift;
   - an EXTRA tag on the 8:30 shift is coverage booked to that line; on any other
     slot it is a block, with the crew named under it and the slot's times;
   - absentees go to Flex (the area a missing hand stood in is nowhere).
   Nothing here reads `S`: the roster is passed in, so the parser is testable
   without the app and a replay over the real messages can run in Node. */

var RELAY_WA_RE = /^\s*\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp]\.?[Mm]\.?)?\]?\s*(?:-\s*)?([^:]{1,40}):\s?(.*)$/;
var RELAY_GENERAL = 510;   // 8:30 AM, the general shift's start
var RELAY_FLOOR_AREAS = ['vat-a1', 'vat-a2', 'barrel', 'pickling-vat', 'pickling-barrel'];   // the lines a block can run on
var RELAY_GENERAL_OUT = 1020;  // 5:00 PM
var RELAY_GATE = [420, 1140];  // 7 AM – 7 PM, the gate keeper's standing hours
var RELAY_MORNING = 360;   // 6:00 AM
var RELAY_NIGHT = 1200;    // 8:00 PM, the night hold's start (owner, 29 Sep 2026: "night hold here means night shift … 8 pm to 6 am")

/* ===== LEARNT FROM YOUR CORRECTIONS (owner, 29 Sep 2026: "The parser should learn from feedback and it generates
   feedback by reading if the data was changed after the paste or save") =====
   A row the roll made remembers the heading it came from and what was read (`srcHead`, `srcAreas`, `srcSlot`, `srcFrom`,
   `srcTo`). Changing its areas, or a block's in and out, on the Day view records the correction against that heading
   (relayLearnFromRow, staff.js), and the next roll with the same heading reads it that way and says so. Put back as
   read, the lesson is forgotten; the paste view lists every one with Forget. Times are learnt only for a heading with
   words in it ("night hold"): a bare "8:00 PM" is when the crew went home, and one day's exception must not move every
   day's block. `S.relayLearn = {heads: {KEY: {areas, was, text, at, day}}, slots: {KEY: {from, to, wasFrom, wasTo, …}}}`. */
function relayHeadKey(t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
/* A time is not a word however it is written: "12:00AM", "8:00PM" and "6AM" carry their meridiem on the digits, where
   the word boundary the key's AM/PM strip needs is missing, and read as worded headings (the QA of 30 Sep 2026: a bare
   "12:00AM--OUT TIME" learnt a day's block times for every roll after it). Nor are the roll's own type words (IN, OUT,
   TIME: the roll's header says which roll it is) or a range's joining words (TO, FROM, TILL): what is left of
   "12:00AM--OUT TIME" or "5 PM to 12 AM" is still only when a crew came or went. */
function relayHeadHasWords(t) {
  var s = String(t || '').replace(/\d{1,2}(?:\s*[:.]\s*\d{2})?\s*[AaPp]\.?\s?[Mm]\.?(?![A-Za-z])/g, ' ');
  return /[A-Z]{2,}/.test(relayHeadKey(s).replace(/\b(AM|PM|OUT|TIME|IN|TO|FROM|TILL)\b/g, ''));
}
function relayLearnData() {
  if (!S.relayLearn || typeof S.relayLearn !== 'object' || Array.isArray(S.relayLearn)) S.relayLearn = {};
  if (!S.relayLearn.heads || typeof S.relayLearn.heads !== 'object') S.relayLearn.heads = {};
  if (!S.relayLearn.slots || typeof S.relayLearn.slots !== 'object') S.relayLearn.slots = {};
  return S.relayLearn;
}
/* The slot a heading sits in, as the roll wrote it: 'in 08:30' (an in-time slot by its start), 'out 06:00' (an out-time
   slot by when its crew went home). A heading's lesson is kept under the heading AND its slot (relayLearnKey). */
function relaySlotTag(mode, slot) {
  var t = !slot ? null : mode === 'out' ? slot.end : slot.start;
  return (mode === 'out' ? 'out ' : 'in ') + (t == null ? '?' : relayHhmm(t));
}
function relayLearnKey(head, tag) { return relayHeadKey(head) + ' @ ' + tag; }
/* A heading made of nothing but the lines it names ("VAT A1", "VAT A 2 & PICKLING", "BERRAL + V A 2"): it says where its crew
   stood, and a block the owner corrects under it is that day's crew moving, never a way to read the heading (owner, 15 Oct
   2026: the roll "misreads area assignment in overtime"; a 9 Oct correction of an evening "VAT A1" to three lines was being
   read into every evening "VAT A1"). Outside the 8:30 shift such a heading's lesson is used once the same correction was made
   on two days (`days`): one day's correction is that day's crew moving. */
function relayHeadIsPlain(text) {
  var k = ' ' + String(text || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
  if (!relayHeaderAreas(text).length) return false;
  return !k.replace(/\b(VAT|VA|V|A|A1|A2|VA1|VA2|1|2|AND|SIDE|B[AE]R+[AE]*L+|BERAL|BARREL|PICK\w*|LINE)\b/g, ' ').trim();
}
function relayLessonDays(l) { return l ? (Array.isArray(l.days) ? l.days : l.day ? [l.day] : []) : []; }
function relayLessonApplies(head, tag, l) { return tag === 'in ' + relayHhmm(RELAY_GENERAL) || !relayHeadIsPlain(head) || relayLessonDays(l).length >= 2; }
function relaySlotLabel(tag) {
  var m = /^(in|out) (.*)$/.exec(String(tag || '')), t = m ? relayParseHhmm(m[2]) : null;
  if (!m) return 'any slot';
  return (m[1] === 'out' ? 'out at ' : 'slot from ') + (t == null ? '?' : relayClockLabel(t));
}
function _relayLearntNote(l) { return 'learnt from your correction' + (l && l.day ? ' on ' + formatDate(l.day) : ''); }

function relayKey(s) { return String(s || '').toUpperCase().replace(/[^A-Z]/g, ''); }
function relayHhmm(min) {
  if (min == null) return '';
  var m = ((min % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
function relayClockLabel(min) {
  if (min == null) return '—';
  var m = ((min % 1440) + 1440) % 1440, h = Math.floor(m / 60), mm = m % 60;
  var ap = h >= 12 ? 'PM' : 'AM', h12 = h % 12 || 12;
  return h12 + (mm ? ':' + String(mm).padStart(2, '0') : '') + ' ' + ap + (min >= 1440 ? ' (next day)' : '');
}

/* Every time in a fragment, in minutes, with its meridiem if written. "8 :00 pm",
   "5: PM", "12 am", "6--2 PM", "8:30-5pm", "7:00-7:00PM", "5 PM 6 AM". */
var RELAY_TIME_RE = /(\d{1,2})\s*(?::\s*(\d{2})?)?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?(?![\d\/])/gi;
function relayTimes(frag) {
  var out = [], m;
  var s = String(frag || '').replace(/\d{1,2}\/\d{1,2}\/\d{2,4}\/?/g, ' ');
  RELAY_TIME_RE.lastIndex = 0;
  while ((m = RELAY_TIME_RE.exec(s))) {
    var h = +m[1], mm = m[2] ? +m[2] : 0;
    if (h > 12 || mm > 59) continue;
    var hasColon = /:/.test(m[0]);
    var ap = m[3] ? (/p/i.test(m[3]) ? 'pm' : 'am') : '';
    // A bare number is a time only where it cannot be a count: with a colon, or
    // a meridiem, or as the first half of a range ("6-8 PM", "6--2 PM").
    var rangeHead = !ap && !hasColon && /^\s*-{1,3}\s*\d/.test(s.slice(m.index + m[0].length));
    if (!ap && !hasColon && !rangeHead) continue;
    out.push({ h: h, mm: mm, ap: ap, at: m.index });
  }
  // A range's head borrows nothing; a head without a meridiem before a PM tail
  // is the morning ("6-8 PM" is 6 AM to 8 PM, "8:30-5 PM" is 8:30 to 5).
  return out.map(function(t) {
    var min;
    if (t.ap === 'pm') min = (t.h % 12 + 12) * 60 + t.mm;
    else if (t.ap === 'am') min = (t.h % 12) * 60 + t.mm;
    else min = (t.h >= 1 && t.h <= 5 ? t.h + 12 : t.h) * 60 + t.mm;  // bare 5:00 is the evening
    return { min: min, ap: t.ap, h: t.h };
  });
}

/* Which areas a header names. Ordered so the VAT row co-tagged with its
   pickling hands ("VAT A1 & pickling") stays a VAT row: the pickling fold is
   the reconciler's to apply, and reading it as the pickling unit would give it
   a complement of three it never had. */
function relayHeaderAreas(text) {
  var k = ' ' + String(text || '').toUpperCase().replace(/[^A-Z0-9&]+/g, ' ') + ' ';
  var barrel = /\bB[AE]R+[AE]L+\b|\bBERAL\b|\bBARREL\b/.test(k);
  var pick = /PICK/.test(k);
  // "VAT 2" is VAT A2 as "VAT A 2" is: with no A written it read as VAT A1 (a lesson had covered it, 10 Oct 2026).
  var a1 = /\bA\s?1\b|\bVA\s?1\b|\bVAT\s?1\b/.test(k), a2 = /\bA\s?2\b|\bVA\s?2\b|\bVAT\s?2\b/.test(k);
  // Both VAT lines written with one name: "VAT 1+2", "V A 1&2", "VAT A1+A2" (owner, 15 Oct 2026: "if 2 areas have + sign
  // between them"). "+" is a space here; "PICKLING 1&2" is the pickling's own and is read above any VAT line.
  if (/\b(VAT|V\s?A|A)\s?1\s*&?\s*(A\s?|VA\s?|V\s?A\s?|VAT\s?)?2\b/.test(k)) { a1 = true; a2 = true; }
  var vat = /\bVAT\b|\bV\s?A\b/.test(k) || a1 || a2;
  var out = [];
  // "pickling VA 1 & berral" is the VAT side's pickling that also serves the
  // barrel; "pickling & berral" is the barrel unit.
  if (pick && /PICK\w*\s+(VAT|V\s?A)\b/.test(k)) return ['pickling-vat'];
  // "pickling 2 SIDE": one pickling crew serving both sides, the barrel and whichever VAT line runs (owner, 29 Sep
  // 2026) — judged against both pickling areas, never a third area.
  if (pick && /\b(2|TWO|BOTH)\s*SIDE/.test(k)) return ['pickling-vat', 'pickling-barrel'];
  // "berral & V A 2": the barrel and a VAT line in one block (the night hold). It used to stop at the barrel and
  // judge the whole crew against the barrel's complement alone.
  if (barrel && !pick && (a1 || a2)) return ['barrel'].concat(a1 ? ['vat-a1'] : []).concat(a2 ? ['vat-a2'] : []);
  if (barrel) return pick ? ['barrel', 'pickling-barrel'] : ['barrel'];
  if (pick && vat) {
    var vatFirst = /^\s*(VAT|V\s?A)\b/.test(k) && k.indexOf('PICK') > k.search(/VAT|V\s?A/);
    if (vatFirst && !(a1 && a2)) return [a2 && !a1 ? 'vat-a2' : 'vat-a1'];
    return ['pickling-vat'];
  }
  if (pick) return ['pickling-vat'];
  if (a1) out.push('vat-a1');
  if (a2) out.push('vat-a2');
  if (!out.length && vat) out.push('vat-a1');
  if (/OFFICE/.test(k)) out.push('office');
  if (/GATE/.test(k)) out.push('gate');
  if (/CIVIL/.test(k)) out.push('civil');
  if (/COLOU?R/.test(k) && !out.length) out.push('vat-a1');
  return out;
}

/* The roster, indexed for the relay. A name is found three ways, surest first:
   - EXACT: the roster name (with or without a bracketed respelling,
     "Sarat Mahato (Mahto)"), a spelling the owner placed once (`relayNames`),
     or the FIRST WORD of a longer name when no other worker shares it — the
     roll writes "SARAT" for the roster's "Sarat Mahato".
   - FOLDED: the shop's spelling drift taken out (doubled letters, SH/S, BH/B,
     W/V, EE/I), then the consonants alone — SHARAT, BUDHESWER and MAHTO land
     on Sarat, Buddheswar and Mahato. Read as, flagged, remembered on Save.
   - One letter off (two on a long name), same first letter, no tie.
   A key two workers share matches neither: that is asked, never guessed.
   `roster.skip` holds the spellings the owner said to leave out this paste. */
function relayNameVariants(name) {
  var s = String(name || '').trim(), out = [s], firsts = [];
  var firstOf = function(x) { x = x.trim(); if (x.indexOf(' ') > 0) firsts.push(x.split(/\s+/)[0]); };
  // "Sarat Mahato (Mahto)": the name without the bracket, and with the bracket
  // standing in for the word before it; "Lal (Karmu Mahato)": the bracket alone.
  var base = s.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  out.push(base);
  firstOf(base);
  var m = s.match(/^(.*?)(\S+?)\s*\(([^)]+)\)\s*$/);
  if (m) out.push(m[1] + m[3]);
  (s.match(/\(([^)]+)\)/g) || []).forEach(function(b) { b = b.slice(1, -1); out.push(b); firstOf(b); });
  // "Bhanu - B.P. Sharma": either side of the dash.
  if (/\s[-–]\s/.test(base)) base.split(/\s+[-–]\s+/).forEach(function(part) { out.push(part); firstOf(part); });
  return { all: out, firsts: firsts };
}
function relayFold(k) {
  return String(k || '').replace(/EE/g, 'I').replace(/OO/g, 'U').replace(/([A-Z])\1+/g, '$1')
    .replace(/SH/g, 'S').replace(/([BCDGJKPT])H/g, '$1').replace(/W/g, 'V').replace(/Z/g, 'J').replace(/Y/g, 'I')
    .replace(/Q/g, 'K').replace(/([A-Z])\1+/g, '$1');
}
function relaySkel(k) {
  var f = relayFold(relayKey(k));
  return f ? f[0] + f.slice(1).replace(/[AEIOU]/g, '') : '';
}
function relayRosterIndex(roster) {
  var byKey = {}, byFold = {}, bySkel = {}, list = [], firsts = {}, byName = {}, byPlaced = {};
  var put = function(map, k, w) { if (!k) return; if (!(k in map)) map[k] = w; else if (map[k] && map[k] !== w) map[k] = null; };
  (roster || []).forEach(function(w) {
    var v = relayNameVariants(w.name);
    v.all.forEach(function(n) { put(byName, relayKey(n), w); });
    (w.relayNames || []).concat(w.aliases || []).forEach(function(n) { put(byPlaced, relayKey(n), w); });
    v.firsts.forEach(function(f) { put(firsts, relayKey(f), w); });
    list.push(w);
  });
  // A key two workers share matches neither: it used to go to whoever the roster listed first. A spelling the owner
  // placed on one worker is a decision, and it beats another worker's name that reads the same way.
  Object.keys(byName).forEach(function(k) { byKey[k] = byName[k]; });
  Object.keys(byPlaced).forEach(function(k) { byKey[k] = byPlaced[k]; });
  // A first name stands for the worker only when nobody else answers to it.
  Object.keys(firsts).forEach(function(k) { if (k.length >= 3 && firsts[k] && !(k in byKey)) byKey[k] = firsts[k]; });
  Object.keys(byKey).forEach(function(k) { put(byFold, relayFold(k), byKey[k]); put(bySkel, relaySkel(k), byKey[k]); });
  var skip = {};
  Object.keys((roster && roster.skip) || {}).forEach(function(k) { if (roster.skip[k]) skip[relayKey(k)] = true; });
  return { byKey: byKey, byFold: byFold, bySkel: bySkel, list: list, skip: skip };
}
function relayEdit(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  var prev = [], i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    var cur = [i];
    for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/* The leading words that can be a name, up to three: letters only ("SHYAM
   5 PM" is Shyam at 5), and a bracketed respelling of the word before it
   ("Mahato(mahto)") is part of the name, not the rest of the line. */
function relayNameWords(words) {
  var out = [], i = 0;
  while (i < words.length && out.length < 3) {
    var w = words[i], m = w.match(/^([A-Za-z.]+)\(([A-Za-z.]+)\)?$/);
    if (m && relaySkel(m[2]) === relaySkel(m[1])) { out.push({ w: m[1], used: ++i }); continue; }
    var pm = w.match(/^\(([A-Za-z.]+)\)$/);
    if (pm && out.length && relaySkel(pm[1]) === relaySkel(out[out.length - 1].w)) { out[out.length - 1].used = ++i; continue; }
    if (!/^[A-Za-z.]+$/.test(w)) break;
    out.push({ w: w, used: ++i });
  }
  return out;
}
/* The spelling as written, as the key a placement is remembered under. */
function relayWrittenKey(words) {
  return relayKey(relayNameWords(words).map(function(x) { return x.w; }).join(''));
}
/* A name as written → the worker, and how sure. Exact (or a remembered
   spelling, or a first name nobody else has) is sure; a folded spelling or
   one letter off is READ AS and flagged; anything else is not guessed. */
function relayMatchName(words, idx, loose) {
  var nw = relayNameWords(words);
  if (!nw.length) return null;
  var key = function(n) { return relayKey(nw.slice(0, n).map(function(x) { return x.w; }).join('')); };
  var written = key(nw.length);
  if (idx.skip[written]) return null;
  var n, k;
  for (n = nw.length; n >= 1; n--) {
    k = key(n);
    if (k && idx.byKey[k]) {
      // "SARAT MAHTO" for the roster's "Sarat Mahato": the first name found it,
      // and a following word that is a spelling of the worker's other names is
      // part of the name, not the rest of the line.
      var hitW = idx.byKey[k], used = nw[n - 1].used, own = {};
      relayNameVariants(hitW.name).all.join(' ').split(/[\s().-]+/).forEach(function(x) { var sk = relaySkel(x); if (sk.length >= 2) own[sk] = true; });
      for (var j = n; j < nw.length && own[relaySkel(nw[j].w)]; j++) used = nw[j].used;
      return { w: hitW, used: used, sure: true, key: written };
    }
  }
  for (n = nw.length; n >= 1; n--) {
    k = key(n);
    if (k.length < 4) continue;
    var f = idx.byFold[relayFold(k)];
    if (f) return { w: f, used: nw[n - 1].used, sure: false, key: k };
    // The consonants alone only on a numbered line, where a name is expected:
    // a note ("MEHTA CLAMP") must not become a person by its skeleton.
    var sk = loose ? relaySkel(k) : '';
    if (sk.length >= 3 && idx.bySkel[sk]) return { w: idx.bySkel[sk], used: nw[n - 1].used, sure: false, key: k };
  }
  var k1 = key(1);
  if (k1.length >= 4) {
    var best = null, bestD = 9, tie = false;
    Object.keys(idx.byKey).forEach(function(bk) {
      if (bk[0] !== k1[0]) return;
      var d = relayEdit(k1, bk), lim = k1.length >= 7 ? 2 : 1;
      if (d > lim) return;
      if (d < bestD) { best = idx.byKey[bk]; bestD = d; tie = false; }
      else if (d === bestD && idx.byKey[bk] !== best) tie = true;
    });
    if (best && !tie) return { w: best, used: nw[0].used, sure: false, key: k1 };
  }
  return null;
}

/* The minute a WhatsApp header says the message was sent ("02/10/26, 8:50 am - …" is 530), or null: prodSplit's reading.
   The header line itself is not kept with a roll, so this is how the roll remembers when it came (Today reads it). */
var RELAY_WA_AT_RE = /^\s*\[?\d{1,2}\/\d{1,2}\/\d{2,4},?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?/;
/* Messages copied on the phone come with no year: "[05/01, 8:12 am] Name: text" (owner's paste, 1 Dec 2026). Each such line is
   given the export's shape ("05/01/2026, 8:12 am - Name: text"), day first as the phone writes it, so every reader that splits a
   paste reads it. The year is this one, or the last where that day has not come yet (a paste in January of December's messages).
   A whole paste of them had read as one message, the rolls' names as parts. */
var RELAY_WA_NOYEAR_RE = /^(\s*)\[(\d{1,2})\/(\d{1,2}),\s+(\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp]\.?[Mm]\.?)?)\]\s*(?=[^:\n]{1,40}:)/;
function relayWaYear(text, today) {
  var s = String(text == null ? '' : text);
  if (s.indexOf('[') < 0) return s;
  today = today || (typeof localDateStr === 'function' ? localDateStr() : isoOf(new Date()));
  return s.split('\n').map(function(line) {
    var m = line.match(RELAY_WA_NOYEAR_RE);
    if (!m) return line;
    var d = +m[2], mo = +m[3];
    if (mo > 12 && d <= 12) { var x = d; d = mo; mo = x; }
    var y = +today.slice(0, 4), iso = isoFromDmy(d, mo, y);
    // 29 February copied in a year that has none is last year's.
    if (!iso) { if (!isoFromDmy(d, mo, y - 1)) return line; y--; iso = isoFromDmy(d, mo, y); }
    // A day still ahead is last year's, unless the message's own head dates that same day to this year ("[dd/mm, …] Name:
    // dd/mm/yy/ IN TIME" on a device a day or two behind): there the guess gives way. A day already come keeps this year
    // whatever the head writes; the roll's own year-slip rule says a head that names another.
    if (iso > isoAddDays(today, 1)) {
      var wr = line.slice(m[0].length).match(/^[^:\n]{1,40}:\s*(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/);
      if (!(wr && +wr[1] === d && +wr[2] === mo && (wr[3].length === 2 ? 2000 + +wr[3] : +wr[3]) === y)) y--;
    }
    return m[1] + String(d).padStart(2, '0') + '/' + String(mo).padStart(2, '0') + '/' + y + ', ' + m[4].trim() + ' - ' + line.slice(m[0].length);
  }).join('\n');
}
function relaySentAt(line) {
  var t = String(line || '').match(RELAY_WA_AT_RE);
  if (!t || +t[1] > 23 || +t[2] > 59) return null;
  return t[3] ? (+t[1] % 12 + (/p/i.test(t[3]) ? 12 : 0)) * 60 + +t[2] : +t[1] * 60 + +t[2];
}
/* Split a paste into WhatsApp messages. A paste of the roll alone (no header)
   is one message. `wa` is the message's WhatsApp line before its text ("[1/10/26, 6:02 pm] Shyam: "), '' when it was
   pasted without one: a part of it handed to another screen goes with who sent it and when (relayStockParts). */
function relaySplit(text) {
  var msgs = [], cur = null;
  relayWaYear(String(text || '').replace(/\r/g, '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')).split('\n').forEach(function(line) {
    var wa = line.match(RELAY_WA_RE);
    if (wa) {
      var a = +wa[1], b = +wa[2];
      // Copied timestamps follow the phone's locale: day-first unless impossible,
      // and the bracketed iOS export is month-first.
      var monthFirst = /^\s*\[/.test(line) ? a <= 12 : (a <= 12 && b > 12);
      cur = { sentBy: wa[4].trim(), sentOn: monthFirst ? isoFromDmy(b, a, wa[3]) : isoFromDmy(a, b, wa[3]), sentAt: relaySentAt(line), wa: line.slice(0, line.length - wa[5].length), lines: [wa[5]] };
      msgs.push(cur);
      return;
    }
    // A roll pasted without its WhatsApp line still opens with its own dated
    // header ("24/09/26/ out time"); that line starts a new message.
    // A stock message carries the same kind of dated first line ("19/06/26//
    // camical use"), and pasted after a roll it is a message of its own too.
    var rollHead = /^\s*\d{1,2}\/\d{1,2}\/\d{2,4}\/*\s*((in|out)\s*-*\s*time|c[ae]mical|chemical)/i.test(line);
    if (!cur || (rollHead && cur.lines.some(function(l) { return l.trim(); }))) {
      cur = { sentBy: cur && rollHead ? cur.sentBy : '', sentOn: null, sentAt: null, wa: '', lines: [] };
      msgs.push(cur);
    }
    cur.lines.push(line);
  });
  return msgs.map(function(m) { var t = m.lines.join('\n'); if (/<This message was edited>/i.test(t)) m.edited = true; m.text = t.replace(/<This message was edited>/gi, '').trim(); delete m.lines; return m; })
    .filter(function(m) { return m.text && !/^<Media omitted>$|omitted>$/i.test(m.text); });
}

/* What kind of message this is, from its first lines. A roll's own dated head is a roll whatever follows it, the time
   written straight after it included ("01/10/26/ in time6:00 am"): prodKind (prodparse.js) reads a paste with this, and its
   own test of that head had read such a roll while this did not, so Add and Paste message said no roll was found, or sent
   the whole paste to Production and the attendance was never read (QA3-5). Now the two agree by construction. */
var RELAY_ROLL_HEAD_RE = /^\s*\d{1,2}\/\d{1,2}\/\d{2,4}\/*\s*(in|out)\s*-*\s*time/i;
/* The supervisor's day on the lines (26 Nov 2026), production and never a roll: 'opening' for "OPENING TIME … VAT A 1" heading a
   message with counts, 'barrel' for "BERRAL OUT TIME …" / "IN TIME …" with counts; else ''. One rule for relayKind and prodKind. */
var RELAY_NIGHT_WORK_RE = /^[\s\-_=*.]*(?:\d{1,2}\/\d{1,2}\/\d{2,4}\/*\s*)?night\s*work[\s\-_=*.]*$/i;
function relayIsLineDay(text) {
  var t = String(text || ''), head = t.split('\n').slice(0, 2).join(' ');
  if (!/\d\s*(?:nos|pcs|kgs?)\b/i.test(t)) return '';
  if (/^\s*-*\s*opening\s*-*\s*time/i.test(head)) return 'opening';
  if (/^\s*-*\s*b[ae]r+[ae]*l+\.?[\s-]+(?:out|in)\s*-*\s*time/im.test(t)) return 'barrel';
  // "---01/01/26/ NIGHT WORK--- / NOVA RING 300 NOS …" (27 Nov 2026): the night's work on the lines, its counts under its head.
  // A roll under a night head ("NIGHT WORK / 01/01/26 OUT TIME 6:00 AM / …") stays a roll.
  if (RELAY_NIGHT_WORK_RE.test((t.split('\n').filter(function(l) { return l.trim(); })[0] || '')) && !/(?:^|\n)[\s\d\/.-]*(?:in|out)\s*-*\s*time/i.test(t)) return 'night';
  return '';
}
function relayKind(text) {
  if (typeof CK_HEAD_RE !== 'undefined' && CK_HEAD_RE.test(String(text || '').split('\n')[0])) return 'checkin';
  var head = String(text || '').split('\n').slice(0, 2).join(' ');
  var dh = RELAY_ROLL_HEAD_RE.exec(String(text || ''));
  if (dh) return dh[1].toLowerCase();
  if (/c[ae]mical|chemical/i.test(head)) return 'stock';
  // A chemical delivery: "14/10/26/ <supplier> TO SOMA HCL 600 LTR" (stock.js, stockParseDelivery).
  if (/\bTO\s+SOMA\b/i.test(head)) return 'stock';
  var io = head.match(/\b(in|out)\s*-*\s*time(?![a-z])/i);
  // "BERRAL OUT TIME 8:50 AM … 310 NOS" (the supervisor, 26 Nov 2026): a barrel's out and in, or a line of work with its count, is
  // production, never a roll; read as the out-time roll, its batches were lost.
  if (io && relayIsLineDay(text)) io = null;
  if (io && /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(head)) return io[1].toLowerCase();
  if (io && !/pickling\s*time/i.test(head)) return io[1].toLowerCase();
  if (/c[ae]mical|chemical|stock/i.test(head)) return 'stock';
  if (/pickling\s*time/i.test(text)) return 'material';
  if (relayIsChemList(text)) return 'stock';
  return 'other';
}
/* A chemical use written with no head ("BRIGHTNER 5 LTR / NITRIC ACID 4 LTR"; the group's export of 16 Sep – 31 Oct 2026, profiled
   for the Messages build, msgprofile.js): every line a figure in kilos or litres, a chemical named, no pieces and no clock time
   (a pickling load and the barrel list carry those). Stock's own check reads it, and says what it could not place. */
function relayIsChemList(text) {
  var lines = String(text || '').split('\n').map(function(l) { return l.trim(); }).filter(Boolean);
  if (lines.length < 2 || lines.length > 25) return false;
  var unit = /\b\d+(?:\.\d+)?\s*(?:kgs?|ltrs?|litres?|liters?|l)\b/i;
  if (!lines.every(function(l) { return unit.test(l); })) return false;
  if (lines.some(function(l) { return /\b(?:nos|no|pcs?|pieces?)\b|\d{1,2}[:.]\d{2}|\d\s*[ap]\.?m\b/i.test(l); })) return false;
  var chem = typeof PROD_CHEM_IN_RE !== 'undefined' ? PROD_CHEM_IN_RE : /c[ae]mical|chemical/i;
  return lines.some(function(l) { return chem.test(l); });
}

/* The chemical stock written into a roll under its own heading, no date ("camical use camical stock"): the roll ends there
   (parseRelayRoll), and from that line on is a stock message. A roll stopped earlier by another message's dated line has
   none. '' when there is none. */
var RELAY_STOCK_HEAD_RE = /^c[ae]mical\s+(use|stock)\b|^chemical\s+(use|stock)\b/i;
/* Where the roll takes up again under the stock written into it: a slot heading ("--8:00 PM TO 6:00 AM-", "NIGHT HOLD"). The
   supervisor writes the night after the stock (owner, 25 Nov 2026); the roll had ended at the stock, and the night with it. */
function relayStockResumes(bare) {
  if (/\bnight\s*h[oa]ld\b/i.test(bare)) return true;
  if (/^\d{1,2}\s*\)/.test(bare) || !relayTimes(bare).length) return false;
  var k = relaySlotOrArea(bare);
  return !!(k && k.slot);
}
function relayStockTail(text, toEnd) {
  var lines = String(text || '').split('\n');
  for (var i = 1; i < lines.length; i++) {
    var bare = lines[i].trim().replace(/^[\s\-_=*.•]+|[\s\-_=*.•]+$/g, '').trim();
    if (!bare) continue;
    if (RELAY_STOCK_HEAD_RE.test(bare)) {
      var end = lines.length;
      // `toEnd`: the tail as it was read before 25 Nov 2026, to the message's end (a stock saved then hashed it so).
      for (var j = i + 1; j < lines.length && !toEnd; j++) {
        var b2 = lines[j].trim().replace(/^[\s\-_=*.•]+|[\s\-_=*.•]+$/g, '').trim();
        if (b2 && relayStockResumes(b2)) { end = j; break; }
      }
      return lines.slice(i, end).join('\n').trim();
    }
    var dd = bare.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\/?\s*(.*)$/);
    if (dd && isoFromDmy(dd[1], dd[2], dd[3]) && /c[ae]mical|chemical|stock|in\s*-*\s*time|out\s*-*\s*time/i.test(dd[4])) return '';
  }
  return '';
}
/* The stock in a paste, for Stock's own check: each stock message, and the stock under a roll, as it was sent (its WhatsApp
   line kept, so the check reads who sent it and when). Rolls are read in Staff; their stock was dropped (QA3-10). */
function relayStockParts(msgs) {
  var out = [];
  (msgs || []).forEach(function(m) {
    var k = relayKind(m.text), tail = k === 'in' || k === 'out' ? relayStockTail(m.text) : '';
    if (k === 'stock') out.push((m.wa || '') + m.text);
    else if (tail) out.push((m.wa || '') + tail);
  });
  return out;
}

/* One roll → per-day records. Each line keeps what it was read as, so the
   review can show the message beside the reading. */
function parseRelayRoll(text, roster, sentOn, opts) {
  var idx = relayRosterIndex(roster);
  // A roll written on a face (faces.js) is read exactly as written: its headings are picks, never free text, so a lesson
  // learnt from a correction to a pasted roll's heading would only move them (an evening "VAT A1" read as three areas).
  var learn = (!(opts && opts.exact) && roster && roster.learn) || { heads: {}, slots: {} };
  var lines = String(text || '').split('\n');
  var out = { kind: relayKind(text), date: null, days: {}, lines: [], issues: [] };
  var first = lines[0] || '';
  // "Sunday Duty 11/ 10/ 26/ IN TIME 6:00 AM": spaces after the slashes are the same date (it was read as the day sent).
  var dm = first.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{2,4})/);
  // A date the calendar lacks (31/09) reads as no date, and with no day it was sent either there is no day to put it
  // on: it is said, and nothing from it is saved (relayPlan leaves out a roll with no date).
  var dated = dm ? isoFromDmy(dm[1], dm[2], dm[3]) : null;
  // A year slipped on the phone ("26/10/28/ IN TIME", sent on 26 Oct 2026; owner, 31 Oct 2026): a day another year names that
  // falls within 60 days of the day it was sent (else today) in that day's year is read in it, and said. It had read as
  // 26 Oct 2028, a day not come, and the roll was never saved.
  var yearSlip = null;
  if (dated) {
    var refDay = sentOn || localDateStr(), near = isoFromDmy(dm[1], dm[2], refDay.slice(0, 4));
    if (near && dated.slice(0, 4) !== refDay.slice(0, 4) && Math.abs(isoDaysBetween(near, refDay)) <= 60) { yearSlip = dated.slice(0, 4); dated = near; }
  }
  // A month slipped on the phone (an in-time roll headed with the month before the one it was sent in; owner, 4 Dec 2026): a
  // written day more than 20 days from the day it was sent, whose day of the month falls within 2 days of the day sent in that month or the one either side
  // of it, is read there, and said. It had read on that month's day, in a week already paid, and said nothing. Only with the day
  // it was sent: a roll pasted bare keeps its date.
  var monthSlip = null, farDate = false;
  if (dated && sentOn && Math.abs(isoDaysBetween(dated, sentOn)) > 20) {
    var sm = +sentOn.slice(5, 7), sy = +sentOn.slice(0, 4), best = null;
    [-1, 0].forEach(function(k) {
      var m = sm + k, y = sy;
      if (m < 1) { m += 12; y -= 1; } else if (m > 12) { m -= 12; y += 1; }
      // Only a day on or before the day it was sent: a roll is never of a day not yet come (the QA chain, 4 Dec 2026).
      var c = isoFromDmy(dm[1], m, y), gap = c ? isoDaysBetween(c, sentOn) : null;
      if (c && gap >= 0 && gap <= 2 && (!best || gap < best.gap)) best = { iso: c, gap: gap };
    });
    if (best) { monthSlip = dated; dated = best.iso; out.dateShift = { from: monthSlip, days: isoDaysBetween(monthSlip, dated) }; }
    // No such day near the day sent: the date stands as written, and is said. It had been read onto a week long past unsaid.
    else farDate = true;
  }
  out.date = dated || sentOn || null;
  // The night roll is sent the morning after (owner, 30 Oct 2026: "It is sent retrospectively in the morning"): a roll with no
  // date, sent before noon, whose first heading is a night, is that night's, the day before the one it was sent.
  var nightAfter = false;
  if (!dm && sentOn && opts && opts.sentAt != null && opts.sentAt < 720) {
    var fh = null;
    lines.slice(0, 6).some(function(l) {
      var b = String(l || '').replace(/^[\s\-_=*.•]+|[\s\-_=*.•]+$/g, '').trim();
      var k = b ? relaySlotOrArea(b) : null;
      if (k && k.slot) { fh = k; return true; }
      return false;
    });
    if (fh && (fh.night || (fh.start != null && fh.start >= 960 && fh.end != null && fh.end > 1440))) {
      out.date = isoAddDays(sentOn, -1); nightAfter = true;
    }
  }
  if (!out.date) out.issues.push({ tone: 'red', text: (dm ? '"' + dm[0] + '" is not a date, and' : 'The roll carries no date, and') +
    ' the day it was sent is not known: nothing from it can be saved. Paste it with its WhatsApp line, or put the date on its first line.' });
  else if (nightAfter) out.issues.push({ tone: 'amber', text: 'The roll carries no date and was sent in the morning; its night is read as the night before (' + out.date + ').' });
  else if (!dm) out.issues.push({ tone: 'amber', text: 'The roll carries no date; read as the day it was sent.' });
  else if (!dated) out.issues.push({ tone: 'amber', text: '"' + dm[0] + '" is not a date; read as the day it was sent.' });
  else if (monthSlip) out.issues.push({ tone: 'amber', code: 'dateslip', text: '"' + dm[0] + '" is far from the day it was sent, ' + formatDate(sentOn) + '; read as ' + formatDate(dated) + ', the same day of the month nearest it. If the roll is of the date written, correct its date.' });
  else if (farDate) out.issues.push({ tone: 'amber', code: 'dateslip', text: '"' + dm[0] + '" is far from the day it was sent, ' + formatDate(sentOn) + '; read as written, ' + formatDate(dated) + '. If the roll is of another day, correct its date.' });
  else if (yearSlip) out.issues.push({ tone: 'amber', code: 'dateslip', text: '"' + dm[0] + '" names ' + yearSlip + '; read as ' + formatDate(dated) + ', the year it was ' + (sentOn ? 'sent' : 'pasted') + ' in.' });
  var headTimes = relayTimes(first.replace(/\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}\/?/, ''));
  var st = {
    mode: out.kind,
    iso: out.date,
    slot: out.kind === 'out' ? null : { start: headTimes.length && out.kind === 'in' ? headTimes[0].min : null, end: headTimes.length > 1 ? relayOutMin(headTimes[1]) : null, label: '' },
    sec: null,
    lastSec: null
  };
  if (out.kind === 'out') st.slot = { start: null, end: headTimes.length ? relayOutMin(headTimes[0]) : null, label: '', allOut: /\ball\b/i.test(first) };
  function day(iso) {
    if (!out.days[iso]) out.days[iso] = { iso: iso, people: {}, extra: [], notes: [], restOut: null, holiday: '' };
    return out.days[iso];
  }
  if (out.date) day(out.date);
  if (out.kind === 'out' && st.slot.allOut && st.slot.end != null) day(out.date).restOut = st.slot.end;

  function newSection(areas, extra) {
    st.sec = { areas: areas, absent: !!(extra && extra.absent), prod: !!(extra && extra.prod), crew: [], crewIds: [], extraLine: null };
    if (!st.sec.prod) st.lastSec = st.sec;
  }
  function slotAt() { return st.slot && st.slot.tag ? st.slot.tag : relaySlotTag(st.mode, st.slot); }

  lines.slice(1).forEach(function(raw, i) {
    // The day the line sits under (a roll can carry a second day's block): the register's cell shows a hand's lines for one day.
    var ln = { n: i + 2, raw: raw, role: '', read: '', iso: st.iso };
    var line = raw.trim();
    var bare = line.replace(/^[\s\-_=*.•]+|[\s\-_=*.•]+$/g, '').trim();
    if (!bare || st.stop) return;
    out.lines.push(ln);
    if (st.inStock) {
      if (!relayStockResumes(bare)) { ln.role = 'note'; ln.read = 'Chemical stock: read in Stock'; return; }
      st.inStock = false;
    }

    // The chemical stock written into the same message, under its own heading
    // and no date ("camical use camical stock"): the roll ends there, and the stock is Stock's (relayStockTail). More is
    // retired: the stock is read in Stock (the review's Read in Stock hands it over).
    if (RELAY_STOCK_HEAD_RE.test(bare)) {
      // The roll takes up again at a slot heading under the stock (relayStockResumes): the night is written there.
      st.inStock = true; ln.role = 'note'; ln.read = 'The chemical stock starts here; it is read in Stock';
      out.issues.push({ tone: 'info', n: ln.n, text: 'The chemical stock in this message starts here and was not read with the roll. It is read in Stock (Read in Stock, or Stock → Paste message), and saved with the roll from the messages’ check.' });
      return;
    }
    // A date inside the roll: a holiday, or a second day's block ("16/08/26/ Sunday").
    var dd = bare.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\/?\s*(.*)$/);
    if (dd) {
      var iso2 = isoFromDmy(dd[1], dd[2], dd[3]);
      // A second day's line in a roll whose date was read a month on (above) is written in the same slipped month: it moves with it.
      if (iso2 && out.dateShift && Math.abs(isoDaysBetween(out.dateShift.from, iso2)) <= 3 && isoAddDays(iso2, out.dateShift.days) <= sentOn) iso2 = isoAddDays(iso2, out.dateShift.days);
      if (iso2) {
        // Another message pasted on the end (the chemical stock, say): stop here.
        if (/c[ae]mical|chemical|stock|in\s*-*\s*time|out\s*-*\s*time/i.test(dd[4])) {
          st.stop = true; ln.role = 'note'; ln.read = 'Another message starts here; paste it on its own';
          out.issues.push({ tone: 'amber', n: ln.n, text: 'A second message starts at this line and was not read with this roll.' });
          return;
        }
        if (/holiday|puja|closed|band/i.test(dd[4])) {
          day(iso2).holiday = dd[4].trim();
          ln.role = 'note'; ln.read = 'Holiday on ' + iso2 + ': ' + dd[4].trim();
        } else {
          st.iso = iso2; day(iso2); st.nextDay = null;
          st.slot = { start: null, end: null, label: dd[4].trim() }; st.sec = null;
          // A late shift's in-times (below) end at another day's line as at a heading: the next day's block is the roll's own again.
          if (st.late) { st.mode = 'out'; st.late = false; }
          ln.role = 'head'; ln.iso = iso2; ln.read = 'Now ' + iso2 + (dd[4] ? ' (' + dd[4].trim() + ')' : '');
        }
        return;
      }
    }

    // Under a line about the next day ("NEXT DAY GENERAL SHIFT ONLY", below): every line up to the roll's next slot heading, dated
    // line or out-time head is the next day's, and nothing of it is booked for this day: not a name, not an EXTRA, not an "all
    // out", not a line or an absent list (the next day's hands by their lines). Said once, amber.
    if (st.nextDay) {
      var ndHead = !/^0*\d{1,2}\s*[)\].]/.test(bare) && !/\d\s*(?:nos|no|pcs|pc|kgs?)\b/i.test(bare) ? relaySlotOrArea(bare) : null;
      if ((ndHead && ndHead.slot) || (/^out\s*-*\s*time(?![a-z])/i.test(bare) && !/\d{1,2}\/\d{1,2}/.test(bare))) st.nextDay = null;
      else {
        ln.role = 'note'; ln.read = 'Under the next day’s line: not booked for this day';
        if (!st.nextDaySaid) { st.nextDaySaid = true; out.issues.push({ tone: 'amber', n: ln.n, text: 'The lines under "' + st.nextDay + '" are read as the next day’s: nothing under it is booked for this day. If they are this day’s, move that line.' }); }
        return;
      }
    }

    // EXTRA hours: booked to the section it sits in. A number that is a clock time is not hours: "EXTRA 5 PM TO 6 AM"
    // read as 5 hours (the QA of 30 Sep 2026, on a roll of 25 Sep). Such a tag writes a span and no hours, and is kept at
    // 0 h and asked about, never given hours the roll did not write.
    // "EXTRA16 HOURS" (a roll of Nov 2026): the figure written against the word is its hours, as with a space.
    // "07) EXTRA 4 HOURS" (the shape of a roll of 4 Dec 2026): an EXTRA numbered in the list of hands is the EXTRA all the same,
    // and is said. It had read as a name not on the roster and was left out. A hand's line that names EXTRA after the name stays a hand's.
    var exNumbered = !(st.sec && st.sec.prod) && /^0*\d{1,3}\s*[)\].]\s*extra(?:\b|(?=\d))/i.test(bare), exLine = bare;
    if (exNumbered) bare = bare.replace(/^0*\d{1,3}\s*[)\].]\s*/, '');
    var ex = bare.match(/\bextra(?:\b|(?=\d))\W*(\d+(?:\.\d+)?)\s*(?:h|$)/i) || bare.match(/\bextra(?:\b|(?=\d))\W*(\d+(?:\.\d+)?)(?!\s*(?:[:.]\s*\d|[ap]\.?\s?m\b)|\d)/i);
    var exNoHours = false;
    if (!ex && /\bextra(?:\b|(?=\d))/i.test(bare) && relayTimes(bare).length) { ex = [bare.match(/\bextra(?:\b|(?=\d))/i)[0], '0']; exNoHours = true; }
    if (exNumbered && !ex) bare = exLine;
    if (ex && !/^\d+\)/.test(bare)) {
      if (exNumbered) out.issues.push({ tone: 'info', n: ln.n, text: '"' + exLine + '" is numbered like a hand: read as the EXTRA of the block it sits in.' });
      var hrs = +ex[1];
      var times = relayTimes(bare.replace(ex[0], ''));
      if (/evening|night/i.test(bare) && (!st.slot || st.slot.start === RELAY_GENERAL || st.slot.start == null)) {
        st.slot = { start: RELAY_GENERAL_OUT, end: times.length ? relayOutMin(times[0]) : null, label: 'evening' };
        newSection([], null);
      }
      var sec = st.sec && !st.sec.prod ? st.sec : st.lastSec;
      var flagged = !!(st.sec && st.sec.prod);
      if (!sec) { newSection([], null); sec = st.sec; }
      sec.extraLine = ln;
      var general = st.slot && st.slot.start === RELAY_GENERAL && st.mode === 'in';
      var row;
      // Where a row came from travels with it (relayLearnFromRow): the heading, its slot, and every area the heading read
      // before any lesson, so "put back as read" means as the roll reads with nothing learnt.
      var collapse = function(a) { return a.length === 2 && a[0] === 'barrel' && a[1] === 'pickling-barrel' ? ['pickling-barrel'] : a.slice(); };
      if (general && sec.areas.length) {
        row = { kind: 'coverage', area: sec.areas[0], hours: hrs };
        if (sec.srcHead) { row.srcHead = sec.srcHead; row.srcAt = sec.srcAt; row.srcAreas = (sec.rawAreas || sec.areas).slice(); }
        ln.read = 'EXTRA ' + hrs + ' h booked to ' + relayAreaName(sec.areas[0]);
      } else {
        var from = st.mode === 'out' ? (st.slot && st.slot.rangeStart != null ? st.slot.rangeStart : RELAY_GENERAL_OUT)
          // The night shift starts when it starts (8 PM); any other evening slot on an in-time roll is read from 5 PM.
          : (st.slot && st.slot.night && st.slot.start != null) ? st.slot.start
          : (st.slot && st.slot.start >= RELAY_GENERAL_OUT) ? RELAY_GENERAL_OUT : (st.slot && st.slot.start != null ? st.slot.start : RELAY_MORNING);
        var to = st.mode === 'out' ? (st.slot && st.slot.end) : (st.slot && st.slot.end != null && st.slot.end !== st.slot.start ? st.slot.end : (from === RELAY_MORNING ? RELAY_GENERAL : null));
        // Barrel and its pickling are one unit to the reconciler; the shop's own
        // decodes name a morning block there as the pickling side.
        // A crew that wrote its own out-time ("SAMBHU 6:00 am") ends the block there.
        // When the group's own times differ, the block is the ones who stayed
        // latest (the others went home before it started).
        var crewIds = sec.crewIds.filter(function(id, k) { return sec.crewIds.indexOf(id) === k; });
        // The gate keeper's 7 PM is their standing hours, not the block's (three hands out at 6 PM and the gate keeper at 7 PM over "EXTRA 3 HOURS", 13 Oct
        // 2026): they are in no block while anybody else is under the tag; read as its whole crew, the EXTRA was theirs.
        var notPost = crewIds.filter(function(id) { var w0 = (roster || []).find(function(r) { return String(r.id) === String(id); }); return !w0 || (w0.area !== 'gate' && w0.area !== 'office'); });
        if (notPost.length) crewIds = notPost;
        if (st.mode === 'out' && crewIds.length) {
          var outs = crewIds.map(function(id) { var pp = day(st.iso).people[id]; return pp ? pp.outExp : null; });
          var known = outs.filter(function(o) { return o != null; });
          if (known.length === outs.length && known.length) {
            var latest = Math.max.apply(null, known);
            to = latest;
            crewIds = crewIds.filter(function(id, k) { return outs[k] === latest; });
          }
        }
        var crewNames = crewIds.map(function(id) { return day(st.iso).people[id].name; });
        var bAreas = sec.learnt ? sec.learnt.areas.slice() : collapse(sec.areas);
        row = { kind: 'block', areas: bAreas, crew: crewNames, hours: hrs, from: relayHhmm(from), to: to == null ? '' : relayHhmm(to) };
        if (sec.srcHead) { row.srcHead = sec.srcHead; row.srcAt = sec.srcAt; row.srcAreas = collapse(sec.rawAreas || sec.areas); }
        // The times as read, on every block: a roll pasted again finds its slot by them even after the owner corrected
        // the block's times (relayExtraSlot). Only a heading with words is also a lesson (srcSlot).
        row.srcFrom = row.from; row.srcTo = row.to;
        if (st.slot && st.slot.label && relayHeadHasWords(st.slot.label)) row.srcSlot = st.slot.label;
        ln.read = 'EXTRA ' + hrs + ' h, block ' + relayClockLabel(from) + ' – ' + (to == null ? '?' : relayClockLabel(to)) +
          (row.areas.length ? ', ' + row.areas.map(relayAreaName).join(' + ') : ', no line named') + ', crew ' + (row.crew.length ? row.crew.length : 'not named');
        if (!row.crew.length) out.issues.push({ tone: 'amber', n: ln.n, text: 'EXTRA ' + hrs + ' h has no crew named under it; it is kept, and reads Not checkable on the Areas card.' });
      }
      if (flagged) out.issues.push({ tone: 'amber', n: ln.n, text: 'EXTRA ' + hrs + ' h sits under the production notes; read against the last line above them.' });
      if (exNoHours) {
        ln.read += ' (no hours written)';
        out.issues.push({ tone: 'amber', n: ln.n, text: '"' + bare + '" writes times, not hours: no hours written, so it is kept at 0 h. Type the hours on the Day view.' });
      }
      ln.role = 'extra';
      day(st.iso).extra.push(row);
      // The tag closes its group: names after it are the next crew.
      var keep = sec.areas.slice(), was = sec.slotOnly, srcHead = sec.srcHead, lrn = sec.learnt, srcAt = sec.srcAt, raw = sec.rawAreas;
      newSection(keep, null); st.sec.slotOnly = was; st.sec.headText = ''; st.sec.srcHead = srcHead; st.sec.learnt = lrn;
      st.sec.srcAt = srcAt; st.sec.rawAreas = raw;
      return;
    }

    // An in-time roll that ends with its own out-times ("Out time" then names).
    // The time may run on ("Out time5:00 pm"): relayKind's test of the same word (the QA chain, 2 Oct 2026).
    if (/^out\s*-*\s*time(?![a-z])/i.test(bare) && !/\d{1,2}\/\d{1,2}/.test(bare)) {
      var ot2 = relayTimes(bare);
      st.mode = 'out'; st.late = false; day(st.iso).hasOut = true;
      // "Out time 5:00 PM ALL": everyone left then, as the same words on an out-time roll's first line say.
      if (ot2.length && /\ball\b/i.test(bare)) day(st.iso).restOut = relayOutMin(ot2[0]);
      st.slot = { start: null, end: ot2.length ? relayOutMin(ot2[0]) : null, label: bare };
      newSection([], null); st.sec.slotOnly = true;
      ln.role = 'head'; ln.read = 'Out-times from here';
      return;
    }

    // "---IN TIME- 3:00 PM---" among an out-time roll's headings (a late shift's hands, written on the roll that carries their
    // out; 3 Dec 2026): the hands under it came in then. It had been read as one more out-time, so a hand in at 3 PM and out
    // at 11 PM was read in at 8:30 AM. Only an in-time alone, read as a slot: a heading that writes both ends ("IN TIME 7:00 PM
    // OUT TIME 5:00 AM") or a night's ("IN TIME 8:00 PM NIGHT HOLD") is a block with its own out, and a line of the roll's
    // work ("---IN TIME 1:20 PM---" under WORK, the barrel's) is no heading of hands; all three read as before. The work is
    // known only under a heading of the word alone: under one that holds a figure ("WORK V A 1") no work section opens, and a
    // barrel's in-time there is taken as the hands' (said; a hand named straight under it has no out, said by name). The
    // in-times run to the next slot heading, which is an out again whether it writes OUT TIME or a clock alone (below), or
    // to another day's line.
    var lateK = (st.mode === 'out' || st.late) && !(st.sec && st.sec.prod) && /^in\s*-*\s*time(?![a-z])/i.test(bare) && !/\d{1,2}\/\d{1,2}/.test(bare) &&
      !/out|night|hold/i.test(bare) && relayTimes(bare).length === 1 ? relaySlotOrArea(bare) : null;
    if (lateK && lateK.slot) {
      st.mode = 'in'; st.late = true;
      // The hands' in-time. The work written under the roll reads this heading as it did before (prodFromRoll).
      ln.lateIn = true;
      out.issues.push({ tone: 'info', n: ln.n, text: '"' + bare + '" among the out-times: the hands under it came in at ' + relayClockLabel(relayTimes(bare)[0].min) + '.' });
    }

    // "All out" / "Baki sab 5 pm out": everyone not named leaves at that time.
    if (/^all\s*(out)?$|baki\s*sab|all\s+out/i.test(bare)) {
      var at = relayTimes(bare);
      var t = at.length ? relayOutMin(at[0]) : (st.slot && st.slot.end != null ? st.slot.end : RELAY_GENERAL_OUT);
      day(st.iso).restOut = t;
      ln.role = 'rest'; ln.read = 'Everyone not named left at ' + relayClockLabel(t);
      return;
    }

    var numbered = bare.match(/^0*(\d{1,2})\s*[)\].]\s*(.*)$/);
    // A number with no bracket after it ("14 NAME", as an out-time roll of 7 Oct 2026 wrote one) is a numbered line when what follows is a
    // name on the roster as written: a quantity ("10 BAGS") or a note never is. Read as a note, the hand's out stayed at 5 PM.
    if (!numbered) {
      var nb = bare.match(/^0*(\d{1,2})\s+([A-Za-z].*)$/), nh = nb ? relayMatchName(nb[2].split(/[\s\-–,]+/).filter(Boolean), idx, false) : null;
      if (nh && nh.sure) numbered = nb;
    }
    // "07);NAME" (a roll of 21 Nov 2026): the stray mark after the number is not the name's. "NAME7:00 am": a time written
    // against the name is the name and its time (a roll of 26 Sep 2026). Both had been asked as names not on the roster.
    var body = (numbered ? numbered[2].replace(/^[.)\]:;,\s]+/, '').trim() : bare).replace(/^([A-Za-z]{2,})(\d{1,2}\s*[:.]\s*\d{2})/, '$1 $2');
    var words = body.split(/[\s\-–,]+/).filter(Boolean);
    var hit = words.length && /^[A-Za-z]/.test(words[0]) ? relayMatchName(words, idx, !!numbered) : null;
    // A heading that is a night or a span ("NIGHT HOLD-8 PM TO 6 AM") is a heading, though its first word is a hand's first name
    // (the roster's "Night Guard", 31 Oct 2026): read as him, the night hold's crew stayed on the slot above, out at 5 or 8 PM.
    // Only the whole name written ("NIGHT GUARD") is the person.
    if (hit && !numbered) {
      var headK = relaySlotOrArea(bare);
      if (headK && headK.slot && (headK.night || (headK.start != null && headK.end != null)) &&
          relayKey(words.slice(0, hit.used).join('')) !== relayKey(hit.w.name)) hit = null;
    }
    // "MORNING RING 260 NOS" (a client's work, its name a slot word) is work, not a slot's heading: a line with a
    // count or a weight heads nothing, wherever it stands. It had closed the night above it as a slot of its own.
    // "NEXT DAY GENERAL SHIFT ONLY" (a roll's last line, 1 Dec 2026): a line about another day is a note of this roll, never one
    // of its slot headings. It had read as the 8:30 shift's heading. What is written under it is the next day's (above; under an
    // absent list its names had read absent, though in that morning).
    // A heading that writes a clock with its night or hold ("NEXT DAY 6:00 AM NIGHT HOLD") is this roll's own and is read as one.
    if (!numbered && !hit && /^[\s\-_=*.]*(?:next\s*day|tomorrow)/i.test(bare) && !(/night|hold/i.test(bare) && relayTimes(bare).length)) {
      ln.role = 'note'; ln.read = 'A note about the next day';
      day(st.iso).notes.push(bare);
      st.nextDay = bare; st.nextDaySaid = false;
      return;
    }
    var isHeaderish = !numbered && !hit && !/\d\s*(?:nos|no|pcs|pc|kgs?)\b/i.test(bare) && relaySlotOrArea(bare);
    // Under WORK, a line with a figure and no clock that reads as a slot only by a word ("GAMMA 14 CD 310", its unit wrapped to the
    // line below; here made up) is work, not a heading: it had closed the work as the 8:30 shift's heading and its load was lost.
    if (isHeaderish && isHeaderish.slot && st.sec && st.sec.prod && /\d/.test(bare) && !relayTimes(bare).length && !(isHeaderish.areas && isHeaderish.areas.length) &&
      !/^\s*[-_=*]{2,}/.test(ln.raw)) isHeaderish = null;   // a line the supervisor ruled ("---NIGHT 10 TO 6---") is a heading still

    if (!hit && !numbered && isHeaderish) {
      var kindH = isHeaderish;
      // A line's night on the schedule (shifts.js): a night heading that writes no time is the schedule's night, and one that
      // writes one keeps the schedule's other end, where 8 PM to 6 AM was the night hold's.
      // A heading that writes an evening start running past midnight ("6 PM TO 6 AM VAT A 1") is the night too.
      var nightish = kindH.night || (kindH.start != null && kindH.start >= 960 && kindH.end != null && kindH.end > 1440);
      var sched = kindH.slot && nightish && opts && typeof opts.night === 'function' && st.iso ? opts.night(st.iso, kindH.areas) : null;
      var nightA = sched ? sched.start : RELAY_NIGHT, nightB = sched ? sched.end : 1440 + RELAY_MORNING;
      if (sched && kindH.nightDefault) { kindH.start = nightA; kindH.end = nightB; }
      if (kindH.slot) {
        // The late shift's in-times end at the next slot heading: on an out-time roll that is an out, as every heading of it
        // is but the in-time alone. A clock alone after it ("---11:00 PM---") had been read as a slot's start: the hands under
        // it in at 11 PM with no out.
        if (st.late && !ln.lateIn) { st.mode = 'out'; st.late = false; }
        // A heading that writes both ends ("night hold-8 pm to 6 am") gives its block both: the start is no longer
        // taken to be 5 PM. A single time is only when the crew under it went home.
        if (st.mode === 'out') {
          // A night heading that writes one time keeps the night hold's other end (8 PM to 6 AM): "night hold 6 am" still
          // starts at 8 PM, and "night hold 8 pm" still runs to 6 AM. It started at 5 PM, or ended at 8 PM.
          if (kindH.night && kindH.end == null && kindH.single != null) {
            if (kindH.single >= 1440) { kindH.start = nightA; kindH.end = kindH.single; }
            else { kindH.start = kindH.single; kindH.end = nightB; }
          }
          st.slot = { start: null, end: kindH.end != null ? kindH.end : (kindH.single != null ? kindH.single : null), label: bare,
            rangeStart: kindH.end != null || kindH.night ? kindH.start : null, sched: !!sched };
        } else {
          // The night hold is the night shift, 8 PM to 6 AM (owner, 30 Sep 2026: "night hold is night shift"), on an
          // in-time roll as on an out-time one: a heading with one time keeps the other end, and is never the morning.
          if (kindH.night && kindH.end == null && kindH.single != null) {
            if (kindH.single >= 1440) { kindH.start = nightA; kindH.end = kindH.single; }
            else { kindH.start = kindH.single; kindH.end = nightB; }
          }
          var sStart = kindH.start;
          // A slot ahead of the 8:30 shift on an in-time roll is the morning: the
          // relay has headed it "6:00 pm" before, and BM ruled that a mislabel.
          var pmSlot = !kindH.night && !sched && sStart != null && sStart >= 960 && sStart <= 1200 && !st.sawGeneral && out.kind === 'in' && st.mode === 'in';
          if (pmSlot && /8\s*:\s*30/.test(lines.slice(i + 2).join(' '))) {
            sStart -= 720;
            out.issues.push({ tone: 'amber', n: ln.n, text: '"' + bare + '" comes before the 8:30 shift, so it is read as ' + relayClockLabel(sStart) + '.' });
          } else if (pmSlot && relaySlotHoldsShift(lines, i + 2)) {
            // With no 8:30 heading at all, a PM heading over the day's lines and the absent lists IS the 8:30 shift, headed
            // wrong (the rolls of 22 and 23 Sep 2026 wrote "8:00 PM" there). Read as an evening start, every hand under it
            // came in at 8 PM and was out at 5 PM the next day: 21 hours, 13 of them OT (the QA of 30 Sep 2026).
            sStart = RELAY_GENERAL;
            out.issues.push({ tone: 'amber', n: ln.n, text: '"' + bare + '" holds the day\'s lines and the absent lists, and the roll has no 8:30 heading, so it is read as the 8:30 shift.' });
          }
          if (sStart === RELAY_GENERAL) st.sawGeneral = true;
          st.slot = { start: sStart, end: kindH.end, label: bare, night: !!kindH.night, sched: !!sched };
          kindH.start = sStart;
        }
        // Which slot this is, as the roll wrote it: taken before a learnt time moves it, so a heading's lesson keeps
        // finding its slot (slotAt).
        st.slot.tag = relaySlotTag(st.mode, st.slot);
        var ls = relayHeadHasWords(bare) ? learn.slots[relayHeadKey(bare)] : null;
        if (ls && relayParseHhmm(ls.from) != null && relayParseHhmm(ls.to) != null) {
          var lf = relayParseHhmm(ls.from), lt = relayParseHhmm(ls.to);
          if (lt <= lf) lt += 1440;
          if (st.mode === 'out') { st.slot.rangeStart = lf; st.slot.end = lt; } else { st.slot.start = lf; st.slot.end = lt; kindH.start = lf; }
          st.slot.learnt = ls;
          out.issues.push({ tone: 'info', n: ln.n, text: '"' + bare + '" read as ' + relayClockLabel(lf) + ' – ' + relayClockLabel(lt) + ', ' + _relayLearntNote(ls) + '.' });
        }
        newSection(kindH.areas || [], null);
        st.sec.slotOnly = !(kindH.areas && kindH.areas.length);
        ln.role = 'head';
        ln.read = st.mode === 'out' ? 'Out at ' + relayClockLabel(st.slot.end) + (kindH.start != null && kindH.end != null && kindH.start !== kindH.end ? ' (from ' + relayClockLabel(kindH.start) + ')' : '')
          : 'Slot from ' + relayClockLabel(kindH.start);
        // The slot as this reader settled it, for Production's reading of the work under it (prodFromRoll): a heading that
        // writes both ends ("NIGHT 8 PM TO 6 AM") is the night's whole span, never only the hour the crew went home.
        if (st.mode === 'out') {
          ln.slotTo = st.slot.end;
          ln.slotFrom = st.slot.rangeStart != null ? st.slot.rangeStart : (kindH.start != null && kindH.end != null && kindH.start !== kindH.end ? kindH.start : null);
        } else { ln.slotFrom = st.slot.start; ln.slotTo = st.slot.end != null ? st.slot.end : null; }
        if (kindH.areas && kindH.areas.length) ln.read += ', ' + kindH.areas.map(relayAreaName).join(' + ');
        return;
      }
      if (kindH.prod) { newSection([], { prod: true }); ln.role = 'head'; ln.read = 'Production notes'; return; }
      // Two header lines with nobody between them are one header
      // ("pickling & berral" over "Vat A1 A 2 pickling").
      if (st.sec && !st.sec.crew.length && !st.sec.absent && !st.sec.prod && !st.sec.slotOnly && st.sec.headText && !kindH.absent) {
        var joined = st.sec.headText + ' ' + bare;
        kindH = { areas: relayHeaderAreas(joined) };
        bare = joined;
      }
      // An area written just after a tag names the block the tag booked
      // ("EXTRA 9 hour" then "VAT A 1 & pickling").
      var prevLn = out.lines[out.lines.length - 2];
      var lastRow = day(st.iso).extra[day(st.iso).extra.length - 1];
      if (prevLn && prevLn.role === 'extra' && lastRow && lastRow.kind === 'block' && !lastRow.areas.length && (kindH.areas || []).length) {
        lastRow.areas = kindH.areas.length === 2 && kindH.areas[0] === 'barrel' && kindH.areas[1] === 'pickling-barrel' ? ['pickling-barrel'] : kindH.areas.slice();
        ln.role = 'head'; ln.read = 'The block above ran on ' + lastRow.areas.map(relayAreaName).join(' + ');
        return;
      }
      // A lesson is kept for the heading in its slot: the same "VAT A 1" under the 8:30 shift and under an evening block
      // are two readings, and a correction to one must not move the other (the 8:30 shift's decides where hands stood).
      var at = slotAt(), rawAreas = (kindH.areas || []).slice();
      var lh = !kindH.absent ? learn.heads[relayLearnKey(bare, at)] : null;
      if (lh && !relayLessonApplies(bare, at, lh)) lh = null;
      if (lh && Array.isArray(lh.areas)) {
        kindH.areas = lh.areas.slice();
        out.issues.push({ tone: 'info', n: ln.n, text: '"' + bare + '" read as ' + (lh.areas.map(relayAreaName).join(' + ') || 'no line') + ', ' + _relayLearntNote(lh) + '.' });
      }
      newSection(kindH.areas || [], { absent: kindH.absent });
      st.sec.headText = bare;
      st.sec.srcHead = bare;
      st.sec.srcAt = at;
      st.sec.rawAreas = rawAreas;
      st.sec.learnt = lh || null;
      ln.role = 'head';
      ln.read = kindH.absent ? 'Absent' : (kindH.areas.length ? kindH.areas.map(relayAreaName).join(' + ') : 'Section');
      return;
    }

    if (!hit) {
      ln.role = numbered ? 'unknown' : 'note';
      ln.read = numbered ? 'Not on the roster: ' + words.slice(0, 2).join(' ') : 'Note (not a name)';
      if (numbered) {
        var ukey = relayWrittenKey(words) || relayKey(words[0]);
        out.issues.push(idx.skip[ukey]
          ? { tone: 'info', n: ln.n, text: '"' + words.slice(0, 2).join(' ') + '" left out, as you chose.', name: words.slice(0, 2).join(' '), key: ukey }
          : { tone: 'red', n: ln.n, text: '"' + words.slice(0, 2).join(' ') + '" is not on the roster. Pick who it is, or it is left out.', name: words.slice(0, 2).join(' '), key: ukey });
      }
      else day(st.iso).notes.push(bare);
      if (numbered) ln.unknown = words[0] || '';
      return;
    }

    // A person.
    var w = hit.w;
    var rest = words.slice(hit.used).join(' ');
    var p = day(st.iso).people[w.id] || (day(st.iso).people[w.id] = { id: w.id, name: w.name, st: 'P', areas: null, generalArea: null, inExp: null, inSlot: null, outExp: null, outSlot: null, lines: [], readAs: '' });
    p.lines.push(ln.n);
    if (!hit.sure) {
      var asWritten = words.slice(0, hit.used).join(' ');
      p.readAs = asWritten;
      out.issues.push({ tone: 'amber', n: ln.n, text: '"' + asWritten + '" read as ' + w.name + '.', name: asWritten, key: hit.key, id: w.id });
    }
    var absent = (st.sec && st.sec.absent) || /\babsent\b|^A+\b|\bA$/i.test(rest);
    var tms = relayTimes(rest);
    // "LAL NIGHT" on an in-time roll (owner's rolls of 29 and 30 Oct 2026, under the absent list or the office): the hand works the
    // night, not the 8:30 shift. Not absent and not on the shift: their times come from the night on the out-time roll.
    if (st.mode === 'in' && /\bnight\b/i.test(rest) && !tms.length) {
      p.st = 'P'; p.nightNote = true;
      ln.role = 'name'; ln.person = w.id; ln.read = w.name + ': on the night';
      out.issues.push({ tone: 'info', n: ln.n, text: w.name + ' is on the night, not the 8:30 shift: the out-time roll\'s night gives the times.' });
      return;
    }
    if (absent) {
      p.st = 'A';
    } else {
      if (!st.sec || st.sec.prod) { newSection([], null); st.sec.slotOnly = true; }
      // The same hand twice under one heading (owner, 25 Nov 2026: a 6 AM block of four named one of them twice, and the fourth,
      // who was there, was booked to 8:30): one of the two is someone else. Said, never guessed.
      if (st.sec.crewIds.indexOf(w.id) >= 0) out.issues.push({ tone: 'amber', n: ln.n, text: w.name + ' is named twice under this heading: one of the two may be someone else. Check the hand who was there.' });
      st.sec.crew.push(w.name);
      st.sec.crewIds.push(w.id);
      var areas = st.sec ? st.sec.areas : [];
      if (areas.length) {
        var a = areas.indexOf(w.area) >= 0 ? w.area : areas[0];
        // The office and the gate share a header ("office & gate keeper"); a
        // hand whose post is one of them stands at his own.
        if ((a === 'office' || a === 'gate' || a === 'civil') && (w.area === 'office' || w.area === 'gate' || w.area === 'civil')) a = w.area;
        if (st.slot && st.slot.start === RELAY_GENERAL) p.generalArea = a;
        else if (!p.areas) p.areas = a;
      }
      // Times written beside the name are the hand's own; a slot's are the
      // crew's. The gate keeper reads only his own (his hours are standing).
      if (st.mode === 'out') {
        if (tms.length >= 2) { p.inExp = relayMin(p.inExp, tms[0].min); p.outExp = relayOutMin(tms[tms.length - 1]); }
        else if (tms.length === 1) p.outExp = relayOutMin(tms[0]);
        else if (st.slot && st.slot.end != null) p.outSlot = st.slot.end;
        // A hand under a line's scheduled night came in for it: with no in-time of their own on the day (no 8:30 shift, no
        // mark), they are in at the night's start, never at 8:30 (21 hours to 6 AM).
        // So did a hand under a night hold that writes its start ("NIGHT HOLD 6 PM TO 6 AM"), scheduled or not.
        if (st.slot && st.slot.rangeStart != null && (st.slot.sched || (st.slot.end != null && st.slot.end > 1440 && st.slot.rangeStart >= 960)))
          p.nightIn = relayMin(p.nightIn, st.slot.rangeStart);
      } else {
        var slotIn = st.slot && st.slot.start != null ? st.slot.start : null;
        if (tms.length >= 2) { p.inExp = relayMin(p.inExp, tms[0].min); p.outExp = relayOutMin(tms[tms.length - 1]); }
        else if (tms.length === 1) {
          // "BIRSA 12 PM OUT" under the 8:30 shift (owner's roll of 27 Oct 2026) is noon: the shop's "12 pm" for midnight is a
          // night block's. Read as midnight, a hand who left at noon was paid 15 hours.
          if (tms[0].ap === 'pm' && tms[0].h === 12 && st.slot && st.slot.start === RELAY_GENERAL) p.outExp = 720;
          else if (tms[0].ap === 'pm' || tms[0].min >= 720) p.outExp = relayOutMin(tms[0]);
          else p.inExp = relayMin(p.inExp, tms[0].min);
        }
        if (slotIn != null) p.inSlot = relayMin(p.inSlot, slotIn);
        // Under a late shift's in-time on an out-time roll: kept, for the two things the plan says of such a hand.
        if (st.late && slotIn != null) p.lateIn = slotIn;
        // A slot that starts in the evening (the night hold, a block) and says when it ends: that is when its hands went
        // home. With no out taken from it, a hand who came at 8 PM was read as out at 5 PM, and so at 5 PM the NEXT day.
        // The morning and the 8:30 shift keep the 5 PM default: their hands stand the general shift after them.
        if (slotIn != null && slotIn >= RELAY_GENERAL_OUT && st.slot.end != null && st.slot.end > slotIn) {
          p.outSlot = p.outSlot == null ? st.slot.end : Math.max(p.outSlot, st.slot.end);
        }
      }
      p.st = 'P';
    }
    ln.role = 'name';
    ln.person = w.id;
    ln.read = w.name + (absent ? ': absent' : '') + (hit.sure ? '' : ' (read from "' + p.readAs + '")');
  });
  return out;
}
function relayMin(a, b) { return a == null ? b : b == null ? a : Math.min(a, b); }
/* An out-time: midnight and the small hours are the next day. */
function relayOutMin(t) {
  var m = t.min;
  if (t.ap === 'am' && t.h === 12) return 1440;
  if (t.ap === 'pm' && t.h === 12) return 1440;           // "12 pm" on an out roll means midnight
  if (t.ap === 'am' && m < 720) return m + 1440;         // "6 AM" out: the next morning
  if (!t.ap && m < 420) return m + 1440;
  return m;
}
function relayAreaName(id) {
  var a = (typeof STAFF_AREAS !== 'undefined' ? STAFF_AREAS : []).find(function(x) { return x.id === id; });
  return a ? a.label : id;
}
/* A header line: a slot ("----6:00 am---", "morning ot", "general shift",
   "HOLD NIGHT", "6:00 pm 6:00 am"), an area, absent, or production. */
function relaySlotOrArea(bare) {
  var up = bare.toUpperCase();
  if (/\b(WORK|PRODUCTION)\b/.test(up) && !/\d/.test(up)) return { prod: true };
  var times = relayTimes(bare);
  var words = up.replace(/\d{1,2}\s*:?\s*\d{0,2}\s*(AM|PM)?/g, ' ').replace(/[^A-Z&]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  var slotWords = ['OUT', 'TIME', 'IN', 'AM', 'PM', 'NIGHT', 'HOLD', 'TO', 'FROM', 'TILL', 'MORNING', 'OT', 'GENERAL', 'GANRAL', 'SHIFT', 'SHIPT', 'EVENING', 'M', 'P', 'A'];
  var areas = relayHeaderAreas(bare);
  var absent = /ABSENT/.test(up);
  if (times.length && !absent) {
    var start = times[0].min, end = times.length > 1 ? relayOutMin(times[1]) : null;
    if (words.every(function(w) { return slotWords.indexOf(w) >= 0; }) || areas.length) return { slot: true, start: start, end: end, single: relayOutMin(times[0]), areas: areas, night: /NIGHT/.test(up) };
  }
  if (/MORNING/.test(up)) return { slot: true, start: RELAY_MORNING, end: RELAY_GENERAL, areas: areas };
  if (/G[AE]N[AE]?RAL/.test(up)) return { slot: true, start: RELAY_GENERAL, end: RELAY_GENERAL_OUT, areas: areas };
  // The night hold runs 8 PM to 6 AM (owner, 29 Sep 2026); times written on the heading win over this.
  if (/NIGHT/.test(up)) return { slot: true, start: RELAY_NIGHT, end: 1440 + RELAY_MORNING, areas: areas, night: true, nightDefault: true };
  if (absent) return { absent: true, areas: [] };
  if (/\b(MONTHLY|WEEKLY)\b/.test(up) && words.length <= 2) return { areas: [] };
  if (areas.length) return { areas: areas };
  return null;
}

/* Whether the lines under a heading, up to the next slot heading, are the general shift's: an area section and the absent
   lists (the in-time roll's own shape). An evening block on an in-time roll has its line and its crew, never the absent. */
function relaySlotHoldsShift(lines, from) {
  var area = false, absent = false;
  for (var j = from; j < lines.length; j++) {
    var b = String(lines[j] || '').trim().replace(/^[\s\-_=*.•]+|[\s\-_=*.•]+$/g, '').trim();
    if (!b || /^0*\d{1,2}\s*[)\].]/.test(b)) continue;
    if (/^out\s*-*\s*time(?![a-z])/i.test(b)) break;
    var k = relaySlotOrArea(b);
    if (!k) continue;
    if (k.slot) break;
    if (k.absent) absent = true;
    else if (k.areas && k.areas.length) area = true;
  }
  return area && absent;
}

/* The per-person reading → marks the Staff tab keeps. `comp` decides hours
   versus OT, so the roster is consulted here too. `outKnown` says whether an
   out-time roll has been read for the day: without one a present hand is
   provisionally out at 5 PM, and the review says so. */
function relayPersonMark(p, w, restOut) {
  if (p.st === 'A') return { st: 'A', ot: 0, hours: 0, area: 'flex', inMin: null, outMin: null };
  // No line written: a floor hand floats (Flex); the office and the gate are posts.
  var area = p.generalArea || p.areas || (w && (w.area === 'office' || w.area === 'gate' || w.area === 'civil') ? w.area : 'flex');
  var gate = area === 'gate';
  var inMin, outMin, said = true;
  if (gate) {
    inMin = p.inExp != null ? p.inExp : RELAY_GATE[0];
    if (p.outExp != null) outMin = p.outExp; else { outMin = RELAY_GATE[1]; said = false; }
  } else {
    inMin = relayMin(p.inExp, p.inSlot);
    // On the night (the in-time roll's "NAME NIGHT") with no night read yet: present, no times and no hours until the out-time roll
    // gives the night's (an in-time kept now would stand against the night's start when that roll is pasted).
    if (inMin == null && p.nightIn == null && p.nightNote) return { st: 'P', ot: 0, hours: 0, area: area, inMin: null, outMin: null };
    if (inMin == null) inMin = p.nightIn != null ? p.nightIn : RELAY_GENERAL;
    if (p.outExp != null) outMin = p.outExp;
    else if (p.outSlot != null) outMin = p.outSlot;
    // A late shift's hand whom no out-time names: the general shift's 5 PM is not his out. No out, and so no hours, until one is
    // written (said by the plan). He had read in at 3 PM, out at 5 PM, two hours, with nothing said.
    else if (p.lateIn != null && restOut == null) { outMin = null; said = false; }
    else { outMin = restOut != null ? restOut : RELAY_GENERAL_OUT; said = false; }
  }
  // An out the roll wrote for the hand or their slot that is not after they came ran past midnight. One it did not write
  // for them (5 PM, the gate's 7 PM, "everyone else left at") is the others' time: before the hand came in, it is no
  // out-time of theirs at all, never the same hour the next day (21 hours off an 8 PM heading, the QA of 30 Sep 2026).
  if (outMin != null && outMin <= inMin) { if (said) outMin += 1440; else outMin = null; }
  var h = relayHoursOf(inMin, outMin, w, area);
  return { st: 'P', ot: h.ot, hours: h.hours, area: area, inMin: inMin, outMin: outMin };
}
/* Hours and OT from an in and an out, the one rule for a roll and for times typed on Staff → Day: the clock span floored
   to the whole hour (8:30 → 5:00 is 8); a monthly or daily hand's OT is the hours over 8; an hourly hand carries none, and
   the gate's twelve hours are its standing shift, not overtime. An out of null is not known: no hours. */
function relayHoursOf(inMin, outMin, w, area) {
  var hours = outMin == null || inMin == null ? 0 : Math.max(0, Math.floor((outMin - inMin) / 60));
  var hourly = w && w.comp === 'hourly';
  return { hours: hours, ot: hourly || area === 'gate' ? 0 : Math.max(0, hours - 8) };
}

/* ===== Screens: Staff → Paste message ===== */
var _relay = null;        // { text, msgs, choices: { KEY: workerId }, plan, other }
var _relayDraft = '';
var _relayView = 'paste';  // 'paste' | 'review'
var _relayShowLines = false;

/* The roster as the parser sees it, with this paste's choices laid over the
   remembered spellings: a key placed on one worker is taken off any other, and
   a key left out is skipped. The picker's value is a string and roster ids are
   numbers, so ids are always compared as strings. */
function relayRoster(choices, day) {
  var extra = {}, skip = {};
  choices = choices || {};
  Object.keys(choices).forEach(function(k) {
    if (choices[k]) (extra[String(choices[k])] = extra[String(choices[k])] || []).push(k);
    else skip[k] = true;
  });
  // A day's rolls read again (relayRereadOpen) are read against the roster of that day: a hand marked on it who has since
  // left is still on its rolls.
  var marked = day && S.attendance && S.attendance[day] ? S.attendance[day].marks || {} : {};
  var r = (S.staff || []).filter(function(w) { return w.active !== false || marked[w.id]; }).map(function(w) {
    return { id: w.id, name: w.name, comp: w.comp, area: w.area,
      relayNames: (w.relayNames || []).filter(function(n) { return !(relayKey(n) in choices); }).concat(extra[String(w.id)] || []) };
  });
  r.skip = skip;
  r.learn = relayLearnData();
  return r;
}
/* Remember a spelling on one worker (and on nobody else). An empty id forgets
   it. Returns true when the roster changed. */
function relayRemember(key, id) {
  key = relayKey(key);
  if (!key) return false;
  var changed = false, w = staffById(id);
  (S.staff || []).forEach(function(x) {
    if (x === w || !Array.isArray(x.relayNames)) return;
    var keep = x.relayNames.filter(function(n) { return relayKey(n) !== key; });
    if (keep.length !== x.relayNames.length) { x.relayNames = keep; changed = true; }
  });
  if (w && relayKey(w.name) !== key && !(w.relayNames || []).some(function(n) { return relayKey(n) === key; })) {
    w.relayNames = (w.relayNames || []).concat([key]);
    changed = true;
  }
  return changed;
}
function relayHash(text) {
  var src = String(text || '').toUpperCase().replace(/\s+/g, ' ').trim(), h = 5381;
  for (var i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) | 0;
  return 'r' + (h >>> 0).toString(36) + src.length;
}
function relayPastes() {
  if (!Array.isArray(S.relayPastes)) S.relayPastes = [];
  return S.relayPastes;
}

/* The day a roll saved to as the paste would build on it. Read again (rv.reread), the day starts from what was entered or
   corrected by hand: the rolls' own marks and rows (`src: 'relay'`) are what is being read afresh, so nothing of the old
   reading may carry into the new one (an out, an in or an area the bug wrote). A row the owner corrected by hand has lost
   its `src` (_attHandEdit) and is theirs: kept, and the rolls' rows for its slot are not added, as on any paste. */
function relayBaseDay(rv, iso) {
  // Read bare, the rolls alone: nothing on the day beside them (the register clerk's sheet is set against this, faces.js F4).
  if (rv.bare) return { marks: {}, extra: [], note: '' };
  var rec = S.attendance && S.attendance[iso];
  if (!rv.reread || !rec) return rec;
  var marks = {};
  Object.keys(rec.marks || {}).forEach(function(id) { if (rec.marks[id] && rec.marks[id].src !== 'relay') marks[id] = rec.marks[id]; });
  return { marks: marks, extra: (rec.extra || []).filter(function(e) { return e.src !== 'relay'; }), note: rec.note || '' };
}

/* Everything the paste would do, worked out without touching S. */
function relayPlan(rv) {
  var roster = relayRoster(rv.choices, rv.reread), byId = {};
  roster.forEach(function(w) { byId[w.id] = w; });
  var days = {}, issues = [], lines = [], dupes = 0, repeats = 0, seen = {};
  rv.msgs.forEach(function(m, mi) {
    var r = parseRelayRoll(m.text, roster, m.sentOn, { exact: !!m.exact, sentAt: m.sentAt != null ? m.sentAt : null, night: typeof shiftNightFor === 'function' ? shiftNightFor : null }), h = relayHash(m.text);
    m.parsed = r;
    // Read again, the rolls are the ones saved for the day: the refusal of a roll already saved is not for them.
    m.dup = rv.reread ? null : relayPastes().find(function(p) { return p.hash === h; }) || null;
    // The same roll twice in ONE paste (a chat export carries a roll the supervisor posted again) is read once: read
    // twice, its EXTRA was booked twice and the paste recorded twice (the QA of 30 Sep 2026).
    m.repeat = !m.dup && !!seen[h];
    seen[h] = true;
    if (m.dup) { dupes++; return; }
    if (m.repeat) { repeats++; return; }
    r.issues.forEach(function(is) { is.mi = mi; issues.push(is); });
    r.lines.forEach(function(l) { l.mi = mi; lines.push(l); });
    Object.keys(r.days).forEach(function(iso) {
      // A roll with no date to put it on (parseRelayRoll says so, red) saves nothing.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      // Read again, only the day asked about: another day a roll carries is not what the owner chose to read again.
      if (rv.reread && iso !== rv.reread) return;
      var d = r.days[iso];
      var t = days[iso] || (days[iso] = { iso: iso, people: {}, extra: [], restOut: null, holiday: '', notes: [], kinds: [] });
      if (t.kinds.indexOf(r.kind) < 0) t.kinds.push(r.kind);
      // The day has out-times: an out-time roll, or an in-time roll that ends with its own ("Out time" then names).
      if (r.kind === 'out' || d.hasOut) { t.hasOut = true; if (t.outMi == null) t.outMi = mi; }
      Object.keys(d.people).forEach(function(id) {
        var p = d.people[id], e = t.people[id];
        // Which roll said what of the hand, for the one disagreement read below: present on the in-time roll, absent on the out.
        // A night's presence on a roll of its own (in from 4 PM, or "NAME NIGHT") is not the day's: the out-time roll's absent
        // is of the day shift, and does not undo it, as an in-time roll's absent does not undo a night's mark (below).
        var nightP = p.st === 'P' && (p.nightNote || p.nightIn != null || (relayMin(p.inExp, p.inSlot) != null && relayMin(p.inExp, p.inSlot) >= 960));
        var said = r.kind === 'out' ? (p.st === 'A' ? 'outA' : 'outP') : (p.st === 'A' ? 'inA' : nightP ? 'inN' : 'inP');
        if (!e) { e = t.people[id] = JSON.parse(JSON.stringify(p)); e._said = {}; e._said[said] = mi; if (p.lateIn != null) e.lateMi = mi; return; }
        e._said[said] = mi;
        if (p.lateIn != null) { e.lateIn = p.lateIn; e.lateMi = mi; }
        if (p.st === 'P') e.st = 'P';
        if (p.nightNote) e.nightNote = true;
        ['inExp', 'inSlot', 'nightIn'].forEach(function(k) { if (p[k] != null) e[k] = e[k] == null ? p[k] : Math.min(e[k], p[k]); });
        ['outExp', 'outSlot'].forEach(function(k) { if (p[k] != null) e[k] = p[k]; });
        if (p.generalArea) e.generalArea = p.generalArea;
        if (!e.areas && p.areas) e.areas = p.areas;
      });
      if (d.restOut != null) t.restOut = d.restOut;
      t.extra = t.extra.concat(d.extra);
      if (d.holiday) t.holiday = d.holiday;
      t.notes = t.notes.concat(d.notes);
    });
  });
  var out = { days: [], issues: issues, lines: lines, dupes: dupes, repeats: repeats, counts: { red: 0, amber: 0, people: 0 } };
  Object.keys(days).sort().forEach(function(iso) {
    var t = days[iso], live = S.attendance && S.attendance[iso], rec = relayBaseDay(rv, iso);
    // The day's out-time roll saved before this paste (the in-time roll pasted after it) is the day's out-time roll all the same.
    var savedOut = !rv.reread && relayPastes().some(function(sp) { return sp && !sp.replacedBy && sp.kind === 'out' && (sp.date === iso || (Array.isArray(sp.days) && sp.days.indexOf(iso) >= 0)); });
    if (savedOut) t.hasOut = true;
    var rows = [];
    // "NAME--ABSENT" on the out-time roll, where the in-time roll has the hand present (a line "NAME 3:00 PM" on the morning's
    // roll, for a hand who did not come): the out-time roll is the day's last word, so the hand is absent, and it is said.
    // Pasted together, present had won, and the hand would have been given the hours the morning's line read; pasted one
    // after the other the out-time roll wrote absent over the saved mark with nothing said (below). A hand the out-time roll
    // names present anywhere stays present, and a night's presence is not undone.
    var saidOf = {};
    var absentSay = function(id, mi) {
      issues.push({ tone: 'amber', code: 'absentout', mi: mi, text: (byId[id] ? byId[id].name : 'A hand') + ' is present on the in-time roll and absent on the out-time roll of ' +
        formatDate(iso) + ': read as absent. If that is wrong, mark the day by hand.' });
    };
    Object.keys(t.people).forEach(function(id) {
      var p = t.people[id], sd = saidOf[id] = p._said || {};
      if (sd.outA != null && sd.outP == null && sd.inP != null) { p.st = 'A'; absentSay(id, sd.outA); }
      delete p._said;
    });
    Object.keys(t.people).forEach(function(id) {
      var p = t.people[id], w = byId[id], prev = rec && rec.marks ? rec.marks[id] : null;
      // A mark typed by hand is kept unless the owner says to use the message (relayApplyPlan's `useMsg`): what the roll would
      // write over it is worked out beside it (`roll`), read over the day as a mark the rolls wrote is, and a mark it would change
      // is asked about hand by hand (`differs`; owner, 31 Oct 2026: "Use the message / Keep what was typed").
      if (prev && prev.src !== 'relay') {
        var roll = w ? relayRollOver(p, prev, w, t) : null;
        rows.push({ w: w, p: p, prev: prev, next: prev, change: 'kept', hand: true, roll: roll, differs: !!roll && relayHandDiffers(prev, roll) });
        return;
      }
      // A night hand's mark the rolls wrote (in from 4 PM) is not taken back by an in-time roll pasted after it listing them absent:
      // they were absent from the 8:30 shift, not from the night (Castor M-1).
      if (prev && prev.src === 'relay' && prev.st === 'P' && Number(prev.inMin) >= 960 && p.st === 'A') { rows.push({ w: w, p: p, prev: prev, next: prev, change: 'kept' }); return; }
      var q = JSON.parse(JSON.stringify(p));
      if (prev && prev.st === 'P' && q.st === 'P') {
        if (prev.inMin != null) q.inExp = relayMin(q.inExp, prev.inMin);
        if (q.outExp == null && q.outSlot == null && prev.outKnown) q.outExp = prev.outMin;
        // Where the hand stood is the general shift's, which the in-time roll gave: an out-time roll pasted after it names
        // the evening block's line, and moved the day's mark there (pasted together, the general shift's area won). Only a
        // general-shift area in this paste moves it; a hand the day holds on no line (Flex) takes the block's.
        if (!q.generalArea && prev.area && (prev.area !== 'flex' || !q.areas)) q.areas = prev.area;
      }
      var next = relayPersonMark(q, w, t.restOut);
      next.outKnown = next.outMin != null && (q.outExp != null || q.outSlot != null || t.restOut != null || t.kinds.indexOf('out') >= 0);
      // The out-time roll's absent over a present the rolls wrote before (the in-time roll saved that morning): said as it is
      // where both come in one paste.
      if (!rv.reread && prev && prev.src === 'relay' && prev.st === 'P' && next.st === 'A' && saidOf[id] && saidOf[id].outA != null && saidOf[id].inP == null) absentSay(id, saidOf[id].outA);
      // Read again, the mark is set beside the one the rolls wrote before, which it replaces.
      var was = rv.reread ? (live && live.marks && live.marks[id] && live.marks[id].src === 'relay' ? live.marks[id] : null) : prev;
      var same = was && was.st === next.st && was.area === next.area && was.hours === next.hours && was.ot === next.ot;
      rows.push({ w: w, p: p, q: q, prev: was, next: next, change: !was ? 'new' : same ? 'same' : 'updated' });
    });
    // Present hands already on the day that this paste does not name: "everyone else left at X" (restOut) is theirs
    // too. The in-time roll saved them out at 5 PM on trust; this is when they went. A hand whose out an earlier
    // out-time roll already gave, or whose mark was entered or corrected by hand, is left as it is.
    if (t.restOut != null && rec && rec.marks) Object.keys(rec.marks).forEach(function(id) {
      var prev = rec.marks[id], w = byId[id] || staffById(id);
      if (t.people[id] || !w || !prev || prev.src !== 'relay' || prev.st !== 'P' || prev.outKnown) return;
      var q = { st: 'P', areas: prev.area || null, generalArea: null, inExp: prev.inMin, inSlot: null, outExp: null, outSlot: null };
      var next = relayPersonMark(q, w, t.restOut);
      next.outKnown = next.outMin != null;
      var same = prev.area === next.area && prev.hours === next.hours && prev.ot === next.ot;
      rows.push({ w: w, p: q, prev: prev, next: next, change: same ? 'same' : 'updated' });
    });
    // Read again, a mark the rolls wrote before and no longer read is taken off, and said so.
    var removed = [];
    if (rv.reread && live && live.marks) Object.keys(live.marks).forEach(function(id) {
      var m = live.marks[id];
      if (m && m.src === 'relay' && !t.people[id]) removed.push({ w: byId[id] || staffById(id) || { id: id, name: 'Removed worker' }, prev: m });
    });
    // A day no hand works in one stretch: over 16 hours is a time read wrong far more often than a day worked (21 hours
    // off an 8 PM heading, the QA of 30 Sep 2026), and an out nobody wrote for a hand who came in the evening is 0 hours
    // until the out-time roll says. Both are asked about, never saved unseen.
    rows.forEach(function(r) {
      var n = r.next, first = r.p && r.p.lines && r.p.lines.length ? r.p.lines[0] : null;
      if (r.change === 'kept' || n.st !== 'P' || !r.w) return;
      if (n.hours > 16) issues.push({ tone: 'amber', n: first, text:r.w.name + ' reads ' + n.hours + ' hours on ' + formatDate(iso) + ' (' +
        relayClockLabel(n.inMin) + ' – ' + relayClockLabel(n.outMin) + '): check the times on the roll, or correct the day after saving.' });
      else if (n.outMin == null && r.p.lateIn != null) issues.push({ tone: 'amber', code: 'lateout', mi: r.p.lateMi, n: first, text: r.w.name + ' came in at ' + relayClockLabel(n.inMin) + ' on ' + formatDate(iso) +
        ' and no out-time is written for them on the roll: 0 hours until one is. Correct the day after saving.' });
      else if (n.outMin == null) issues.push({ tone: 'amber', n: first, text: r.w.name + ' came in at ' + relayClockLabel(n.inMin) + ' on ' + formatDate(iso) +
        ' and nothing on the roll says when they left: 0 hours until the out-time roll is pasted.' });
      // An early hand (in before the 8:30 shift) whom the day's out-time roll does not name, nor an "everyone else left at": read
      // out at the general shift's 5 PM, as before, and now said. A hand on 3 Dec 2026, in at 6 AM with the hands who went at 2 PM
      // and named in no out-time block, read to 5 PM with nothing said.
      var eq = r.q || r.p;
      if (t.hasOut && t.restOut == null && n.area !== 'gate' && n.inMin != null && n.inMin < RELAY_GENERAL && n.outMin != null &&
        eq.outExp == null && eq.outSlot == null && r.p.lateIn == null && n.hours <= 16) issues.push({ tone: 'amber', code: 'earlyout', mi: t.outMi != null ? t.outMi : (saidOf[r.w.id] || {}).inP, n: first,
        text: r.w.name + ' came in at ' + relayClockLabel(n.inMin) + ' on ' + formatDate(iso) + ' and the out-time roll does not name them: read as out at ' +
        relayClockLabel(n.outMin) + ', ' + n.hours + ' hours. If they left with an earlier block, correct the day.' });
      // A hand the in-time roll has from the morning and the out-time roll has under a late in-time: the earlier stands, said.
      if (r.p.lateIn != null && n.inMin != null && n.inMin < r.p.lateIn) issues.push({ tone: 'amber', code: 'latein', mi: r.p.lateMi, n: first, text: r.w.name + ' is in from ' + relayClockLabel(n.inMin) +
        ' on ' + formatDate(iso) + ' and under an in-time of ' + relayClockLabel(r.p.lateIn) + ' on the out-time roll: read from ' + relayClockLabel(n.inMin) + '. If they came at ' + relayClockLabel(r.p.lateIn) + ', correct the day.' });
    });
    // The same of an early hand the in-time roll saved that morning, when the out-time roll comes on its own (the daily way: each
    // roll ticked as it arrives) and does not name them: their mark stands as it was saved, and is said on the out-time roll's row.
    // Said only in one paste, it was never said on the day's own route (the QA chain, 4 Dec 2026).
    // Once: a second out-time roll of the day (the evening block's) does not say it again.
    if (t.hasOut && t.outMi != null && !savedOut && t.restOut == null && !rv.reread && rec && rec.marks) Object.keys(rec.marks).forEach(function(id) {
      var prev = rec.marks[id], w = byId[id] || staffById(id);
      if (t.people[id] || !w || !prev || prev.src !== 'relay' || prev.st !== 'P' || prev.outKnown || prev.area === 'gate') return;
      if (prev.inMin == null || prev.inMin >= RELAY_GENERAL || prev.outMin == null || prev.hours > 16) return;
      issues.push({ tone: 'amber', code: 'earlyout', mi: t.outMi, text: w.name + ' came in at ' + relayClockLabel(prev.inMin) + ' on ' + formatDate(iso) +
        ' and the out-time roll does not name them: read as out at ' + relayClockLabel(prev.outMin) + ', ' + prev.hours + ' hours. If they left with an earlier block, correct the day.' });
    });
    rows.sort(function(a, b) {
      var o = { P: 0, H: 1, A: 2 };
      return (o[a.next.st] - o[b.next.st]) || String(a.next.area).localeCompare(String(b.next.area)) || String(a.w.name).localeCompare(String(b.w.name));
    });
    out.counts.people += rows.length;
    // A block that names no line ("----8:00 PM---- / a name / EXTRA 9 HOURS") ran where its crew stood on the day: the lines the
    // day puts them on, said. It was booked to no line and read Not checkable on the Areas card.
    var dayArea = {};
    rows.forEach(function(r) { if (r.w && r.next && r.next.st === 'P' && r.next.area) dayArea[String(r.w.id)] = r.next.area; });
    if (rec && rec.marks) Object.keys(rec.marks).forEach(function(id) { var mk = rec.marks[id]; if (mk && mk.st !== 'A' && mk.area && !dayArea[id]) dayArea[id] = mk.area; });
    t.extra.forEach(function(x) {
      if (x.kind !== 'block' || (x.areas && x.areas.length) || !x.crew.length) return;
      var got = [];
      x.crew.forEach(function(n) {
        var w = roster.find(function(r) { return r.name === n; }), a = w ? dayArea[String(w.id)] : null;
        if (a && RELAY_FLOOR_AREAS.indexOf(a) >= 0 && got.indexOf(a) < 0) got.push(a);
      });
      if (got.indexOf('barrel') >= 0 && got.indexOf('pickling-barrel') >= 0) got.splice(got.indexOf('pickling-barrel'), 1);
      if (!got.length) return;
      x.areas = got; x.areasFrom = 'crew';
      issues.push({ tone: 'info', text: 'The block ' + relayClockLabel(relayParseHhmm(x.from)) + (x.to ? ' – ' + relayClockLabel(relayParseHhmm(x.to)) : '') + ' on ' + formatDate(iso) +
        ' names no line: read as where its crew stood that day, ' + got.map(relayAreaName).join(' + ') + '.' });
    });
    var extras = t.extra.map(function(x) {
      var row = x.kind === 'block'
        ? { kind: 'block', areas: x.areas, crew: x.crew.map(function(n) { var w = roster.find(function(r) { return r.name === n; }); return w ? w.id : null; }).filter(function(v) { return v != null; }),
            hours: x.hours, from: x.from, to: x.to, area: x.areas[0] || 'flex', src: 'relay' }
        : { kind: 'coverage', area: x.area, hours: x.hours, src: 'relay' };
      // Where the row came from travels with it, so a correction on the saved day can teach the next roll.
      ['srcHead', 'srcAt', 'srcAreas', 'srcSlot', 'srcFrom', 'srcTo'].forEach(function(k) { if (x[k] != null) row[k] = Array.isArray(x[k]) ? x[k].slice() : x[k]; });
      return { row: row, dup: false, kept: false };
    });
    // The day's rows, slot by slot (relayExtraSlot). A roll pasted again after an edit REPLACES what the relay wrote for
    // each slot it covers, rather than adding its EXTRA beside the old: a row it brings again unchanged is left as it is,
    // and one it no longer carries is taken off (and said so). A slot holding a row entered or corrected by hand is
    // the owner's, like a mark entered by hand: kept, and the roll's rows for it are not added. A block the app made for
    // a hand's slot pick (staff.js, attSlotMade) is nobody's row: it never holds a slot, is never replaced nor matched,
    // and on Save the picks are put on the roll's blocks (attSlotsApply). It held the slot, and the roll's evening block
    // and its EXTRA were left out (the QA of 2 Oct 2026).
    var slots = {}, replaced = [];
    extras.forEach(function(x) { var k = relayExtraSlot(x.row); (slots[k] || (slots[k] = { nw: [], od: [] })).nw.push(x); });
    ((rec && rec.extra) || []).forEach(function(e) { if (e && e.slotMade) return; var sl = slots[relayExtraSlot(e)]; if (sl) sl.od.push(e); });
    Object.keys(slots).forEach(function(k) {
      var sl = slots[k];
      if (sl.od.some(function(e) { return e.src !== 'relay'; })) { sl.nw.forEach(function(x) { x.kept = true; }); return; }
      var left = sl.od.slice();
      sl.nw.forEach(function(x) {
        var j = left.findIndex(function(e) { return relayExtraSame(e, x.row); });
        if (j >= 0) { x.dup = true; left.splice(j, 1); }
      });
      replaced = replaced.concat(left);
    });
    // Read again, every row the rolls wrote before is replaced by what they read now (the base day holds none of them).
    if (rv.reread) replaced = ((live && live.extra) || []).filter(function(e) { return e.src === 'relay'; });
    var provisional = t.kinds.indexOf('out') < 0 && rows.some(function(r) { return r.next.st === 'P' && r.change !== 'kept'; });
    out.days.push({ iso: iso, rows: rows, removed: removed, extras: extras, replaced: replaced, holiday: t.holiday, notes: t.notes, kinds: t.kinds, provisional: provisional });
  });
  issues.forEach(function(is) { if (is.tone === 'red') out.counts.red++; else if (is.tone === 'amber') out.counts.amber++; });
  return out;
}
/* What a roll writes for a hand over the mark the day holds: the merge relayPlan makes over a mark the rolls wrote before (the
   earlier in, an out the roll does not give, the general shift's area), so a roll that only gives the out does not move a typed
   area. Used for a mark typed by hand, which is kept unless the message is used. */
function relayRollOver(p, prev, w, t) {
  var q = JSON.parse(JSON.stringify(p));
  if (prev && prev.st !== 'A' && q.st === 'P') {
    if (prev.inMin != null) q.inExp = relayMin(q.inExp, prev.inMin);
    if (q.outExp == null && q.outSlot == null && prev.outMin != null && prev.outKnown) q.outExp = prev.outMin;
    if (!q.generalArea && prev.area && (prev.area !== 'flex' || !q.areas)) q.areas = prev.area;
  }
  var n = relayPersonMark(q, w, t.restOut);
  n.outKnown = n.outMin != null && (q.outExp != null || q.outSlot != null || t.restOut != null || t.kinds.indexOf('out') >= 0);
  return n;
}
/* A mark the roll would change: present, half or absent, where, the hours or the overtime. A mark typed with no hours is not
   said to differ on its hours. */
function relayHandDiffers(prev, roll) {
  if (prev.st !== roll.st) return true;
  if (roll.st === 'A') return false;
  if ((prev.area || 'flex') !== (roll.area || 'flex')) return true;
  if (prev.hours != null && Number(prev.hours) !== Number(roll.hours)) return true;
  return Number(prev.ot || 0) !== Number(roll.ot || 0);
}
/* The marks typed by hand a plan's rolls would change, a row each: { iso, id, w, prev, roll }. */
function relayHandAsks(plan) {
  var out = [];
  (plan && plan.days || []).forEach(function(d) {
    d.rows.forEach(function(r) { if (r.change === 'kept' && r.hand && r.differs && r.w) out.push({ iso: d.iso, id: r.w.id, w: r.w, prev: r.prev, roll: r.roll }); });
  });
  return out;
}
function relayHandKey(iso, id) { return iso + '|' + id; }
/* The marks typed by hand replaced by the roll go to the log as they were, a day at a time, as a day read again from its rolls
   goes (relayRereadBase, how 'reread'): History says what was replaced, and nothing typed is lost. */
function relayHandLog(iso, old) {
  var n = Object.keys(old).length;
  if (!n) return null;
  var entry = { id: 'AD-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), key: iso, iso: iso,
    reason: 'the roll used in place of what was typed by hand', how: 'override', at: Date.now(), marks: n, extra: 0, day: { marks: old } };
  if (!Array.isArray(S.attendanceDeletes)) S.attendanceDeletes = [];
  S.attendanceDeletes.push(entry);
  return entry;
}

/* The two answers for one hand, and the callout over them all: the paste review's and the confirmation screen's (msgconfirm.js). */
function relayHandSegHtml(action, iso, id, use) {
  var b = function(v, label, on) {
    return '<button type="button" class="inv-seg-btn" data-action="' + action + '" data-iso="' + escHtml(iso) + '" data-id="' + escHtml(String(id)) + '" data-use="' + v + '" aria-pressed="' + on + '">' + label + '</button>';
  };
  return '<div class="inv-mc-pick"><span class="inv-seg" role="group" aria-label="Which mark">' + b('1', 'Use the message', use) + b('0', 'Keep what was typed', !use) + '</span></div>';
}
function relayHandNoteHtml(asks, handUse, allAction) {
  var used = asks.filter(function(a) { return handUse[relayHandKey(a.iso, a.id)]; }).length, all = used === asks.length;
  return '<div class="inv-callout inv-callout-warning inv-mb-8" id="relayHandNote" data-hand-asks="' + asks.length + '"><div>' +
    todoPlural(asks.length, 'mark typed by hand differs', 'marks typed by hand differ') + ' from the message. Each is kept as typed unless you use the message' +
    (used ? ' (' + used + ' of ' + asks.length + ' set to the message)' : '') + '.</div>' +
    '<button class="inv-btn inv-btn-secondary inv-btn-sm inv-mt-8" data-action="' + allAction + '" data-use="' + (all ? '0' : '1') + '">' +
    (all ? 'Keep what was typed for all ' + asks.length : 'Use the message for all ' + asks.length) + '</button></div>';
}

/* The slot an EXTRA row books in: a general-shift row by its area, a block by its times as the roll read them. A block
   corrected by hand kept a new key, so a roll pasted again neither kept nor replaced it and added the block a second
   time, its hours counted twice (the QA sweep's review, 30 Sep 2026). */
function relayExtraSlot(x) {
  if (!extraIsBlock(x)) return 'shift ' + (x.area || 'flex');
  var f = x.srcFrom != null ? x.srcFrom : x.from, t = x.srcTo != null ? x.srcTo : x.to;
  return 'block ' + (f || '?') + '-' + (t || '?');
}
function relayExtraSame(a, b) {
  if (a.kind !== b.kind || a.hours !== b.hours) return false;
  if (a.kind === 'coverage') return a.area === b.area;
  return a.from === b.from && a.to === b.to && extraAreas(a).sort().join() === extraAreas(b).sort().join() &&
    (a.crew || []).slice().sort().join() === (b.crew || []).slice().sort().join();
}

function relayOpen(text) {
  _relayView = 'paste';
  if (text != null) _relayDraft = text;
  _attView = 'paste';
  var page = document.querySelector('.inv-page-active');
  if (!page || page.id !== 'pageStaff') switchTab('pageStaff');
  else renderAttendance();
  var ta = document.getElementById('relayPasteText');
  if (ta) ta.focus();
}

/* A sub-view of People (§6.2): the way back to the view it was opened from, and its own title. */
function relayBackBar(action, label, title) {
  return '<div class="inv-pagehead"><button class="inv-btn inv-btn-ghost inv-btn-sm inv-pagehead-back" data-action="' + action + '"' +
    (action === 'invAttView' ? ' data-view="' + escHtml(_attPrevView || 'day') + '"' : '') + '>' +
    STAFF_BACK_ICON + escHtml(label) + '</button><h2 class="inv-pagehead-title">' + escHtml(title) + '</h2></div>';
}

function relayRenderView() {
  if (_relayView === 'review' && _relay) return relayRenderReview();
  return relayBackBar('invAttView', 'People', 'Paste message') +
    '<div class="inv-panel">' +
    '<div class="inv-panel-head"><span class="inv-panel-title">The message</span>' + waLinksHtml('paste') + '</div>' +
    '<div class="inv-field inv-mt-8"><label class="inv-field-label" for="relayPasteText">The message as sent: an in-time or out-time roll, a chemical stock message, or the pickling and barrel production</label>' +
    '<textarea id="relayPasteText" class="inv-textarea inv-textarea-mono" rows="12" spellcheck="false" placeholder="Copy the message in WhatsApp and paste it here. Several at once is fine.">' +
    escHtml(_relayDraft) + '</textarea></div>' +
    '<button class="inv-btn inv-btn-primary inv-btn-block" data-action="invRelayRead">Read message</button>' +
    '<div class="inv-note inv-mt-8">Nothing is saved until you check what was read. Names are matched to the roster; a name it cannot place is asked about once and remembered.</div></div>' +
    relayLearntHtml();
}

/* What the reader has learnt from your corrections, each with what it was read as before, and Forget. */
function relayLearntHtml() {
  var L = relayLearnData(), rows = '';
  Object.keys(L.heads).sort().forEach(function(k) {
    var l = L.heads[k];
    rows += '<div class="inv-row inv-row-2" data-learnt="head"><span class="inv-row-main"><span class="inv-row-title">' + escHtml(l.text || k) + '</span>' +
      '<span class="inv-row-meta">' + escHtml((l.areas || []).map(relayAreaName).join(' + ') || 'no line') + ' · was ' + escHtml((l.was || []).map(relayAreaName).join(' + ') || 'no line') +
      // A lesson is read back on its own slot. One kept before that was known is not read: correct the row again.
      ' · ' + escHtml(l.slot ? relaySlotLabel(l.slot) : 'kept before lessons were per slot, not read; correct the row again') +
      (l.day ? ' · ' + escHtml(formatDate(l.day)) : '') +
      (l.slot && !relayLessonApplies(l.text || '', l.slot, l) ? ' · used once corrected the same way on another day' : '') + '</span></span>' +
      '<button class="inv-btn inv-btn-secondary inv-btn-sm" data-action="invRelayForget" data-kind="heads" data-key="' + escHtml(k) + '">Forget</button></div>';
  });
  Object.keys(L.slots).sort().forEach(function(k) {
    var l = L.slots[k];
    rows += '<div class="inv-row inv-row-2" data-learnt="slot"><span class="inv-row-main"><span class="inv-row-title">' + escHtml(l.text || k) + '</span>' +
      '<span class="inv-row-meta">' + escHtml(l.from + ' – ' + l.to) + ' · was ' + escHtml((l.wasFrom || '?') + ' – ' + (l.wasTo || '?')) +
      (l.day ? ' · ' + escHtml(formatDate(l.day)) : '') + '</span></span>' +
      '<button class="inv-btn inv-btn-secondary inv-btn-sm" data-action="invRelayForget" data-kind="slots" data-key="' + escHtml(k) + '">Forget</button></div>';
  });
  if (!rows) return '';
  return '<div class="inv-panel inv-panel-flush" id="relayLearnt"><div class="inv-panel-head"><span class="inv-panel-title">Learnt from your corrections</span></div>' +
    '<div class="inv-panel-body inv-note">A heading you corrected on the Day view is read your way on every roll after it. Forget one to go back to how it is read by default.</div>' + rows + '</div>';
}

/* A stock message to Stock's own check (stock.js), as the paste box sends one. A role that may not open Stock is refused
   there, with a word (switchTab), and nothing is read for it. */
function relayOpenStock(text) {
  _stockPasteDraft = text;
  _stockView = 'paste';
  switchTab('pageStock');
  if (navPageOf() === 'pageStock') stockReadPaste();
}

function relayRead() {
  var ta = document.getElementById('relayPasteText');
  var text = ta ? ta.value : _relayDraft;
  _relayDraft = text;
  if (!text.trim()) { showToast('Paste the message first', 'error'); return; }
  // Every message pasted is kept (msgview.js: the Messages screen), whatever is read and saved from here.
  if (typeof mvKeepPaste === 'function') mvKeepPaste(text);
  var msgs = relaySplit(text);
  var rolls = [], stock = [], other = [], checkins = 0;
  msgs.forEach(function(m) {
    var k = relayKind(m.text);
    if (k === 'checkin') { checkins++; return; }
    if (k === 'in' || k === 'out') rolls.push(m);
    else if (k === 'stock') stock.push(m);
    else other.push(m);
  });
  // Production: the pickling hand's loads, the barrel list, a roll's production block (production.js reads them).
  var prod = typeof parseProdPaste === 'function' ? parseProdPaste(text, prodCtx()).filter(function(m) { return m.read.items.length; }) : [];
  var prodLoose = prod.filter(function(m) { return m.kind !== 'roll'; }).length;
  // Check-ins from the office QR (checkin.js) have a review of their own; beside rolls, the roll's check offers it.
  if (!rolls.length && checkins) { ckReviewOpen(text, { prod: prod.length, stock: stock.length }); return; }
  // The supervisor's cash paid out (cashout.js): a message of amounts and the total they add up to, paid back with the payout.
  var cashMsg = !rolls.length && typeof cashLooksLike === 'function' ? msgs.find(function(m) { return cashLooksLike(m.text); }) : null;
  if (cashMsg) { cashReviewOpen(cashMsg.text, cashMsg.sentOn); return; }
  if (!rolls.length && prod.length) { prodOpenPaste(text); return; }
  // A stock message belongs to Stock's own review.
  if (!rolls.length && stock.length) { relayOpenStock(text); return; }
  if (!rolls.length) { showToast('No in-time or out-time roll found in that text', 'error'); return; }
  // Only a roll needs the roster: a stock message goes to Stock above whether or not anyone is on it yet.
  if (!(S.staff || []).length) { showToast('Add the roster first: People → Roster', 'error'); return; }
  // The stock beside the rolls, its own messages and what was written under a roll, is kept for Read in Stock: it was
  // dropped, with a word pointing at the retired More sheet (QA3-10).
  var stockParts = relayStockParts(msgs);
  _relay = { text: text, msgs: rolls, choices: {}, stock: stockParts.length, stockText: stockParts.join('\n'), other: Math.max(0, other.length - prodLoose), prod: prod.length, checkins: checkins };
  _relayView = 'review';
  _relayShowLines = false;
  renderAttendance();
  viewTop();
}

function relayMarkText(m) {
  if (m.st === 'A') return 'Absent';
  if (m.st === 'H') return 'Half day';
  var t = (m.inMin != null ? relayClockLabel(m.inMin) + (m.outMin != null ? ' – ' + relayClockLabel(m.outMin) : ' in, out not known') + ' · ' : '') + m.hours + ' h';
  return t + (m.ot ? ' · OT ' + m.ot + ' h' : '');
}

/* The check before saving (§7, Paste message): the stock check's contract — every line beside what it was read
   as, the questions first as callouts with their pickers, each day's marks as rows with a badge for what changes,
   and Save in the action bar with what it will write. */
var RELAY_CHANGE = {
  kept: ['warning', 'Kept'], 'new': ['ok', 'New'], updated: ['info', 'Updated'], same: ['neutral', 'Same']
};
function relayRenderReview() {
  var rv = _relay, plan = relayPlan(rv);
  rv.plan = plan;
  var h = rv.reread ? relayBackBar('invRelayRereadBack', 'Day', 'Read the rolls again') : relayBackBar('invRelayBack', 'Edit text', 'Check before saving');
  if (rv.reread) h += '<div class="inv-callout inv-callout-info inv-mb-8" id="relayRereadNote">' + todoPlural(rv.msgs.length, 'roll') + ' saved for ' + escHtml(formatDate(rv.reread)) +
    ', read as the reader reads them now. On Save every mark and EXTRA row they wrote is replaced by what is read here; what was entered or corrected by hand is kept, and the day as it is now goes to the log.</div>';
  if (plan.dupes) h += '<div class="inv-callout inv-callout-danger inv-mb-8" id="relayDupNote">' + todoPlural(plan.dupes, 'message was', 'messages were') + ' already saved and ' + (plan.dupes === 1 ? 'is' : 'are') + ' left out: saving again would count every hour twice.</div>';
  if (plan.repeats) h += '<div class="inv-callout inv-callout-warning inv-mb-8" id="relayRepeatNote">' + todoPlural(plan.repeats, 'message repeats', 'messages repeat') +
    ' one earlier in ' + (rv.reread ? 'the day’s rolls' : 'this paste') + ' (a roll posted twice) and ' + (plan.repeats === 1 ? 'is' : 'are') + ' read once: read twice, its EXTRA would count twice.</div>';
  // The stock in the paste, read in Stock the way the production is read in Production: handed over whole, as it was sent.
  if (rv.stock && rv.stockText) {
    var stockOpens = typeof grdSees !== 'function' || grdSees('pageStock');
    h += '<div class="inv-callout inv-callout-info inv-mb-8" id="relayStockNote"><div>' + (rv.stock === 1 ? 'The chemical stock in this paste is' : 'The chemical stock in ' + rv.stock + ' messages is') +
      ' not attendance. Attendance is read here; the stock is read in Stock.</div>' +
      (stockOpens ? '<button class="inv-btn inv-btn-secondary inv-btn-sm inv-mt-8" data-action="invRelayToStock">Read in Stock</button>' : '') + '</div>';
  }
  if (rv.prod) h += '<div class="inv-callout inv-callout-info inv-mb-8" id="relayProdNote"><div>' + todoPlural(rv.prod, 'message carries', 'messages carry') + ' production (pickling loads, the barrel list, a production block). Attendance is read here; the production is read in Production.</div>' +
    '<button class="inv-btn inv-btn-secondary inv-btn-sm inv-mt-8" data-action="invRelayToProd">Read in Production</button></div>';
  if (rv.checkins) h += '<div class="inv-callout inv-callout-info inv-mb-8" id="relayCkNote"><div>' + todoPlural(rv.checkins, 'check-in') + ' from the office QR, each read with its own checks.</div>' +
    '<button class="inv-btn inv-btn-secondary inv-btn-sm inv-mt-8" data-action="invCkFromRelay">Read the check-ins</button></div>';
  if (rv.other) h += '<div class="inv-callout inv-callout-warning inv-mb-8">' + todoPlural(rv.other, 'other message') + ' (notes) not read.</div>';
  h += '<div class="inv-tiles inv-tiles-3" id="relayReviewTiles">' +
    '<div class="inv-tile' + (plan.counts.red ? ' inv-tile-danger' : '') + '" data-tile="red"><div class="inv-tile-label">Needs you</div><div class="inv-tile-value">' + plan.counts.red + '</div></div>' +
    '<div class="inv-tile' + (plan.counts.amber ? ' inv-tile-warning' : '') + '" data-tile="amber"><div class="inv-tile-label">Check</div><div class="inv-tile-value">' + plan.counts.amber + '</div></div>' +
    '<div class="inv-tile" data-tile="people"><div class="inv-tile-label">People</div><div class="inv-tile-value">' + plan.counts.people + '</div></div></div>';

  // What needs a decision, first.
  var staff = (S.staff || []).filter(function(w) { return w.active !== false; }).sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); });
  var askedNames = {};
  if (plan.issues.length) {
    h += '<div class="inv-panel inv-panel-flush" id="relayIssues"><div class="inv-panel-head"><span class="inv-panel-title">Questions ' +
      '<span class="inv-panel-count">' + plan.issues.length + '</span></span></div>';
    plan.issues.forEach(function(is) {
      h += '<div class="inv-row inv-row-auto inv-row-top"><div class="inv-row-main">' +
        '<div class="inv-callout inv-callout-' + uiTone(is.tone) + '" data-issue="' + escHtml(is.tone) + '">' + (is.n != null ? 'Line ' + is.n + ': ' : '') + escHtml(is.text) + '</div>';
      // A name not placed, one read as somebody, or one left out: each gets the
      // picker, so a wrong guess is put right here and remembered from then on.
      if (is.key && (is.tone === 'red' || is.tone === 'info' || is.id != null) && !askedNames[is.key]) {
        var key = is.key;
        askedNames[key] = true;
        var sel = key in rv.choices ? String(rv.choices[key]) : (is.id != null ? String(is.id) : '');
        h += '<div class="inv-field inv-mt-8"><label class="inv-field-label" for="relayMap' + escHtml(key) + '">"' + escHtml(is.name) + '" is</label>' +
          '<select id="relayMap' + escHtml(key) + '" class="inv-select" data-relay-map="' + escHtml(key) + '"><option value="">Nobody on the roster (leave out)</option>' +
          staff.map(function(w) { return '<option value="' + escHtml(w.id) + '"' + (sel === String(w.id) ? ' selected' : '') + '>' + escHtml(w.name) + '</option>'; }).join('') +
          '</select></div>';
      }
      h += '</div></div>';
    });
    h += '</div>';
  }

  // The marks typed by hand the rolls would change, asked hand by hand: Keep what was typed unless the message is used.
  var handUse = rv.handUse || (rv.handUse = {}), asks = relayHandAsks(plan);
  if (asks.length) h += relayHandNoteHtml(asks, handUse, 'invRelayHandAll');
  var marks = 0, extras = 0;
  plan.days.forEach(function(d) {
    var rec = S.attendance && S.attendance[d.iso];
    h += '<div class="inv-panel inv-panel-flush" data-relay-day="' + escHtml(d.iso) + '"><div class="inv-panel-head"><span class="inv-panel-title">' +
      escHtml(attDayName(d.iso)) + ' ' + escHtml(stockShortDate(d.iso)) + '</span>' +
      '<span class="inv-panel-count">' + d.kinds.map(function(k) { return k === 'in' ? 'In-time roll' : 'Out-time roll'; }).join(' + ') +
      (rec ? ' · day already has entries' : '') + '</span></div>';
    if (d.holiday) h += '<div class="inv-panel-body"><div class="inv-callout inv-callout-warning">Holiday: ' + escHtml(d.holiday) + '</div></div>';
    if (d.provisional) h += '<div class="inv-panel-body"><div class="inv-callout inv-callout-info" data-issue="info">No out-time roll yet: present hands are read as out at 5 PM (the gate at 7 PM). Paste the out-time roll when it comes and the hours update.</div></div>';
    d.rows.forEach(function(r) {
      var ask = r.change === 'kept' && r.hand && r.differs && r.w, use = ask && !!handUse[relayHandKey(d.iso, r.w.id)];
      var ch = use ? ['info', 'From the message'] : RELAY_CHANGE[r.change] || RELAY_CHANGE.same;
      var was = ask ? 'Typed by hand: ' + relayMarkText(r.prev) + '. The message reads ' + (r.roll.st === 'A' ? 'Absent' : areaLabel(r.roll.area) + ', ' + relayMarkText(r.roll)) + '.'
        : r.change === 'kept' ? 'Entered by hand as ' + relayMarkText(r.prev) + '; left as it is.'
        : r.change === 'updated' ? 'Was ' + relayMarkText(r.prev) : '';
      if (r.change === 'new' || r.change === 'updated' || use) marks++;
      var shown = use ? r.roll : r.next, absent = shown.st === 'A';
      h += '<div class="inv-row inv-row-2" data-relay-row data-st="' + escHtml(shown.st) + '"' + (ask ? ' data-relay-hand="' + escHtml(relayHandKey(d.iso, r.w.id)) + '" data-use="' + (use ? '1' : '0') + '"' : '') +
        '><span class="inv-row-main"><span class="inv-row-title">' + escHtml(r.w.name) + '</span>' +
        '<span class="inv-row-meta">' + (absent ? '<span class="inv-dot inv-dot-danger">Absent</span>' : escHtml(areaLabel(shown.area))) + '</span>' +
        (was ? '<span class="inv-row-meta inv-row-wrap">' + escHtml(was) + '</span>' : '') +
        '</span>' +
        '<span class="inv-row-end"><span class="inv-row-stack"><span class="inv-num">' + escHtml(absent ? '—' : relayMarkText(shown)) + '</span>' +
        '<span class="inv-badge inv-badge-' + ch[0] + '">' + ch[1] + '</span></span></span></div>' +
        (ask ? relayHandSegHtml('invRelayHand', d.iso, r.w.id, use) : '');
    });
    // Read again: a mark the rolls wrote before and no longer read goes on Save.
    (d.removed || []).forEach(function(r) {
      h += '<div class="inv-row inv-row-2 inv-row-muted" data-relay-removed><span class="inv-row-main"><span class="inv-row-title">' + escHtml(r.w.name) + '</span>' +
        '<span class="inv-row-meta inv-row-wrap">Written by the rolls before as ' + escHtml(relayMarkText(r.prev)) + '; the rolls do not read this hand now.</span></span>' +
        '<span class="inv-row-end"><span class="inv-badge inv-badge-warning">Taken off</span></span></div>';
    });
    var what = function(e) {
      return e.kind !== 'block' ? relayAreaName(e.area) + ', general shift'
        : 'Block ' + relayClockLabel(relayParseHhmm(e.from)) + ' – ' + (e.to ? relayClockLabel(relayParseHhmm(e.to)) : '?') +
          (extraAreas(e).length ? ', ' + extraAreas(e).map(relayAreaName).join(' + ') : '') + ', crew ' + ((e.crew || []).length ? e.crew.map(function(id) { var w = staffById(id); return w ? w.name : '?'; }).join(', ') : 'not named');
    };
    if (d.extras.length || d.replaced.length) {
      h += '<div class="inv-row-group">EXTRA hours</div>';
      d.extras.forEach(function(x) {
        var e = x.row, off = x.dup || x.kept;
        if (!off) extras++;
        h += '<div class="inv-row inv-row-auto' + (off ? ' inv-row-muted' : '') + '" data-relay-extra' + (x.kept ? ' data-kept' : '') + '><span class="inv-row-main inv-row-wrap">' + escHtml(what(e)) +
          (x.dup ? ' · already on the day, not added again' : x.kept ? ' · the day\'s row for this slot was entered or corrected by hand: kept, this is not added' : '') +
          '</span><span class="inv-row-end inv-num">' + e.hours + ' h</span></div>';
      });
      // What the roll wrote before for a slot it now covers, and no longer carries: taken off on Save, and said so.
      d.replaced.forEach(function(e) {
        h += '<div class="inv-row inv-row-auto inv-row-muted" data-relay-replaced><span class="inv-row-main inv-row-wrap">' + escHtml(what(e)) +
          (rv.reread ? ' · written by the rolls before: replaced by what they read now' : ' · on the day from an earlier paste of this roll: replaced') +
          '</span><span class="inv-row-end inv-num">' + e.hours + ' h</span></div>';
      });
    }
    if (d.notes.length) h += '<div class="inv-panel-body inv-note">Also in the roll (kept as the day\'s note): ' + escHtml(d.notes.slice(0, 8).join(' · ')) + (d.notes.length > 8 ? '…' : '') + '</div>';
    h += '</div>';
  });

  h += '<div class="inv-panel inv-panel-flush" id="relayLines"><div class="inv-panel-head"><span class="inv-panel-title">The message, line by line ' +
    '<span class="inv-panel-count">' + plan.lines.length + '</span></span>' +
    '<button class="inv-btn inv-btn-link inv-btn-sm" data-action="invRelayLines" aria-expanded="' + _relayShowLines + '">' + (_relayShowLines ? 'Hide' : 'Show') + '</button></div>';
  if (_relayShowLines) {
    h += plan.lines.map(function(l) {
      var tone = l.role === 'unknown' ? 'danger' : l.role === 'extra' ? 'info' : '';
      return '<div class="inv-row inv-row-auto" data-line-role="' + escHtml(l.role) + '"><div class="inv-row-main"><div class="inv-quote">' + escHtml(l.raw.trim()) + '</div>' +
        '<div class="inv-row-meta inv-row-wrap inv-mt-4">' + (tone ? '<span class="inv-dot inv-dot-' + tone + '">' + escHtml(l.read) + '</span>' : escHtml(l.read)) + '</div></div></div>';
    }).join('');
  }
  h += '</div>';

  var nothing = !plan.days.length;
  h += '<div class="inv-actionbar"><div class="inv-actionbar-total"><div class="inv-actionbar-label">' + todoPlural(marks, 'mark') + ' · ' + todoPlural(extras, 'EXTRA row') + '</div>' +
    '<div class="inv-actionbar-value">' + todoPlural(plan.days.length, 'day') + '</div></div>' +
    '<button class="inv-btn inv-btn-primary" data-action="invRelaySave"' + (nothing ? ' disabled' : '') + '>Save ' + todoPlural(plan.days.length, 'day') + '</button></div>';
  return h;
}
function relayParseHhmm(s) {
  var m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
  return m ? +m[1] * 60 + +m[2] : null;
}

/* A checked roll written into its days as a paste writes it: the marks and EXTRA rows relayPlan worked out, the hands' slot picks
   over the roll's crews, the notes; and the roll kept whole (S.relayPastes), so the same roll is refused when it comes again. The
   paste's Save and a person's own screen (faces.js, `o.face`: who entered it there, kept on the roll) both write through here. */
function relayApplyPlan(rv, plan, o) {
  o = o || {};
  // `useMsg`: the marks typed by hand the owner chose the message over, keyed relayHandKey(iso, id). Keep is the default.
  var marks = 0, extras = 0, overrides = 0, useMsg = o.useMsg || {};
  plan.days.forEach(function(d) {
    // Read again, the day is rebuilt: it goes to the log as it was, and starts over from what was entered by hand.
    var rec = rv.reread ? relayRereadBase(d.iso, rv.rereadWhy) : attDay(d.iso, true), old = {};
    d.rows.forEach(function(r) {
      if (r.change === 'kept' && r.hand && r.differs && r.roll && r.w && useMsg[relayHandKey(d.iso, r.w.id)]) {
        var u = r.roll;
        old[r.w.id] = JSON.parse(JSON.stringify(rec.marks[r.w.id] || r.prev));
        rec.marks[r.w.id] = { st: u.st, ot: u.ot, hours: u.hours, area: u.area, inMin: u.inMin, outMin: u.outMin, outKnown: !!u.outKnown, src: 'relay' };
        marks++; overrides++;
        return;
      }
      if (r.change === 'kept' || (r.change === 'same' && !rv.reread)) return;
      var n = r.next;
      rec.marks[r.w.id] = { st: n.st, ot: n.ot, hours: n.hours, area: n.area, inMin: n.inMin, outMin: n.outMin, outKnown: !!n.outKnown, src: 'relay' };
      marks++;
    });
    if (d.replaced.length && !rv.reread) rec.extra = rec.extra.filter(function(e) { return d.replaced.indexOf(e) < 0; });
    d.extras.forEach(function(x) { if (!x.dup && !x.kept) { rec.extra.push(x.row); extras++; } });
    // The hands' own slot picks stand over the roll's crews: put on the roll's block of their slot and area, or kept on
    // the block made for them. Crew the roll named for a hand with no pick is as the roll wrote it.
    attSlotsApply(rec);
    relayHandLog(d.iso, old);
    var add = [];
    if (d.holiday) add.push('Holiday: ' + d.holiday);
    if (d.notes.length) add.push(d.notes.join(' · '));
    add.forEach(function(a) { if (String(rec.note || '').indexOf(a) < 0) rec.note = (rec.note ? rec.note + '\n' : '') + a; });
    _attPrune(d.iso);
  });
  var at = Date.now(), ids = [];
  // Read again, the rolls are already on record; a roll new to the reading (`fresh`: a face's roll written again, faces.js) is
  // recorded. A roll that saved no day (no date to put it on) is not recorded: kept, it refused the same roll pasted again with
  // the date it lacked.
  rv.msgs.forEach(function(m) {
    if (rv.reread && !m.fresh) return;
    var ds = m.parsed ? Object.keys(m.parsed.days).filter(function(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k); }) : [];
    if (m.dup || m.repeat || !ds.length) return;
    // The days it saved (a roll can carry a second day's block): a day deleted by hand takes its rolls with it (attDeleteDay).
    // When WhatsApp sent it (`sentAt`, minutes on `sentOn`): the text is the roll's body alone, so without it the roll read
    // as arriving the minute it was pasted (Today, tdyArrival).
    var rp = { id: 'RP-' + at.toString(36) + Math.random().toString(36).slice(2, 5), at: at, hash: relayHash(m.text),
      sentBy: m.sentBy || '', sentOn: m.sentOn || '', sentAt: m.sentAt != null ? m.sentAt : null, kind: m.parsed ? m.parsed.kind : '', date: m.parsed ? m.parsed.date : '', days: ds, text: m.text };
    if (o.face) rp.face = o.face;
    relayPastes().push(rp);
    ids.push(rp.id);
    m.rpId = rp.id;   // the roll's record, for the message it came from (msgconfirm.js marks it saved)
  });
  // The messages these rolls were (msgview.js): marked saved, whoever saved them (the review, the confirmation screen, a face).
  if (typeof mvSavedFrom === 'function') mvSavedFrom('relayPastes', relayPastes().filter(function(p) { return ids.indexOf(p.id) >= 0; }));
  return { marks: marks, extras: extras, ids: ids, overrides: overrides };
}
function relaySave() {
  var rv = _relay;
  if (!rv) return;
  if (!grdGate('floor', 'save attendance', relaySave)) return;   // the guard (guard.js): a floor entry, never re-asked
  var plan = relayPlan(rv);
  if (!plan.days.length) { showToast('Nothing to save', 'error'); return; }
  // Placements were remembered as they were made. A spelling READ AS somebody
  // and saved without correction is the owner's confirmation: remember it too,
  // so the next roll matches it outright.
  plan.issues.forEach(function(is) {
    if (is.tone === 'amber' && is.key && is.id != null && !(is.key in rv.choices)) relayRemember(is.key, is.id);
  });
  var done = relayApplyPlan(rv, plan, { useMsg: rv.handUse || {} }), marks = done.marks, extras = done.extras;
  saveState();
  var first = plan.days[0].iso, reread = !!rv.reread;
  _relay = null; _relayView = 'paste';
  if (!reread) _relayDraft = '';
  _attDate = first; _attView = 'day';
  renderAttendance();
  viewTop();
  showToast((reread ? 'Read again: ' : 'Saved ' + todoPlural(plan.days.length, 'day') + ': ') + todoPlural(marks, 'mark') + ', ' + todoPlural(extras, 'EXTRA row') +
    (reread ? '; the day as it was is in the log' : '') + (done.overrides ? '; ' + todoPlural(done.overrides, 'mark typed by hand', 'marks typed by hand') + ' replaced by the message, the old in the log' : ''));
}

/* ===== Read the rolls again (Staff → Day) =====
   The rolls a day was saved from are kept whole (S.relayPastes). A reader fixed since they were pasted reads them right
   only if they are read again, and the owner's book held the wrong reading of three days (22, 23 and 25 Sep 2026: hands
   at 21–36 hours off an 8 PM heading, "EXTRA 5 PM TO 6 AM" as 5 hours). So the day's rolls go back through the same check,
   in the order they were saved, and Save replaces what they wrote: a mark or EXTRA row the rolls wrote (`src: 'relay'`)
   is read afresh, one entered or corrected by hand is kept, and the day as it was goes to the deletion log with the
   reason "read the rolls again". The refusal of a roll already saved is not for this. */
function relayRollsFor(iso) {
  var roster = null;
  return relayPastes().filter(function(p) {
    // A roll written again on a face is read in its new form; the old is kept to refuse it when pasted (`replacedBy`).
    if (!p || (p.kind !== 'in' && p.kind !== 'out') || p.replacedBy) return false;
    if (p.date === iso || (Array.isArray(p.days) && p.days.indexOf(iso) >= 0)) return true;
    if (Array.isArray(p.days)) return false;
    // Saved before the days were kept on the roll: one dated another day that carries this day's block is read to see.
    roster = roster || relayRoster({}, iso);
    return !!parseRelayRoll(p.text, roster, p.sentOn || null).days[iso];
  }).map(function(p, i) { return { p: p, i: i }; }).sort(function(a, b) { return (a.p.at || 0) - (b.p.at || 0) || a.i - b.i; }).map(function(x) { return x.p; });
}
/* What the day's saved rolls say alone, a hand at a time: each mark as the rolls give it, with nothing entered on the day beside it
   (the register clerk's sheet is set against this, faces.js F4). Null where no roll is saved for the day. Worked out once a save. */
var _relayReadingMemo = { key: null, by: {} };
function relayRollsReading(iso) {
  var key = (typeof _bookWrites !== 'undefined' ? _bookWrites : 0) + '|' + relayPastes().length;
  if (_relayReadingMemo.key !== key || _relayReadingMemo.s !== S) _relayReadingMemo = { key: key, s: S, by: {} };
  if (iso in _relayReadingMemo.by) return _relayReadingMemo.by[iso];
  var rolls = relayRollsFor(iso), out = null;
  if (rolls.length) {
    var rv = { reread: iso, bare: true, choices: {}, msgs: rolls.map(function(p) { return { sentBy: p.sentBy || '', sentOn: p.sentOn || null, sentAt: p.sentAt != null ? p.sentAt : null, text: p.text, exact: !!p.face }; }) };
    var day = relayPlan(rv).days.find(function(d) { return d.iso === iso; });
    out = {};
    if (day) day.rows.forEach(function(r) { if (r.w) out[String(r.w.id)] = r.next; });
  }
  _relayReadingMemo.by[iso] = out;
  return out;
}
/* Whether Day shows the action: a cheap test, drawn on every render (a roll saved before its days were kept is found by
   its own date). */
function relayDayHasRolls(iso) {
  return relayPastes().some(function(p) { return p && !p.replacedBy && (p.kind === 'in' || p.kind === 'out') && (p.date === iso || (Array.isArray(p.days) && p.days.indexOf(iso) >= 0)); });
}
async function relayRereadOpen(iso) {
  var rolls = relayRollsFor(iso);
  if (!rolls.length) { showToast('No roll is saved for ' + formatDate(iso), 'error'); return; }
  var ok = await uiConfirm({ title: 'Read the rolls again?', okLabel: 'Read again',
    body: 'The ' + todoPlural(rolls.length, 'roll') + ' saved for ' + formatDate(iso) + ' ' + (rolls.length === 1 ? 'is' : 'are') +
      ' read again as the reader reads them now. You check what is read before anything is saved. On Save, the marks and EXTRA rows the rolls wrote are replaced; ' +
      'what was entered or corrected by hand is kept, and the day as it is now goes to the log.' });
  if (!ok) return;
  _relay = { text: rolls.map(function(p) { return p.text; }).join('\n\n'), reread: iso, choices: {}, stock: 0, other: 0, prod: 0,
    msgs: rolls.map(function(p) { return { sentBy: p.sentBy || '', sentOn: p.sentOn || null, sentAt: p.sentAt != null ? p.sentAt : null, text: p.text, exact: !!p.face }; }) };
  _relayView = 'review';
  _relayShowLines = false;
  _attView = 'paste';
  renderAttendance();
  viewTop();
}
/* The day as it was goes to the log whole (with why it was read again); what comes back is only what was entered or corrected
   by hand. */
function relayRereadBase(iso, why) {
  if (!(S.attendance || {})[iso]) return attDay(iso, true);
  var was = attDeleteRecord(iso, why || 'read the rolls again', 'reread').day, rec = attDay(iso, true);
  var copy = function(o) { return JSON.parse(JSON.stringify(o)); };
  Object.keys(was).forEach(function(k) { if (k !== 'marks' && k !== 'extra') rec[k] = copy(was[k]); });
  Object.keys(was.marks || {}).forEach(function(id) { if (was.marks[id] && was.marks[id].src !== 'relay') rec.marks[id] = copy(was.marks[id]); });
  rec.extra = (was.extra || []).filter(function(x) { return x && x.src !== 'relay'; }).map(copy);
  return rec;
}

/* A day's saved rolls read again with nothing asked (the schedule's Read the rolls again, shifts.js): what was entered or corrected
   by hand is kept and the day as it was goes to the log, as on the day's own Read the rolls again. A day whose reading asks a red
   question (a name the reader cannot place) is left as it is: → 'asks', so it is read again on the day, where the question is. */
function relayRereadDay(iso, why) {
  var rolls = relayRollsFor(iso);
  if (!rolls.length) return false;
  var rv = { reread: iso, rereadWhy: why, choices: {}, text: rolls.map(function(p) { return p.text; }).join('\n\n'),
    msgs: rolls.map(function(p) { return { sentBy: p.sentBy || '', sentOn: p.sentOn || null, sentAt: p.sentAt != null ? p.sentAt : null, text: p.text, exact: !!p.face }; }) };
  var plan = relayPlan(rv);
  if (!plan.days.length) return false;
  if (plan.issues.some(function(x) { return x.tone === 'red'; })) return 'asks';
  relayApplyPlan(rv, plan);
  return true;
}
function relayAction(action, btn) {
  switch (action) {
    case 'invRelayRead': relayRead(); break;
    case 'invRelayToProd': prodOpenPaste(_relay ? _relay.text : _relayDraft); break;
    // The stock part only: Stock's reader would take a roll's numbered lines for stock lines.
    case 'invRelayToStock': if (_relay && _relay.stockText) relayOpenStock(_relay.stockText); break;
    case 'invRelayBack': _relayView = 'paste'; renderAttendance(); break;
    case 'invRelaySave': relaySave(); break;
    case 'invRelayReread': relayRereadOpen(_attDate); break;
    // Back from a day's rolls read again is back to the day, and the reading is dropped: Paste message opens empty.
    case 'invRelayRereadBack': _relay = null; _relayView = 'paste'; _attView = 'day'; renderAttendance(); viewTop(); break;
    case 'invRelayLines': _relayShowLines = !_relayShowLines; renderAttendance(); break;
    // A mark typed by hand the roll would change: use the message, or keep what was typed (the default), one hand or all.
    case 'invRelayHand': if (_relay) { (_relay.handUse = _relay.handUse || {})[relayHandKey(btn.dataset.iso, btn.dataset.id)] = btn.dataset.use === '1'; renderAttendance(); } break;
    case 'invRelayHandAll': if (_relay) {
      var hu = _relay.handUse = _relay.handUse || {};
      relayHandAsks(relayPlan(_relay)).forEach(function(a) { hu[relayHandKey(a.iso, a.id)] = btn.dataset.use === '1'; });
      renderAttendance();
    } break;
    case 'invRelayForget': {
      var L = relayLearnData();
      if (L[btn.dataset.kind]) { delete L[btn.dataset.kind][btn.dataset.key]; saveState(); showToast('Forgotten'); renderAttendance(); }
      break;
    }
  }
}
function relayOnChange(t) {
  if (!t || !t.hasAttribute || !t.hasAttribute('data-relay-map') || !_relay) return false;
  var key = t.getAttribute('data-relay-map');
  _relay.choices[key] = t.value;
  // Kept on the worker at once, not only on Save: a placement is a fact about
  // the name, whether or not this paste is ever saved.
  if (relayRemember(key, t.value)) saveState();
  renderAttendance();
  return true;
}
function relayOnInput(t) {
  if (!t || t.id !== 'relayPasteText') return false;
  _relayDraft = t.value;
  return true;
}
