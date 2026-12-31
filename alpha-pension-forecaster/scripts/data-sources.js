import { provenance as contributionRates } from '../../data/contribution-rates/contribution-rates.js';
import { provenance as cpi } from '../../data/inflation/cpi-september.js';
import { provenance as addedPensionPurchase201506 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2015-06.js';
import { provenance as addedPensionPurchase201604 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2016-04.js';
import { provenance as addedPensionPurchase201907 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2019-07.js';
import { provenance as addedPensionPurchase202502 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2026-01.js';
import { provenance as addedPensionRevaluation201506 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2015-06.js';
import { provenance as addedPensionRevaluation201907 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2019-07.js';
import { provenance as addedPensionRevaluation202502 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2026-01.js';

export const FORECASTER_DATA_SOURCES = Object.freeze({
    common: Object.freeze([cpi, contributionRates]),
    addedPensionByActuaryVersion: Object.freeze({
        '2015-06': Object.freeze([addedPensionPurchase201506, addedPensionRevaluation201506]),
        '2016-04': Object.freeze([addedPensionPurchase201604, addedPensionRevaluation201506]),
        '2019-07': Object.freeze([addedPensionPurchase201907, addedPensionRevaluation201907]),
        '2025-02': Object.freeze([addedPensionPurchase202502, addedPensionRevaluation202502])
    })
});

export function recommendedActuaryVersion(year) {
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return undefined;

    const schemeStart = `${year}-04-01`;
    return Object.entries(FORECASTER_DATA_SOURCES.addedPensionByActuaryVersion)
        .filter(([, sources]) => sources[0].effectiveFrom <= schemeStart)
        .sort((first, second) => second[1][0].effectiveFrom.localeCompare(first[1][0].effectiveFrom))[0]?.[0];
}