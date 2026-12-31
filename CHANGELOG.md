<!-- dte:A6 ownersFactory -->
# Changelog

## 0.1.0, unreleased

First playable version: 21 puzzle types, the seven-region torus, idle income, Knots, perks, loops and laps.

An independent review before the first release found twelve bugs, all fixed. The ones worth knowing: an extra tap right after solving could lose the win, buying hints could turn a profit, two open tabs could overwrite each other, and taps landed one row off while a long message was showing. `npm run playtest -- manners` and `tests/world.test.ts` keep them fixed.
