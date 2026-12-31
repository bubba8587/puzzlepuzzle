<!-- dte:A3 grindTheImpossible, dte:B1 hexTorus, dte:B2 knotsAreGates, dte:B5 tilesPlayThemselves, dte:B10 lapsForever, dte:C1 windOrUnpick, dte:C2 mixPays, dte:C3 closedLoops, dte:C4 regionPerks -->
<!-- covers: src/world/*, tools/sim.ts -->
# World and economy

## The map

49 tiles, 7 by 7, wrapping both ways (B1 hexTorus). Tile `(q, r)` belongs to the flower whose centre it touches, found from `q + 3r` modulo 7. Region 0 is home. On the first lap home holds the friendliest type of each family and its Knot is a 12 by 12 sudoku.

## Income

- Solving level `d` on a tile sets the tile's rank to `d` if that is higher than before.
- A lit tile earns its rank's worth every four minutes, raised by its windings, its lit neighbours and the global boost.
- The global boost is the product of Knots undone, loops closed (C3 closedLoops) and loops banked on earlier laps.
- A solve pays the level's worth, plus four times what the map earns in the time a typical player needs for that level, times the variety bonus (C2 mixPays).
- While the game is closed, tiles earn a fifth of their rate for up to eight hours.

All numbers are in `TUNE` in `src/world/economy.ts`.

## Laps

Taking a lap multiplies everything for good by 1.5, plus 0.5 for every loop closed. Boosts from separate laps multiply each other. Knot hints cost four times more each lap, and every puzzle starts one step further up its ladder.

## Hints

A hint corrects a mistake if there is one, otherwise it settles a slot that is still missing. Anything the player drew that cannot stay beside it is cleared. The player can pay more to choose the slot.

- Normal puzzles: the first hint is free. After that the price is a share of what the puzzle pays, set by how many pieces it has, so buying all of them always costs more than solving it earns. The last piece costs four times the first.
- Knots: the price rises 5% for each hundredth of the Knot revealed, so buying the whole thing costs about twenty times what buying the first 40% does.

## Pacing targets

`npm run sim` plays three made-up players through a lap.

| | Casual | Regular | Expert |
|---|---|---|---|
| First Knot, hours played | 0.5 to 1 | 0.5 to 1 | 0.5 to 1.2 |
| Whole lap, hours played | 15 to 25 | 10 to 15 | 8 to 12 |
| Whole lap, days | 20 to 30 | 6 to 10 | 4 to 6 |

A second lap should take a regular player one to two times as long as the first, less if they closed loops. The simulated players never go out of their way to close one, so theirs is the slow case.

No later Knot should take a regular player more than twice as long as the one before it.
