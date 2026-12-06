# nightly-state

Bookkeeping branch for the nightly scheduled task. Never merged into `main`.

- `state.json`: per-item progress (claimed / PR open / blocked / attempts).
- `LOG.md`: one entry per run.

To unblock or reset an item, edit or delete its entry in `state.json`.
