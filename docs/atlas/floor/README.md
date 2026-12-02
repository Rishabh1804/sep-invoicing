# Atlas: floor

Production, the plant, stock, power, shifts, the entry faces, the planner and floor photos.

Route: `CLAUDE.md` → `docs/atlas/INDEX.md` → this file → a topic → the code, spec and tests it names.

| Topic | Covers | Its modules | KB |
|---|---|---|---:|
| [Production](production.md) | Production | `production.js`, `prodview.js` | 24.8 |
| [Production readers: slots as text, the barrel list, the night block](production-readers.md) | Production typed as text, a slot a line; The barrel list by batch; The night block's production; A message no reader knows, entered from its text and taught | `prodparse.js` | 6.1 |
| [A day's plating whole, and what a line earned](day-plating.md) | A day's plating, whole; What a line earned, against its cost and its usual day | — | 15.6 |
| [Workers and the plant](workers-and-plant.md) | Workers and the plant | `checkin.js`, `idcard.js`, `people.js`, `plant.js`, `qr.js` | 9.3 |
| [The planner](planner.md) | The planner | `planner.js`, `planview.js` | 7.2 |
| [Power](power.md) | Power | `power.js`, `powercause.js` | 11.3 |
| [Stock](stock.md) | Stock | `cost.js`, `stock.js` | 8.1 |
| [Entry faces](entry-faces.md) | Entry faces | `faces.js`, `facesheet.js`, `flow.js` | 24.1 |
| [Stock: on paper, entries checked, messages, by line, reorder](stock-more.md) | Stock on paper; Stock entries checked before believed; Stock messages of October 2026; Stock by line; Stock reorder list | `stocksheet.js` | 8.7 |
| [Shifts by line: the night shift](shifts.md) | Shifts by line: the night shift | `shifts.js` | 6.6 |
| [Floor photos: the log, the areas, tagging](floor-photos.md) | Floor photos | `floorphotos.js` | 3.0 |

See also: **what reads a saved production entry** (checked 2 Dec 2026, P293's chain): Production's own screens, `planner.js`,
`client-perf.js`, `report.js`, `advice.js`, `flow.js`, `cost.js`, `floor.js`, `today.js`, `widgetcards.js`, `dataview.js`,
`knowledge.js`. None of `invoice-ops.js`, `credit-note.js`, `statement.js`, `bank.js`, `payroll.js`, `payslip.js` calls a
`prod…` function or reads `S.production`: a misread load reaches Production's figures, never an invoice, a rate or a payment.
