/**
 * Column layout for the year-by-year breakdown table.
 * A column's position in BREAKDOWN_COLUMNS is its table index.
 */

/**
 * @typedef {Object} BreakdownColumnGroup
 * @property {string} label Shown in the column toggles.
 * @property {boolean} sticky Whether the group stays visible when scrolling horizontally.
 * @property {boolean} [currentYear] Whether the label includes the current year.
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
    spPresent: { label: 'SP', sticky: false, currentYear: true },
    apTotal: { label: 'AP Total', sticky: false },
    apPresent: { label: 'AP', sticky: false, currentYear: true },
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
    { group: 'sp', key: 'salary', headerHtml: 'SP Added' },
    { group: 'sp', key: 'spRise', headerHtml: 'SP CPI Rise' },
    { group: 'sp', key: 'closeSp', headerHtml: 'Close SP' },

    { group: 'spPresent', key: 'spPresent', headerHtml: 'SP Added <span class="valuation-year">(<span data-bind="current-year"></span> £)</span>' },
    { group: 'spPresent', key: 'closeSpPresent', headerHtml: 'Close SP <span class="valuation-year">(<span data-bind="current-year"></span> £)</span>' },

    { group: 'apTotal', key: 'openAp', headerHtml: 'Open AP' },
    { group: 'apTotal', key: 'apSpent', headerHtml: 'AP Contrib.' },
    { group: 'apTotal', key: 'ap', headerHtml: 'AP Bought' },
    { group: 'apTotal', key: 'apRise', headerHtml: 'AP CPI Rise' },
    { group: 'apTotal', key: 'closeAp', headerHtml: 'Close AP' },

    { group: 'apPresent', key: 'apPresent', headerHtml: 'AP Bought <span class="valuation-year">(<span data-bind="current-year"></span> £)</span>' },
    { group: 'apPresent', key: 'closeApPresent', headerHtml: 'Close AP <span class="valuation-year">(<span data-bind="current-year"></span> £)</span>' },

    { group: 'apSelf', key: 'openApSelf', headerHtml: 'Open AP (Self)' },
    { group: 'apSelf', key: 'apSelfSpent', headerHtml: 'Self Contrib.' },
    { group: 'apSelf', key: 'apSelf', headerHtml: 'Self AP Bought' },
    { group: 'apSelf', key: 'apSelfRise', headerHtml: 'Self CPI Rise' },
    { group: 'apSelf', key: 'closeApSelf', headerHtml: 'Close AP (Self)' },

    { group: 'apDependants', key: 'openApDependants', headerHtml: 'Open AP (Dep.)' },
    { group: 'apDependants', key: 'apDependantsSpent', headerHtml: 'Dep. Contrib.' },
    { group: 'apDependants', key: 'apDependants', headerHtml: 'Dep. AP Bought' },
    { group: 'apDependants', key: 'apDependantsRise', headerHtml: 'Dep. CPI Rise' },
    { group: 'apDependants', key: 'closeApDependants', headerHtml: 'Close AP (Dep.)' },

    { group: 'total', key: 'pensionIncrease', headerHtml: 'Total Added <span class="valuation-year">(<span data-bind="current-year"></span> £)</span>' },
    { group: 'total', key: 'totalPension', headerHtml: 'Total Pension <span class="valuation-year">(<span data-bind="current-year"></span> £)</span>' },
    { group: 'total', key: 'totalPensionNominal', headerHtml: 'Total Pension (Nominal)' }
]);
