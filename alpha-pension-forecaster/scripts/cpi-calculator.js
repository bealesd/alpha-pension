import { cpiSeptember } from "../../data/inflation/cpi-september.js";

/**
 * Adjusts pension values by CPI. Uses the published CPI table, and extends it
 * with estimated future years at a fallback rate.
 */
export class CpiCalculator {
    /** @type {Record<number, number>} Estimated CPI indexes for years beyond the published table. */
    cpiLocal = {};

    /**
     * Returns the CPI index for a year, from the published table or the estimated extension.
     * @param {number} year
     * @returns {number | undefined}
     */
    getCpi(year) {
        return cpiSeptember[year] ?? this.cpiLocal[year];
    }

    /**
     * Extends the CPI table up to `endYear` using `fallbackCpiRate` for any missing years.
     * @param {{ endYear: number, fallbackCpiRate?: number }} options
     * @param {number} [options.fallbackCpiRate=1] Yearly inflation, in percent.
     */
    addFutureYearsToCpiData({ endYear, fallbackCpiRate = 1 }) {
        this.cpiLocal = {}; 
        let lastYearInCpiTable = Math.max(...Object.keys(cpiSeptember));

        while (lastYearInCpiTable <= endYear) {
            lastYearInCpiTable++;
            if (!Object.hasOwn(cpiSeptember, lastYearInCpiTable)) {
                const lastCpiIndex = cpiSeptember[lastYearInCpiTable - 1] ?? this.cpiLocal[lastYearInCpiTable - 1];

                const cpiIndex = lastCpiIndex * (fallbackCpiRate / 100 + 1);
                this.cpiLocal[lastYearInCpiTable] = cpiIndex;
            }
        }
    }

    /**
     * Adjusts a value from `startYear` to `endYear`, applying each year's CPI change in turn.
     * @param {{ startYear: number, endYear: number, value: number }} options
     * @returns {number} The adjusted value.
     */
    getCpiAdjustedValue({ startYear, endYear, value }) {
        // Example: for 25/26 statement is the latest statement
        // Contributions should not be adjusted
        if (startYear === endYear)
            return value;

        // adjustment must be applied yearly
        while (startYear <= endYear) {
            const cpiForStartYear = cpiSeptember[startYear] ?? this.cpiLocal[startYear];
            const cpiForPreviousYear = cpiSeptember[startYear - 1] ?? this.cpiLocal[startYear - 1];
            const cpiFactor = cpiForStartYear / cpiForPreviousYear;
            value = Number.isNaN(cpiFactor) ? value : value * cpiFactor;
            startYear++;
        }

        return value;
    }

    /**
     * Adjusts a value by the CPI change for a single year.
     * @param {number} year The year the CPI change applies to.
     * @param {number} value
     * @returns {number} The adjusted value. Unchanged when no CPI data exists for the year.
     */
    getSingleYearCpiAdjustedValue(year, value) {
        const cpiFactor = this.getCpi(year) / this.getCpi(year - 1);
        return Number.isNaN(cpiFactor) ? value : value * cpiFactor;
    }

    /**
     * The CPI change for a single year, as a percentage.
     * @param {number} year
     * @returns {number} The percentage change, or 0 when no CPI data exists for the year.
     */
    getSingleYearCpi(year) {
        const cpiFactor = this.getCpi(year) / this.getCpi(year - 1);
        if (Number.isNaN(cpiFactor))
            return 0;

        return (cpiFactor - 1) * 100;
    }
}
