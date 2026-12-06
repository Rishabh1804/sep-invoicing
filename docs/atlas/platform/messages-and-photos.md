---
subject: "WhatsApp messages, photos and the Tata release read by Claude"
domain: platform
modules: [split/msgconfirm.js, split/msgprofile.js, split/msgstore.js, split/msgview.js, split/photoread.js, split/scanner.js, split/tatarelease.js, split/wazip.js]
specs: [docs/MESSAGES.md]
tests: [P253, P256, P257, P263, P288, P289, P291, P292, P293, P294, P295]
updated: 2026-12-04 (an early hand and a roll's date said on the roll's row: P295); 2026-12-03 (what the rolls together say of a hand, said on the roll's row: P294); 2026-12-02 (a guessed unit and an unread size said on the confirm row: P293; two figures in one unit said on the confirm row: P292); 2026-12-01 (messages copied on the phone, no year: P291); 2026-11-30 (a line sent alone, a load sent again, all out, a day off: P289); 2026-11-28 (a roll's work saved with it, a pickling time sent alone: P289); 2026-11-25 (the stock in a roll saved with it, a power back on its own: P289); 2026-11-23 (a coded sheet photographed again replaces its earlier reading, P288); 2026-11-11 (moved verbatim from CLAUDE.md)
---

### WhatsApp messages: kept, read, confirmed
`docs/MESSAGES.md` (owner, 31 Oct 2026: *"a whatsapp zip file reader … The parser should be able to sort every new message and then
bring up a final confirmation screen up for me. Before doing this, make sure we have the parser logic loaded and fine-tuned and
iterable within the app itself"*; then *"Always, but repetitive work must be designed better"* for production, and the import from
the last message of each kind the book holds). P253–P256.
- **Every message is kept** (`S.messages`, msgstore.js): pasted in the one paste box (`mvKeepPaste`, from `relayRead`) or taken from
  an export, its sender, day, minute and text, its kind (`msgSort`) and how sure, its status (new, not read, saved, set aside), what its
  reader saved from it (`msgMarkSaved`, called by each reader's save) and its edits. A message is its sender, day, minute and text
  (`msgKey`): the same message twice is one, and an export holding a pasted one again lists it (`seenIn`) as saved before.
- **The senders are learnt** (`S.msgProfile`, msgprofile.js): the hours each sends each kind, how it opens, how long, what is corrected
  later, spellings. A kind's confidence is the lower of the sorter's and the sender's record (`mpKindConf`); a drawing path never writes
  it (`msgOtherSort`).
- **An export** (wazip.js, Add → File, a `.zip` or the chat's `.txt`): unpacked in the app, split by WhatsApp's lines, taken in from the
  last message of each kind the book holds (the older ones kept only to learn how each sender writes: status `learn`, never offered
  to save, off the list until picked; owner, 3 Nov 2026), then **the confirmation screen** (msgconfirm.js, `mcOpen`): the new messages by day and kind
  in the floor's order, what each would write, read by its own reader without saving. Rolls, stock and cash at 90% or more with no red
  question come ticked; **production always waits**, with a tick for a day's group and for every message like one, and the arrows and
  space on the desktop. A mark typed by hand the rolls disagree with is kept unless the message is used, hand by hand or for all (the
  same as People's paste, `relayPlan`'s `differs`). What nothing here saves (not read, weekly payment summaries) is one panel shut at the
  foot. One save writes through each reader's own core (`relayApplyPlan`, `prodSaveCore`, `stockCommitPaste`, `cashSaveCore`).
- **The stock written into a roll** is read as Stock reads it, said on the roll's row (*Chemical stock: N lines, saved with the roll*)
  and saved with the roll, on the roll's day where it writes none (`mcRollStockParse`; owner, 25 Nov 2026); it had been read
  nowhere. A stock already saved through Read in Stock (hashed then over the longer tail, to the message's end) is not saved
  again. A stock with a line that needs its name in Stock is left there: the roll is saved, and the done screen says it once
  (`data-mc-stock-left`), never listing the roll twice. **A power back sent on its own** ("POWER IN 10:52AM") is a row of its own,
  ticked with the cut it closes and saved with it; with a cut saved in an earlier check and still open that day, it closes that
  cut (`mcCutBefore`); with no cut before it, stored or sent, it is not offered (*No cut before it to close*). It had been listed
  as a message with nothing in it, and the cut saved still open. P289.
- **30 Nov 2026.** A pickling message read on its own takes **a line sent alone** just after it by the same hand ("For barrel",
  sorted *a line sent alone: the line of the pickling message just before it*), and says amber **a load it lists with no time or no
  client that a later message of that hand lists whole** (`mcLaterSame`; Production's `prodPairLineAlone`, `prodPairResent`; here
  two earlier messages can each be marked against one later load). Nothing is left out: the owner checks, and unticks the message where the load is the same. A load after an incoming block's time is an arrival, not this. A roll
  that names no one and says *ALL OUT* reads *all out at 5 PM*, not *0 present* (the time written, or 5 PM where none is; never
  where a name on it was not matched). Saved, it moves the out-time of the day's marks the in-time roll made, and makes none. "DD/MM/YY/ SUNDAY / ---CLOSE---" is sorted *a dated
  notice that the plant is off*. P289.
- **Messages copied on the phone** (the owner's paste, 1 Dec 2026; `relayWaYear`, relay.js): several messages copied in WhatsApp
  come as "[dd/mm, h:mm am] Name: text", with no year. Each such line is given the export's shape before a paste is split
  (`relaySplit`, `prodSplit`, the stock reader), day first; the year is this one, or the last where that day has not come yet
  (two days or more ahead of the device's). There the guess gives way to a head that dates that same day to this year (a roll on
  a device a day or two behind); a day already come keeps this year whatever its head writes, and the roll's year-slip rule says
  so. Not covered: an out-time roll sent the day after its own, on a device two days behind. A paste of nine had read as one
  pickling message, the rolls' names as parts. P291. **Not yet seen from a phone**: what it writes when copying a message of an
  earlier year. If it adds the year ("[dd/mm/yy, h:mm am]"), that shape is read by the older bracket rule, month first, the
  other way round from this one; the first such paste settles it.
- **A reading said on the confirm row** (1 Dec 2026; `MC_SAY`, `mcReadProd`, `mcRollWork`): a row draws what the reader read, not
  what was written, so an amber about a gauge the reader rewrote or would not read (`gaugeplus`, `gaugeleft`,
  `docs/atlas/floor/production-readers.md`) is drawn on the row as a warning, with *Open its review* on a production message.
  A day's folded production group that holds one opens, and its summary counts them (*1 reading to check*); a roll whose work
  holds one is not ticked from the start. Every other amber stays with the review: one production message in five carries one,
  most of them a line not written. P291. **Two figures in one unit on one load** (2 Dec 2026, `twocounts`: "RING 915 NOS 2640
  NOS", of which only the first is counted) is said there the same way, on a production message and on a roll's work, and the
  row's total leaves the second figure out. A roll that waits for its tick this way saves nothing until it is ticked: its
  marks, its out-times and its EXTRA wait with its work. P292. **A unit the reader guessed and a size it did not read** (2 Dec
  2026, `unit`, `unread`) are said there too: a load written with no unit was drawn with its guessed unit and nothing beside
  it, and a roll whose work held one came ticked. P293. **What the rolls together say of a hand** (3 Dec 2026, `MC_SAY_ROLL`,
  `mcReadAll`): absent on the out-time roll against a present on the in-time roll, a late hand with no out-time, a late
  in-time against a morning's. These come from the day's rolls together and the day as saved (`relayPlan`), not from one
  roll's reading, and were drawn nowhere here: the roll's row says them and the roll waits for its tick. P294. An early hand the
  out-time roll does not name (`earlyout`) and a roll's date read off the day written, or far from the day sent (`dateslip`),
  are said the same way (4 Dec 2026, P295; [people/rolls-staggered](../people/rolls-staggered.md)).
- **The work written into a roll** (28 Nov 2026; `mcRollWork`) is read as Production reads a pasted roll, said on the roll's row
  (*Work: N loads, saved with the roll*) and saved with it; a load with a question leaves the work to its review, the roll saved, said
  once on the done screen (`data-mc-work-left`). It had never been saved from here. **A pickling time sent alone** ("Pickling time
  9:15 am / For Vat A1", `mcTimeAlone`) is read with the same hand's messages of that day: the loads that arrived and that no message
  pickles went in at that time, to that line, each said amber to confirm (`prodPairTimeAlone`); it had been refused as a message with
  nothing in it. P289.
- **Messages** (msgview.js, a top-bar tool, the owner's; `?tab=pageMessages`): the list by day with its verdict; one message is its
  reader's check, its questions, each line beside what was read from it, its kind set by hand (a lesson for the sorter), its text edited
  and read again with what moved; *Read every message again* lists what the reader as it is now reads differently, writing nothing.
- **A data flow changed**: `S.messages`, `S.msgImports` and `S.msgProfile` travel with the book (backups, GitHub, the merge); the
  messages are the WhatsApp group's text, the same the rolls already kept.

### Photos read by Claude (3 Nov 2026)
Owner, 3 Nov 2026: *"Let's add photos reader along with it, we have 100$ of claude API credit, so we should be able to use that rather
than using google?"*, then: the key on the owner's devices, Opus 5.5, and three kinds of photo, the VAT register's pages, its power log
and client challans (`photoread.js`, `scanner.js`, P257). The Gemini reading the owner took out on 13 Oct 2026 (*"it simply never
works"*) is replaced; what the app does with a reading is the reader it always had.
- **The key is the device's** (`sep_inv_claude_key`, Settings → Connections → Photo reading), never the book's, a backup's or GitHub's.
  The photo goes from the browser straight to `api.anthropic.com` (`anthropic-dangerous-direct-browser-access`), with nothing else.
  Raw `fetch`: the app has no packages, and a library loaded from elsewhere into the page that holds the book is a risk not taken.
- **One request a photo** (`phRead`): the picture turned upright and shrunk to 1,568 px on its long edge, the prompt, a JSON schema the
  answer must follow (`output_config.format`, every field named, a field not written `null`), effort high, and the server's refusal
  fallbacks (`fallbacks: "default"`, dropped once on a device whose account refuses them, `sep_inv_claude_nofallback`). The answer's
  token counts are priced at Opus 5.5's $4 / $20 a million and kept on the device (`sep_inv_claude_spent`), which Settings says. A key
  refused, the credit used up, too many at once, Anthropic busy, a decline, a cut-off reply or no JSON is said in the banner, never
  read as a page; a refused key or a used-up credit stops the photos waiting.
- **Claude only transcribes** (`PROD_REGISTER_PROMPT`, `reg-c1`): times, figures and spellings as written, struck rows marked, no client
  list sent. The runs, the START rule, the gauge and part rules and the day's total are `prodFromRegisterRead`'s, the reader a page typed
  on Mine goes through, and **Production → More → Read register photo** is the check restored as it was before 13 Oct: each run, a struck
  row Counted or Cancelled, a client changed, the date and line set, the power log's cuts, a photo saved before refused, a page entered on
  Mine warned. Saved, the runs are `src: 'photo'` with the photo's facts in `production.photos` (model, prompt version, cost, sender),
  never the image. A reading kept unsaved on the device is not paid for twice (`sep_inv_prod_photo_read`). A customer's challan is
  offered to the scanner (a second read); anything else is said and nothing read.
- **The challan scanner** (Challans → More → Scan a challan, both tabs): the challan's number, date, client, vehicle and lines read into
  the challan form, which is checked and saved as any challan. The prompt names no client and asks no rate (HR-10): the client is one
  of the book's own (matched only where one fits), every rate the client's own record. The old scanner's client map is gone with it.
- **A sheet printed to photograph says which page it is** (owner, 23 Nov 2026; P288; `reg-c3`, `fshCodeRead`, `prodPhotoSheet`,
  `prodPhotoSince`): the reader gives back the printed code (`SEP SHEET VA1 2026-11-24 PAGE 1`, `docs/atlas/floor/entry-faces.md`),
  and a VAT sheet's day and line are the code's, not the handwriting's. The sheet is photographed every half hour, so **a later
  photo of the same sheet is the page as it stands now**: saved, it takes the place of the earlier reading, whose entries are
  voided with the reason (never deleted), and the page counts once. The check says how many rows are new since, names a row
  that **reads differently** with both readings, and a row read before that is not on this one; a sheet with nothing new is
  said. A coded sheet of another kind (barrel, pickling, stops, attendance) is named and nothing is saved: its reader is not
  built. The prompt also says how a printed sheet's two-time rows and its power log are given. The photo's record gains `code` and
  `replaces`. **Not built**: one drop sorted by code across kinds, and the strip's ticks.
- **Photos picked several at once** (Production's picker, Add → Photo, a file that is a photo) wait in Production and are read one at a
  time, each paid for when it is reached; over five asks first with what they come to.
- **An export's photos** (wazip.js): the chat's photo lines say who sent each and when; the zip's photos sent after the book's last
  production record (else from the first new message on, every one where the book held none) are kept for the session only (`_wzPhotos`), never in the book, and the confirmation screen
  offers them as one row (`data-mc-photos`, its senders and days), **Read them** handing them to Production's check with their sender and
  minute. The import's record gains `photos`, the count.
- **A data flow changed**: the requests to `api.anthropic.com`, carrying the photo alone; `production.photos` gains `sentBy` and `usd`.

### Tata Motors' release, read by Claude (10 Nov 2026)
Owner, 10 Nov 2026: *"For Tata Motors I have to enter the figures by hand, let's have it so that those are updated by reading the news and
related release from the Tata Motors plant. All of those information are released to the public and shareholders."* `tatarelease.js`,
P263.
- **Where the figures come from**: Tata Motors' own monthly CV sales release (tatamotors.com) or its filing with BSE or NSE, and nowhere
  else. Claude (the device's key, `sep_inv_claude_key`, Opus 5.5) searches and fetches those three sites only (`web_search_20260209`,
  `web_fetch_20260209`, each with `allowed_domains`) and answers through one strict tool, `record_release`. The news is not read for the
  figures: one retelling of October 2026's release printed a domestic and an export figure that did not add up to its total.
- **Checked in code before it is believed** (`trCheck`): the month asked; a link on one of the three sites; whole numbers; CVs in India +
  CV exports = all CVs, for the month and the year before; heavy trucks within CVs in India; a release day after the month. Passing, the
  month is saved (`src: 'release'`, the link, the day, `read: {model, usd}`) unless it was typed by hand: then the release is **offered**
  beside it (*agrees* or *differs*), never written over it. Failing, it is offered with what failed. **Use** fills the dialog's fields;
  nothing is saved until Save.
- **When**: with the feeds when Home is drawn (`feedEnsure` → `trEnsure`), for the month before, from the 1st until it is saved, at most
  every 6 hours and 8 times a month a device; never offline, hidden, under test (unless `window.__sepTataReadOn`), with nobody signed in,
  for an ID that may not change Settings, or with no key. An offer waits for the owner. The Tata dialog's **Read the release** asks for
  the month shown (`grdGate('settings')`). A paused server turn is sent back once or twice (`pause_turn`).
- **On the device only** (`sep_inv_tata_read`, by month): tries, when, how the last ended, an offer. Its cost joins the photos' figure,
  counted apart (`phSpentAdd(usd, 'tata')`; *1 Tata release read on this device*). `phPost` (photoread.js) is the one request both make.
- The To-do's `mktTata` says how the last reading ended. The guide *Setting up: the news and weather* is version 4.
- **A data flow changed**: a month in `S.market.tata` read from the release carries `src: 'release'` and `read: {model, usd}`; new
  requests from an owner device to api.anthropic.com, carrying the prompt alone (the month), nothing of the book.
