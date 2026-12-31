import { provenance as contributionRates } from '../../data/contribution-rates/contribution-rates.js';
import { provenance as cpi } from '../../data/inflation/cpi-september.js';
import { provenance as addedPensionPurchase20150401 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2015-04-01.js';
import { provenance as addedPensionPurchase20160316 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2016-03-16.js';
import { provenance as addedPensionPurchase20190401 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2019-04-01.js';
import { provenance as addedPensionPurchase20230915 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2023-09-15.js';
import { provenance as addedPensionRevaluation20150401 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2015-04-01.js';
import { provenance as addedPensionRevaluation20190401 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2019-04-01.js';
import { provenance as addedPensionRevaluation20230915 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2023-09-15.js';

export const FORECASTER_DATA_SOURCES = Object.freeze({
    common: Object.freeze([cpi, contributionRates]),
    addedPensionByActuaryVersion: Object.freeze({
        '2015-06': Object.freeze([addedPensionPurchase20150401, addedPensionRevaluation20150401]),
        '2016-04': Object.freeze([addedPensionPurchase20160316, addedPensionRevaluation20150401]),
        '2019-07': Object.freeze([addedPensionPurchase20190401, addedPensionRevaluation20190401]),
        '2025-02': Object.freeze([addedPensionPurchase20230915, addedPensionRevaluation20230915])
    })
});

export function recommendedActuaryVersion(year) {
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return undefined;

    const schemeStart = `${year}-04-01`;
    return Object.entries(FORECASTER_DATA_SOURCES.addedPensionByActuaryVersion)
        .filter(([, sources]) => sources[0].effectiveFrom <= schemeStart)
        .sort((first, second) => second[1][0].effectiveFrom.localeCompare(first[1][0].effectiveFrom))[0]?.[0];
}