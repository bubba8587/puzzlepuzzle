<!-- dte:A6 ownersFactory, dte:A5 surpriseTheOwner -->
# Playbook

How people and agents work in this project. The structure is [Toroid](https://github.com/bubba8587/toroid): thirteen areas and eleven processes. Decisions are kept with [DTE](https://github.com/bubba8587/decision-tree-engineering), whose rules are vendored in `vendor/dte/`.

## Areas

`areas.json` says which files belong to which area and who owns it. Every file belongs to exactly one area, and `npm run audit` fails when that stops being true.

## Provenance

Whole files carry a label: `agent`, `human` or `outside source`. Anything not listed in `areas.json` is `agent`. Decisions carry their own provenance in their frontmatter, and that wins for files under `decisions/`.

Each process handles provenance the same way everywhere here: new content takes the label of whoever wrote it, existing content keeps its own, and Learn processes change neither.

## Ratification

- Only the owner ratifies. An agent never records a ratification or an authorization the owner did not give in their own words.
- A decision is ratified with `python tools/dte.py ratify <ID> --by <owner>`.
- Any other file is ratified by adding it to `provenance.ratified` in `areas.json` with its hash. Ratified files are locked to agents, and the audit fails if one changes.

## Guardrails

- Work happens on `develop`. `main` only takes merges from `develop` that pass `npm run check`, on the owner's word.
- No secrets, accounts or paid services. The game is a static site (B7 browserOnly).
- Agents make creative calls without asking (A5 surpriseTheOwner). They ask when a call would break another ring A goal.

## Process chains

### New puzzle type

**Trigger:** a type in the Queue. **Ring:** C

| Process | Areas | Config |
|---|---|---|
| Search | Decisions, Specs | A4 knownAndEndless, B4 oneAnswer, `specs/puzzles.md` |
| Observe | Functional code | The closest existing type, to reuse its drawing and input |
| Decide | Functional code | How to write the rules as clauses |
| Add | Functional code | One file in `src/puzzles/`, listed in `index.ts` |
| Add | Tests | A small size for the try-everything check in `tests/unique.test.ts` |
| Review | Tests, Specs | All checks pass; the board reads well at 390 pixels wide |
| Revise | Queue | Close the item |

### Fix

**Trigger:** a bug in the Queue. **Scope:** function side only. **Ring:** C

| Process | Areas | Config |
|---|---|---|
| Search | Queue, Decisions, Specs | The governing decision and its spec |
| Observe | Functional code, Tests | Reproduce it. `npm run playtest -- manners` is where touch bugs go |
| Prove | Functional code, Specs | Say which side is wrong |
| Add | Queue | If the intent is wrong or missing, a DTE inbox item. Ends the chain |
| Add | Tests | The check that would have caught it |
| Fix | Functional code | Cites the decision it serves |
| Review | Tests, Specs |  |
| Revise | Queue | Close the item |

### Balance pass

**Trigger:** a change to `src/world/economy.ts` or to any difficulty table

| Process | Areas | Config |
|---|---|---|
| Search | Decisions, Specs | `specs/economy.md` for the pacing targets |
| Observe | Tools/scripts | `npm run sim` |
| Prove | Functional code, Specs | Are the targets met? |
| Fix | Functional code | Numbers only |

### Dependencies

**Trigger:** monthly, or a security notice

| Process | Areas | Config |
|---|---|---|
| Observe | Dependencies, Tests | `npm outdated`, `npm audit` |
| Search | Decisions, Specs | Any pin or rule. The game ships no runtime dependencies |
| Decide | Dependencies | Agent: build tools only |
| Upgrade | Dependencies |  |
| Review | Tests | `npm run check` |
