---
subject: "Staggered shifts on a roll: the late shift, a date a month off, a numbered EXTRA, an early hand with no out, wrapped work"
domain: people
modules: [split/relay.js, split/prodparse.js, split/msgconfirm.js]
specs: []
tests: [P294, P295]
updated: 2026-12-04 (split from people/attendance-rolls; four slips on the rolls of 3 and 4 Dec, and the QA chain on them: P295)
---

The rolls once the shifts were staggered (2 Dec 2026: 6 AM to 2 PM, the 8:30 general shift, 2 PM to 10 PM). The rest of the
rolls' reading is [people/attendance-rolls](attendance-rolls.md); the work written under a roll,
[floor/production-readers](../floor/production-readers.md).

### A late shift on a roll (3 Dec 2026)

Where the shifts are staggered, the out-time roll carries a late shift's in-time. The first such roll was read wrong in two
places (`relay.js`; P294, every name, clock and line made up). The Governors' reads of the first cut are folded here.
- **An in-time alone among an out-time roll's headings** ("---IN TIME- 3:00 PM---" over the late shift's hands) **is the
  in-time of the hands under it, until the next time heading** (an out again, whether it writes OUT TIME or a clock alone) or
  another day's line.
  It had been read as one more out-time, so a hand in at 3 PM and out at 11 PM was written in at 8:30 AM: fourteen hours for
  eight. It is said (info). **Its reach**: the heading must begin IN TIME, hold one clock, no date and none of *out*, *night*,
  *hold*, be read as a time (`relaySlotOrArea`), and not stand in a work section. So a heading with both ends ("IN TIME 7:00 PM
  OUT TIME 5:00 AM"), a night hold's, a barrel's in-time under WORK, "INTIME", "IN 3 PM" and "3 PM IN TIME" read as before;
  so does an in-time roll's own "IN TIME 8:30 AM", unless a line beginning OUT TIME stands above it in that roll (the reader
  is among out-times then: mode decides, not the roll's kind). **A work section opens only under a heading of the word
  alone**: under one that holds a figure ("WORK V A 1") a barrel's in-time is taken as the hands' and said, and a hand named
  straight under it has no out, said by name. **The work written under the roll reads every such heading as it did**
  (`prodFromRoll`, `ln.lateIn`): the rule is the hands'.
- **A late hand whom no out-time names has no out**, and so no hours, until one is written: amber, by name. The general
  shift's 5 PM is not his (it had read him two hours with nothing said). "All out 5 PM" on the roll is an out for him too.
- **A hand the morning's roll has from 8:30 and the out-time roll has under the late in-time** keeps the earlier in-time
  (in-times merge to the least), and is said, amber, by name: one of the two rolls is wrong, and the reader cannot say which.
- **An absent on the out-time roll undoes a present on the in-time roll** (`relayPlan`), whichever is read first, and is said,
  amber, with the day: the out-time roll is the day's last word. Pasted together, present had won, and a hand who did not come
  kept the hours the morning's line read. Pasted one after the other (the daily route) the out-time roll already wrote absent
  over the saved mark, with nothing said: it is said there too. Within the out-time roll its last line on the hand decides
  (absent, then named under a later out-time: present; present, then on the absent list: absent, said), and **a night's
  presence is not undone** (in from 4 PM, or "NAME NIGHT"): the out-time roll's absent is of the day shift.
- **On Messages** these three ambers are drawn on the roll's own row and the roll waits for its tick (`MC_SAY_ROLL`,
  `mcReadAll`; [platform/messages-and-photos](../platform/messages-and-photos.md)). They had been drawn only on Staff's paste
  review, and Messages is where a roll is ticked: an absent was written from a tick the roll came with.
- **The check that was there**: a day that reads over 16 hours is said amber, by name and day (`relayPlan`). A day of exactly
  16 is not.
