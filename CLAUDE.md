<!-- dte:A6 ownersFactory, dte:A5 surpriseTheOwner, dte:B11 mobileFirst -->
# Working on puzzlepuzzle

A hex tile idle game where solving puzzles earns hints, and hints crack the puzzles that are too hard.

## Before you start

1. Work on `develop`. Commit and push there freely; create no other branch unless your environment requires one. `main` only takes merges on the owner's word.
2. Read `vendor/dte/PROTOCOL.md` (how decisions are kept) and `playbook/README.md` (how work is organised).
3. Your ring until the owner says otherwise is **B**. The owner holds A. Subagents get C.
4. `python tools/dte.py tree` shows every decision; `trace <file>` says why a file exists.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Play it locally |
| `npm run check` | Everything CI runs: audit, tests, build |
| `npm run bench` | Time every puzzle generator (`-- sudoku 5 knot` narrows it) |
| `npm run sim` | Simulate players and print how long each Knot takes |
| `npm run build:single` | The whole game as one HTML file |

## House rules

- The owner is not a programmer but is technically minded. Explain in plain words, name decisions by id and name, and keep it short.
- Mobile first: check changes at 390 by 844 before anything else.
- The game ships no runtime dependencies.
- Text in the game is short, plain and a little dry. No em dashes.
- A puzzle type's `check` is written from the printed rules, never from its generator. The two are tested against each other.
