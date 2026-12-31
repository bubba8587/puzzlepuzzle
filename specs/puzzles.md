<!-- dte:B3 hintIsAnswer, dte:B4 oneAnswer, dte:B6 sixFamilies, dte:B9 neverPunished, dte:B11 mobileFirst -->
<!-- covers: src/engine/*, src/puzzles/* -->
# Puzzles

How a puzzle is made, stored, checked and drawn. The game has 21 types in six families (B6 sixFamilies).

| Family | Types | Knots drawn from |
|---|---|---|
| Digits | Sudoku, Futoshiki, Skyscrapers, Calcudoku | Sudoku |
| Shade | Nonogram, Binairo, Hitori, Mosaic | Nonogram, Mosaic |
| Lines | Slitherlink, Bridges, Pipes, Masyu | Slitherlink, Bridges, Pipes |
| Place | Tents, Star Battle, Light Up | Light Up |
| Carve | Shikaku, Fillomino, Numberlink | Shikaku |
| Probe | Minesweeper, Hex Sweeper, Lights Out | Minesweeper, Hex Sweeper |

## Shape of a puzzle

A puzzle is plain data: a list of slots, one answer value per slot, the slots that start filled in, and whatever else the type needs to print its rules. A slot is a cell, an edge between dots, a gap between islands, or a numbered rectangle, depending on the type. The value 0 always means nothing is there yet. Because every type is slots and answers, one hint mechanism works for all of them (B3 hintIsAnswer).

In types where most cells stay empty, an untouched slot counts as empty, so players never have to mark every blank cell.

## Proving there is one answer

`src/engine/sat.ts` is a small SAT solver. Each type writes its rules as clauses. The generator then:

1. makes a random finished board,
2. asks the solver for a second answer that fits the same clues,
3. gives away a piece of the answer where the two differ, and repeats until there is no second answer,
4. takes away clues one by one while the answer stays unique and within reach of the wanted depth.

Rules that need the whole board (one loop, everything connected) are only written down when a wrong answer breaks them.

Before any of this, the engine checks that the intended answer obeys the type's own clauses. Without that, a mistake in the clauses would look like proof of a single answer.

## Depth

| Depth | Means |
|---|---|
| 0 | Every step follows directly from what is on the board |
| 1 | Some steps need "if this were filled, that would break" |
| 2 | Longer chains than that |

Difficulty 1 to 8 sets board size and depth per type, in each type's `step` table. `knot` tables set the oversized versions.

## Checking

`check` says whether a filled board obeys the rules as printed for the player, and it is what decides a win. It is written from the rules, never from the generator. `tests/unique.test.ts` tries every possible filling of small boards with `check` alone and confirms the solver's claim of one answer.

`faults` marks what already breaks a rule while playing. It never fires on work that is correct so far.

## Boards on a phone

Boards are drawn on canvas in cell units, so the same drawing serves the full screen and the small picture on a map tile. Boards are taller than wide wherever the type allows it (B11 mobileFirst).