- **Measured**: the plan of every roll the codex holds (327, over 194 days; 101 days with two rolls or more), alone and with its
  day's other rolls, and the book's stored messages as one paste (135 rolls, 64 days), on an empty attendance: none differs
  from `main`; nor does any production reading of the same corpus. Those rolls end before the first late shift, so this shows
  only that no old reading moved. The first cut moved one (a night's block under an out-time roll in one paste), and its second
  left the in-times running past a clock written alone: forty made-up rolls and the Governors' cases now read as on `main`
  wherever the rule does not reach.
- **Not built, and what a roll can still read wrong**: an in-time roll writes no shift. **Where the morning's roll writes the
  late hand with his clock ("NAME 3:00 PM"), it is read as his out from 8:30**, as an afternoon clock on any in-time list
  is; when he then comes he is read from 8:30 (to 3 PM in one paste, to the out-time heading one after the other), and the
  amber on the two in-times is said but speaks only of the in. Whether that clock is his in is not ruled. An in-time and an
  out-time on two lines over a block: the info is said and the hand reads from 8:30. The out-time roll saved first and the
  in-time roll after it: present is written over the absent
  (read the day's rolls again and the absent wins, said). A heading with both ends inside the day ("IN TIME 3:00 PM OUT TIME
  11:00 PM") still reads its hands from 8:30. A clock beside a name under a late in-time ("NAME 4:00 PM") is read as his out, as
  an afternoon clock on any in-time list is. EXTRA written under a late in-time is a block with no end. "2.00 PM" is not read
  as 2 PM.

### Four slips on the rolls of 3 and 4 Dec (4 Dec 2026)

Read on `main` before anything was built; the owner's word to build all four (P295, every name, clock and line made up).
- **A date a month off the day sent** (an in-time roll of 4 Dec headed with November's date): a written day more than 20 days from the
  day the message was sent, whose day of the month falls within 2 days of the day sent in that month or the one either side,
  is read there and said amber (`parseRelayRoll`, beside the year slip of 31 Oct). It had read onto the same day a month back, in a week
  paid, with nothing said; the work under the roll went there too (`prodFromRoll` takes the roll's date). Only with the day
  sent: a roll pasted bare keeps its date. A day written within 20 days reads as written.
- **An EXTRA numbered like a hand** ("07) EXTRA 4 HOURS"): read as the EXTRA of its block, said (info). It had read as a name
  not on the roster, red, and the hours were left out. A hand's line that names EXTRA after the name stays a hand's.
- **An early hand the out-time roll does not name** (in before 8:30, no out of their own, no "everyone else left at", not the
  gate): still read out at 5 PM, and now said amber by name with the hours (`relayPlan`, code `earlyout`, drawn on the
  out-time roll's row on Messages, `MC_SAY_ROLL`). One hand on 3 Dec read to 5 PM with nothing said. Only where the day has
  out-times: an in-time roll with none says nothing.
- **A roll's work wrapped by the phone** ("…=260 / NOS 44×61…=380 NOS 40×55…=150 NOS36×50…", made up): a line that opens with the unit
  of the line above's last figure gives it back, and a unit written against the next size is cut from it (`prodFromRoll`).
  Three loads had read as parts named "NOS …", and two loads as one, the first one's count lost.
- **Measured**: the messages of 3 Dec afternoon and 4 Dec on the book of 23 Nov: every hand's mark the same before and after,
  the four slips now read. The specs both topics name (P43 to P294), 93 tests, pass; P295 fails on `main`, all four.

### The QA chain on the four slips (4 Dec 2026)

The owner's word (*"Run the chain"*). Castor (the hands) and Vulcanus (the work) audited; each finding fixed with its test in
P295 (the five added tests fail on the build before). What it leaves as rules:
- **The early hand is said on the daily route.** Said only where both rolls came in one paste, it was never said the way the
  rolls arrive: the in-time roll saved in the morning, the out-time roll pasted at night. `relayPlan` now walks the day's saved
  marks too (a mark the rolls wrote, in before 8:30, its out not known, not named in this paste), and where the out-time roll
  was saved first it is said on the in-time roll's row. **An in-time roll that ends with its own out-times** counts as the
  day's out-times (`hasOut`), not only a roll whose kind is out.
- **A slipped date is never read onto a day not yet come**: only a day on or up to 2 days before the day sent. **A written
  day far from the day sent with no such day near** stands as written and is said. The month slip, the far date and the year
  slip carry the code `dateslip`: the roll's row on Messages says it and the roll waits for its tick (it had come ticked).
  The wording names the day sent and the day read, never a count of months. **A second day's line inside a slipped roll**
  ("…/ Sunday", within 3 days of the written date) moves with it, hands and work (`ln.iso`).
- **A numbered line under WORK that opens EXTRA** ("1) EXTRA 300 NOS") is not an EXTRA of the hands: it had entered the pay pool.
- **The work**: a unit alone on the line below is the figure's above and makes no part of its own (it had read a part named
  for the unit, and once lost a load); a line ending in a clock borrows no unit; a unit read from the line below is said on
  its load (`unitbelow`, info); under WORK, a line with a figure and no clock that reads as a slot only by a word (a client
  whose name opens with a slot's word, its unit wrapped below) is work, not a shift's heading.
- **Cipher's pass, three amendments** (each in P295's last test): a line the supervisor ruled ("---NIGHT 10 TO 6---") after the
  work is a heading still (the guard above had read its hands on the 8:30 shift); an in-time roll's own "Out time 5:00 PM
  ALL" is everyone's out (`restOut`), so nobody is asked about; the early hand read off the saved marks is said once, on
  the day's first out-time roll, not again on the evening's. A second day's line never moves past the day sent.
- **Measured**: the whole chat export (133 rolls, 74 days) on the book of 23 Nov, before and after the fixes: no hand's mark
  differs; no roll but the one of 4 Dec is said far from its day; the early-hand amber says 33 (25 before).
- **Left as they are, and why**: the early-hand amber on morning-EXTRA hands the out-time roll does not list is a real
  question each time; a line that truly opens with a unit word after a line ending in a figure loses that word (no client
  or part in the book opens so); "5:00 PM ALL" as a line under an out-time roll's names is a note, not everyone's out; a count glued to its unit and the next size ("150NOS36×50"), "KG" glued to a size, a
  full stop after the count.
- **Not built**: the clock beside a hand's name on the morning's roll (twice the hand was expected then and absent); a client at
  a line's end heading the next line (a load with no client, 4 Dec); "OS" for NOS; **an out-time heading whose clock is on the
  line below with no names under it** (a Sunday roll: every hand of the morning read to 5 PM, not the clock written; the
  early-hand amber now says each).
