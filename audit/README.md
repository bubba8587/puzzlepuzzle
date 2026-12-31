<!-- dte:A6 ownersFactory -->
# Audit

`npm run audit` runs on every push and fails on any of these:

- a file in no Toroid area, or in two
- an area with no files, or a pattern in `playbook/areas.json` that matches nothing
- a ratified file that changed after it was ratified
- a decision tree that does not validate, or a file that cites no decision

Findings that need a person go in this folder, one file each, dated.
