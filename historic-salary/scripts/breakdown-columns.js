/**
 * Column layout for the year-by-year breakdown table.
 * A column's position in BREAKDOWN_COLUMNS is its table index.
 */

/**
 * @typedef {Object} BreakdownColumnGroup
 * @property {string} label Shown in the column toggles.
 * @property {boolean} sticky Whether the group stays visible when scrolling horizontally.
 */

/**
 * @typedef {Object} BreakdownColumn
 * @property {string} group Key into BREAKDOWN_COLUMN_GROUPS.
 * @property {string} key Unique within its group.
 * @property {string} headerHtml
 */

/** @type {Readonly<Record<string, BreakdownColumnGroup>>} */
export const BREAKDOWN_COLUMN_GROUPS = Object.freeze({
    info: { label: 'Info', sticky: true },
    sp: { label: 'Salary Pension', sticky: false },
    spPresent: { label: 'SP Present Value', sticky: false },
    apTotal: { label: 'AP Total', sticky: false },
    apPresent: { label: 'AP Present Value', sticky: false },
    apSelf: { label: 'AP Self', sticky: false },
    apDependants: { label: 'AP Dependants', sticky: false },
    total: { label: 'Totals', sticky: false }
});

/** @type {ReadonlyArray<BreakdownColumn>} */
export const BREAKDOWN_COLUMNS = Object.freeze([
    { group: 'info', key: 'year', headerHtml: 'Year' },
    { group: 'info', key: 'age', headerHtml: 'Age' },
    { group: 'info', key: 'salary', headerHtml: 'Salary' },
    { group: 'info', key: 'cpi', headerHtml: 'CPI' },

    { group: 'sp', key: 'openSp', headerHtml: 'Open SP' },
    { group: 'sp', key: 'salary', headerHtml: 'Pension increase' },
    { group: 'sp', key: 'spRise', headerHtml: 'SP Rise' },
    { group: 'sp', key: 'closeSp', headerHtml: 'Close SP' },

    { group: 'spPresent', key: 'spPresent', headerHtml: 'SP <span data-bind="latest-year"></span>' },
    { group: 'spPresent', key: 'closeSpPresent', headerHtml: 'Close SP <span data-bind="latest-year"></span>' },

    { group: 'apTotal', key: 'openAp', headerHtml: 'Open AP' },
    { group: 'apTotal', key: 'apSpent', headerHtml: 'Contribution' },
    { group: 'apTotal', key: 'ap', headerHtml: 'AP' },
    { group: 'apTotal', key: 'apRise', headerHtml: 'AP Rise' },
    { group: 'apTotal', key: 'closeAp', headerHtml: 'Close AP' },

    { group: 'apPresent', key: 'apPresent', headerHtml: 'AP <span data-bind="latest-year"></span>' },
    { group: 'apPresent', key: 'closeApPresent', headerHtml: 'Close AP <span data-bind="latest-year"></span>' },

    { group: 'apSelf', key: 'openApSelf', headerHtml: 'Open AP Self' },
    { group: 'apSelf', key: 'apSelfSpent', headerHtml: 'Contribution' },
    { group: 'apSelf', key: 'apSelf', headerHtml: 'AP' },
    { group: 'apSelf', key: 'apSelfRise', headerHtml: 'AP Rise' },
    { group: 'apSelf', key: 'closeApSelf', headerHtml: 'Close AP Self' },

    { group: 'apDependants', key: 'openApDependants', headerHtml: 'Open AP Dependants' },
    { group: 'apDependants', key: 'apDependantsSpent', headerHtml: 'Contribution' },
    { group: 'apDependants', key: 'apDependants', headerHtml: 'AP' },
    { group: 'apDependants', key: 'apDependantsRise', headerHtml: 'AP Rise' },
    { group: 'apDependants', key: 'closeApDependants', headerHtml: 'Close AP Dependants' },

    { group: 'total', key: 'pensionIncrease', headerHtml: 'Pension Increase <span data-bind="latest-year"></span>' },
    { group: 'total', key: 'totalPension', headerHtml: 'Total Pension <span data-bind="latest-year"></span>' }
]);
