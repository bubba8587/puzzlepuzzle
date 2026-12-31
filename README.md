<!-- dte:A1 solveToProgress, dte:A2 hintsAreTheNumber, dte:A3 grindTheImpossible, dte:A6 ownersFactory -->
# puzzlepuzzle

A hex tile idle game about puzzles. Solving one lights up its tile, which then keeps solving puzzles by itself and earns **hints**. Hints are the number that goes up, and they are also just hints: spend them to fill in pieces of the puzzles that are far too hard.

21 known puzzle types, all generated on your device, each with exactly one answer. Made for phones first, works everywhere.

Digits: Sudoku, Futoshiki, Skyscrapers, Calcudoku. Shade: Nonogram, Binairo, Hitori, Mosaic. Lines: Slitherlink, Bridges, Pipes, Masyu. Place: Tents, Star Battle, Light Up. Carve: Shikaku, Fillomino, Numberlink. Probe: Minesweeper, Hex Sweeper, Lights Out.

`docs/how-it-plays.md` is a full tour, with spoilers.

## Run it

```
npm install
npm run dev
```

`npm run check` runs everything CI does. Node 22 or newer, and Python 3.8 or newer for the decision tool.

## Put it online

Import the repository at [vercel.com/new](https://vercel.com/new) and press Deploy. `vercel.json` has every setting. `specs/deploy.md` has the details.

## How the project is kept

- **Decisions** live in `decisions/` as a [DTE](https://github.com/bubba8587/decision-tree-engineering) tree. `python tools/dte.py tree` prints it, and `trace <file>` says why any file exists.
- **Work** is organised by [Toroid](https://github.com/bubba8587/toroid)'s thirteen areas. `playbook/areas.json` is the map, `playbook/README.md` the rules, and `npm run audit` checks that both are true.
