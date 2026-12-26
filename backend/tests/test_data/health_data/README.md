# Health store test fixture

A copy of the health_data repo's schema and synthetic seed (every value made up), so the journal's tests can run the
Fitbit integration against the real views without that repo. Copied from `jggolden17/health_data` at `5444a46` plus migration
`0009`.

- `0001`-`0009_*.sql`: `migrations/`, applied in name order.
- `synthetic_seed.sql`: `tests/fixtures/synthetic_seed.sql`, applied last.

The views change only additively (that repo's `tests/test_contract.py` pins their columns), so refresh this copy only
when the journal starts reading a new column: copy both folders over again and update the commit above.
