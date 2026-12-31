import { provenance as contributionRates } from '../../data/contribution-rates/contribution-rates.js';
import { provenance as cpi } from '../../data/inflation/cpi-september.js';
import { ADDED_PENSION_PERIOD } from './constants.js';
import { provenance as addedPensionLump20150401 } from '../../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2015-04-01.js';
import { provenance as addedPensionLump20160316 } from '../../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2016-03-16.js';
import { provenance as addedPensionLump20190401 } from '../../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2019-04-01.js';
import { provenance as addedPensionLump20230915 } from '../../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2023-09-15.js';
import { provenance as addedPensionPurchase20150401 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2015-04-01.js';
import { provenance as addedPensionPurchase20160316 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2016-03-16.js';
import { provenance as addedPensionPurchase20190401 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2019-04-01.js';
import { provenance as addedPensionPurchase20230915 } from '../../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2023-09-15.js';
import { provenance as addedPensionRevaluation20150401 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2015-04-01.js';
import { provenance as addedPensionRevaluation20190401 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2019-04-01.js';
import { provenance as addedPensionRevaluation20230915 } from '../../data/factors/alpha-added-pension-revaluation-factors-by-years-2023-09-15.js';

export const FORECASTER_DATA_SOURCES = Object.freeze({
    common: Object.freeze([cpi, contributionRates]),
    addedPensionLumpByActuaryVersion: Object.freeze({
        '2015-06': addedPensionLump20150401,
        '2016-04': addedPensionLump20160316,
        '2019-07': addedPensionLump20190401,
        '2025-02': addedPensionLump20230915
    }),
    addedPensionByActuaryVersion: Object.freeze({
        '2015-06': Object.freeze([addedPensionPurchase20150401, addedPensionRevaluation20150401]),
        '2016-04': Object.freeze([addedPensionPurchase20160316, addedPensionRevaluation20150401]),
        '2019-07': Object.freeze([addedPensionPurchase20190401, addedPensionRevaluation20190401]),
        '2025-02': Object.freeze([addedPensionPurchase20230915, addedPensionRevaluation20230915])
    })
});

export function getAddedPensionSources(version, period) {
    const sources = FORECASTER_DATA_SOURCES.addedPensionByActuaryVersion[version];
    if (!sources) return [];
    return period === ADDED_PENSION_PERIOD.LUMP
        ? [FORECASTER_DATA_SOURCES.addedPensionLumpByActuaryVersion[version], sources[1]]
        : sources;
}

export function recommendedActuaryVersion(year, period = ADDED_PENSION_PERIOD.YEAR) {
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return undefined;

    const schemeStart = `${year}-04-01`;
    return Object.keys(FORECASTER_DATA_SOURCES.addedPensionByActuaryVersion)
        .map(version => [version, getAddedPensionSources(version, period)])
        .filter(([, sources]) => sources[0].effectiveFrom <= schemeStart)
        .sort((first, second) => second[1][0].effectiveFrom.localeCompare(first[1][0].effectiveFrom))[0]?.[0];
}