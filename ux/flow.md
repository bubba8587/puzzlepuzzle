<!-- dte:B1 hexTorus, dte:B2 knotsAreGates, dte:B9 neverPunished, dte:B11 mobileFirst, dte:C1 windOrUnpick, dte:C5 musicBox -->
<!-- covers: src/ui/*, src/main.ts, index.html -->
# Screens and flow

Designed at 390 by 844 (B11 mobileFirst). On wide screens the bottom sheet becomes a panel at the lower right.

## Map

- Drag to pan, pinch or scroll to zoom, tap a tile to pick it. The map repeats in every direction, and nothing says so until the first Knot is undone.
- Lit tiles play small puzzles of their own type and pop up what they earned. If a tile has a puzzle in progress, it shows that board instead.
- Picking a tile opens the bottom sheet: levels, what the next solve pays, winding, and how full its three loops are. The first level offered is the next one up.
- The round button swaps between the flat map and the torus. It appears after the first Knot.

## Puzzle

- Top: back, name, what it pays, the pot, rules. Bottom, from the board down: a message line, tools, the number pad, hints.
- One finger draws, or taps. Two fingers pan and zoom. Boards too dense to tap open zoomed in, with a button to see the whole board and one that makes a single finger move it.
- Holding a tile uses the second tool (flag, pin). Nothing needs it; there is always a button.
- Rules open by themselves the first time a type is met, with a solved example.
- Red marks what already breaks a rule. Yellow always means hints: buttons that spend them, cells they filled.
- Undo covers everything except hints and slips.
- Leaving keeps the board as it is. A tile holds one board, so starting another level asks before throwing a half-done one away.
- A solve counts the moment it happens; the card follows once the ink has dried.
- In types where pieces are sparse (Tents, Star Battle, Light Up), dragging always paints dots.

## Keyboard and screen readers

Every open tile is also a button in a list that appears when it gets focus. On a board, arrow keys move, digits type, Enter presses and X uses the second tool. Shikaku still needs a pointer.

## Two tabs

Only the tab opened last plays. The other one stops saving, says so, and can take over.

## After a solve

The card adds up the pay, then offers the next level directly or the way back to the map.

## A Knot comes undone

1. The trefoil loosens into a plain ring.
2. First time only: the map pulls back, rolls up and turns out to be a torus.
3. The closed regions are offered one at a time, each with its types and its perk.
4. The chosen region opens and the map lands on it.

## Sound

On by default, quiet, and off with one switch in the menu. Every sound comes from one five-note scale (C5 musicBox).

## Words

Short, plain, a little dry. Say what happened and what to do next. No exclamation marks.
