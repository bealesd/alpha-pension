/**
 * Calculates the historic salary breakdown: yearly salary and added pension figures,
 * the running ledgers, and the summary totals. Renders nothing.
 * @import { AddedPensionGroup, AddedPensionLedgerRow, AddedPensionLedgerState, AddedPensionType, AddedRow, BreakdownDisplayRow, BreakdownYear, LedgerRow, PensionSummary, SalaryPensionSummary, SalaryRow, Settings, SummaryTotals } from './types.js'
 */
import { AddedPension } from '../../scripts/added-pension.js';
import { MemberTimeline } from '../../scripts/member-timeline.js';
import { CpiCalculator } from './cpi-calculator.js';
import { EmployeeContributions } from './employee-contributions.js';
import {
    ADDED_PENSION_GROUP,
    ADDED_PENSION_PERIOD,
    SALARY_PENSION_ACCRUAL_RATE,
    VALID_ADDED_PENSION_PERIODS,
    VALID_ADDED_PENSION_TYPES
} from './constants.js';

/**
 * @param {unknown} value
 * @returns {value is AddedPensionType}
 */
export function isAddedPensionType(value) {
    return typeof value === 'string' && VALID_ADDED_PENSION_TYPES.includes(/** @type {AddedPensionType} */ (value));
}

/**
 * @param {unknown} value
 * @returns {value is 'year' | 'month' | 'lump'}
 */
export function isAddedPensionPeriod(value) {
    return typeof value === 'string' && VALID_ADDED_PENSION_PERIODS.includes(/** @type {'year' | 'month' | 'lump'} */ (value));
}

/** @returns {PensionSummary} */
function emptyPensionSummary() {
    return { input: 0, unadjusted: 0, adjustedToPresent: 0 };
}

/**
 * @param {PensionSummary} total Updated in place.
 * @param {PensionSummary} amount
 */
function addToPensionSummary(total, amount) {
    total.input += amount.input;
    total.unadjusted += amount.unadjusted;
    total.adjustedToPresent += amount.adjustedToPresent;
}

/**
 * @returns {Record<AddedPensionGroup, AddedPensionLedgerState>}
 */
