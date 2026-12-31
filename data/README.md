# Data provenance

Every JavaScript data module must export a `provenance` object with non-empty
`publisher`, `publication`, `reference`, and `vintage` fields. `sourceUrl` is
optional when no stable link is available. Keep this metadata beside the values
it describes; the Forecaster imports it for its Data sources disclosure.

Factor datasets may also provide `effectiveFrom` as an ISO date (`YYYY-MM-DD`).
The Forecaster recommends the purchase-factor version effective on 1 April of
the selected scheme year, using the existing paired revaluation table.
Added-pension factor filenames and export names use the effective date; the
source publication date remains in `vintage`. Saved actuary-version IDs remain
unchanged for compatibility.

Added-pension purchase factors must also specify `selfFactorBasis`
as `male` or `unisex`. This describes the source column used for Self factors;
the Forecaster does not select different Self factors based on the user's sex.
Lump-sum rows use the selected year's 1 April as the assumed calculation date.
The actual quote or payment date can change the applicable factors and result.

Run `npm run check:data-provenance` locally. The check is also included in
`npm run test:browser`, which runs in CI on pull requests and pushes to `main`.