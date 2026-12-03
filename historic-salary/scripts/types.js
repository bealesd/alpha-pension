/**
 * Shared JSDoc typedefs for the historic salary calculator.
 * Import them in other modules with: `@import { SalaryRow } from './types.js'`
 */

/** @typedef {'self' | 'dependants'} AddedPensionType */
/** @typedef {'year' | 'month'} AddedPensionPeriod */
/** @typedef {'total' | 'self' | 'dependants'} AddedPensionGroup */

/**
 * One salary row. `year` is the scheme start year (April).
 * @typedef {Object} SalaryRow
 * @property {number} year
 * @property {number} salary Annual salary in GBP.
 */

/**
 * One added pension row.
 * @typedef {Object} AddedRow
 * @property {number} year
 * @property {string} actuaryVersion e.g. "2025-02"
 * @property {AddedPensionType} type
 * @property {AddedPensionPeriod} period Whether `added` is per year or per month.
 * @property {number} added Amount purchased, in GBP.
 */

/**
 * Settings as stored in the saved JSON.
 * @typedef {Object} StoredSettings
 * @property {string} dob ISO date, e.g. "1980-01-01".
 * @property {number} [cpi] Future yearly inflation, in percent.
 */

/**
 * Settings as used by the calculator.
 * @typedef {Object} Settings
 * @property {Temporal.PlainDate} dob
 * @property {number} cpi Future yearly inflation, in percent.
 */

/**
 * The saved and exported JSON document.
 * @typedef {Object} HistoricSalaryState
 * @property {number} [version]
 * @property {SalaryRow[]} salaryRows
 * @property {AddedRow[]} addedRows
 * @property {StoredSettings} settings
 */

/**
 * @typedef {Object} ValidationResult
 * @property {boolean} valid
 * @property {string[]} errors
 */

/**
 * Totals for one group of pension, summed over a year.
 * @typedef {Object} PensionSummary
 * @property {number} input Amount paid in, before any growth.
 * @property {number} unadjusted Pension units earned, before CPI adjustment.
 * @property {number} adjustedToPresent Pension units earned, adjusted to the latest year.
 */

/**
 * @typedef {PensionSummary & { outOfPocketCost: number }} SalaryPensionSummary
 */

/**
 * Opening, inflation change and closing balances for one ledger row.
 * @typedef {Object} LedgerRow
 * @property {number} opening
 * @property {number} inflationChange
 * @property {number} closing
 */

/**
 * One calculated year, used to render the breakdown.
 * @typedef {Object} BreakdownYear
 * @property {number} year
 * @property {number} age
 * @property {SalaryPensionSummary} sp
 * @property {PensionSummary} ap Total added pension for the year.
 * @property {Record<AddedPensionGroup, PensionSummary>} apByGroup
 * @property {number} totalAdjustedToPresent
 */

/**
 * Running balance for one added pension group.
 * @typedef {Object} AddedPensionLedgerState
 * @property {number} current
 * @property {number} adjustedToPresent
 */

export {};