function createAddedPensionLedgers() {
    return {
        [ADDED_PENSION_GROUP.TOTAL]: { current: 0, adjustedToPresent: 0 },
        [ADDED_PENSION_GROUP.SELF]: { current: 0, adjustedToPresent: 0 },
        [ADDED_PENSION_GROUP.DEPENDANTS]: { current: 0, adjustedToPresent: 0 }
    };
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function sumOf(values) {
    return values.reduce((sum, value) => sum + value, 0);
}

/** @param {number} year @param {number} month */
export function getFirstFutureSchemeYear(year, month) {
    return month < 4 ? year : year + 1;
}

/**
 * @param {{startYear: number, endYear: number, amount: number, growth: number, growthMode: 'percent' | 'amount', existingYears: number[]}} options
 * @returns {{year: number, amount: number}[]}
 */
export function calculateAutoFillRows({ startYear, endYear, amount, growth, growthMode, existingYears }) {
    const existing = new Set(existingYears);
    const rows = [];
    for (let year = startYear; year <= endYear; year++) {
        if (!existing.has(year)) rows.push({ year, amount: Math.round(amount) });
        amount = growthMode === 'percent' ? amount * (1 + growth / 100) : amount + growth;
    }
    return rows;
}

/**
 * @typedef {Object} HistoricSalaryResult
 * @property {BreakdownDisplayRow[]} rows Every year with its ledgers, in year order.
 * @property {SummaryTotals} totals
 * @property {number} latestYear The last year in the salary or added pension rows.
 */

export class HistoricSalaryCalculator {
    /**
     * @param {number} currentYear
     * @param {CpiCalculator} [cpiHelper]
     * @param {AddedPension} [addedPension]
     */
    constructor(currentYear, cpiHelper = new CpiCalculator(), addedPension = new AddedPension()) {
        this.currentYear = currentYear;
        this.cpiHelper = cpiHelper;
        this.addedPension = addedPension;
    }

    /**
     * @param {{ salaryRows: SalaryRow[], addedRows: AddedRow[], settings: Settings }} input
     * @returns {HistoricSalaryResult}
     */
    calculate({ salaryRows, addedRows, settings }) {
        const salaryByYear = new Map(salaryRows.map(row => [row.year, row]));
        const addedByYear = Map.groupBy(addedRows, row => row.year);

        const allYears = [...new Set([...salaryByYear.keys(), ...addedByYear.keys()])]
            .sort((a, b) => a - b);

        const latestYear = allYears.at(-1) ?? this.currentYear;
        this.cpiHelper.addFutureYearsToCpiData({ endYear: latestYear, fallbackCpiRate: settings.cpi });

        const years = allYears.map(year => this.calculateYear(year, salaryByYear.get(year), addedByYear.get(year) ?? [], settings));

        return {
            rows: this.buildLedgerRows(years),
            totals: {
                totalSalary: sumOf(years.map(row => row.sp.input)),
                totalSalaryContributions: sumOf(years.map(row => row.sp.outOfPocketCost)),
                totalAdded: sumOf(years.map(row => row.ap.input)),
                salaryPension: sumOf(years.map(row => row.sp.adjustedToPresent)),
                addedPension: sumOf(years.map(row => row.ap.adjustedToPresent))
            },
            latestYear
        };
    }

    /**
     * @param {number} year
     * @param {SalaryRow | undefined} salaryRow
     * @param {AddedRow[]} addedRowsForYear
     * @param {Settings} settings
     * @returns {BreakdownYear}
     */
    calculateYear(year, salaryRow, addedRowsForYear, settings) {
        const { schemeStartDate } = MemberTimeline.getSchemeDatesForYear(year);
        const age = MemberTimeline.getMemberAgeAtDate(settings.dob, schemeStartDate);

        const sp = this.getSpSummary(salaryRow, schemeStartDate);
        const apByGroup = this.getApSummaries(addedRowsForYear, settings.dob, schemeStartDate);
        const apTotal = apByGroup[ADDED_PENSION_GROUP.TOTAL];

        return {
            year,
            age,
            sp,
            ap: apTotal,
            apByGroup,
            totalAdjustedToPresent: sp.adjustedToPresent + apTotal.adjustedToPresent
        };
    }

    /**
     * Salary pension for the year: what was paid in, the pension earned, and the
     * employee's out-of-pocket cost.
     * @param {SalaryRow | undefined} salaryRow
     * @param {{ year: number }} schemeStartDate
     * @returns {SalaryPensionSummary}
     */
    getSpSummary(salaryRow, schemeStartDate) {
        const input = salaryRow ? salaryRow.salary : 0;
        const unadjusted = salaryRow ? input * SALARY_PENSION_ACCRUAL_RATE : 0;

        return {
            input,
            unadjusted,
            adjustedToPresent: this.cpiHelper.getCpiAdjustedValue({
                startYear: schemeStartDate.year,
                endYear: this.currentYear,
                value: unadjusted
            }),
            outOfPocketCost: EmployeeContributions.calculateCost(schemeStartDate.year, input)
        };
    }

    /**
     * Added pension for the year, totalled and split by self and dependants.
     * @param {AddedRow[]} addedRowsForYear
     * @param {Temporal.PlainDate} dob
     * @param {{ year: number }} schemeStartDate
     * @returns {Record<AddedPensionGroup, PensionSummary>}
     */
    getApSummaries(addedRowsForYear, dob, schemeStartDate) {
        /** @type {Record<AddedPensionGroup, PensionSummary>} */
        const summaries = {
            [ADDED_PENSION_GROUP.TOTAL]: emptyPensionSummary(),
            [ADDED_PENSION_GROUP.SELF]: emptyPensionSummary(),
            [ADDED_PENSION_GROUP.DEPENDANTS]: emptyPensionSummary()
        };

        for (const row of addedRowsForYear) {
            if (!isAddedPensionType(row.type)) {
                console.warn(`Unknown added pension type "${row.type}" ignored`, row);
                continue;
            }

            const purchasedAp = row.period === ADDED_PENSION_PERIOD.MONTH
                ? row.added * 12
                : row.added;

            const amount = this.addedPension.calculateAddedPensionForYearForGivenAge(
                purchasedAp,
                row.type,
                dob,
                schemeStartDate.year,
                row.actuaryVersion,
                row.period
            );

            const contribution = {
                input: purchasedAp,
                unadjusted: amount,
                adjustedToPresent: this.cpiHelper.getCpiAdjustedValue({
                    startYear: schemeStartDate.year,
                    endYear: this.currentYear,
                    value: amount
                })
            };

            addToPensionSummary(summaries[ADDED_PENSION_GROUP.TOTAL], contribution);
            addToPensionSummary(summaries[row.type], contribution);
        }

        return summaries;
    }

    /**
     * Adds the running ledgers to each year, in year order.
     * @param {BreakdownYear[]} years
     * @returns {BreakdownDisplayRow[]}
     */
    buildLedgerRows(years) {
        let cumulativeAdjustedToPresent = 0;
        let closingSpAdjustedToPresent = 0;
        let currentSp = 0;

        const apLedgers = createAddedPensionLedgers();

        return years.map(row => {
            const cpi = this.cpiHelper.getSingleYearCpi(row.year);

            cumulativeAdjustedToPresent += row.totalAdjustedToPresent;
            closingSpAdjustedToPresent += row.sp.adjustedToPresent;

            const spLedger = this.calculateLedgerRow(row.year, currentSp, row.sp.unadjusted);
            currentSp = spLedger.closing;

            return {
                year: row.year,
                age: row.age,
                cpi,
                sp: row.sp,
                spLedger,
                closingSpAdjustedToPresent,
                apTotal: this.advanceAddedPensionLedger(row, apLedgers[ADDED_PENSION_GROUP.TOTAL], ADDED_PENSION_GROUP.TOTAL),
                apSelf: this.advanceAddedPensionLedger(row, apLedgers[ADDED_PENSION_GROUP.SELF], ADDED_PENSION_GROUP.SELF),
                apDependants: this.advanceAddedPensionLedger(row, apLedgers[ADDED_PENSION_GROUP.DEPENDANTS], ADDED_PENSION_GROUP.DEPENDANTS),
                totalAdjustedToPresent: row.totalAdjustedToPresent,
                cumulativeAdjustedToPresent
            };
        });
    }

    /**
     * Moves a balance on by one year: applies CPI to the opening balance and the new contributions.
     * @param {number} year
     * @param {number} currentBalance
     * @param {number} newContributions
     * @returns {LedgerRow}
     */
    calculateLedgerRow(year, currentBalance, newContributions) {
        const opening = currentBalance;
        const openingAdjusted = this.cpiHelper.getSingleYearCpiAdjustedValue(year, opening);
        const addedAdjusted = this.cpiHelper.getSingleYearCpiAdjustedValue(year, newContributions);

        const inflationChange = (openingAdjusted - opening) + (addedAdjusted - newContributions);
        const closing = openingAdjusted + addedAdjusted;

        return { opening, inflationChange, closing };
    }

    /**
     * Advances one added pension group's running balance by one year.
     * @param {BreakdownYear} row
     * @param {AddedPensionLedgerState} state Updated in place.
     * @param {AddedPensionGroup} group
     * @returns {AddedPensionLedgerRow}
     */
    advanceAddedPensionLedger(row, state, group) {
        const summary = row.apByGroup[group];

        state.adjustedToPresent += summary.adjustedToPresent;

        const ledger = this.calculateLedgerRow(row.year, state.current, summary.unadjusted);
        state.current = ledger.closing;

        return {
            summary,
            ledger,
            closingAdjustedToPresent: state.adjustedToPresent
        };
    }
}
