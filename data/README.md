# Data provenance

Every JavaScript data module must export a `provenance` object with non-empty
`publisher`, `publication`, `reference`, and `vintage` fields. `sourceUrl` is
optional when no stable link is available. Keep this metadata beside the values
it describes; the Forecaster imports it for its Data sources disclosure.

Factor datasets may also provide `effectiveFrom` as an ISO date (`YYYY-MM-DD`).
The Forecaster recommends the purchase-factor version effective on 1 April of
the selected scheme year, using the existing paired revaluation table.

Run `npm run check:data-provenance` locally. The check is also included in
`npm run test:browser`, which runs in CI on pull requests and pushes to `main`.