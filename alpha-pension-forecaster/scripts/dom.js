/**
 * DOM ids, class names and small helpers shared by the historic salary page modules.
 * @import { AddedPensionGroup } from './types.js'
 */
import { ADDED_PENSION_GROUP } from './constants.js';

export const DOM_IDS = Object.freeze({
    themeToggle: 'theme-toggle',
    breakdownColumnControls: 'breakdown-column-controls',

    salaryTable: 'salary-table',
    addedTable: 'added-table',
    breakdownTable: 'breakdown-table',

    addSalaryRowButton: 'add-salary-row',
    addAddedRowButton: 'add-added-row',
    autoSelectActuary: 'auto-select-actuary',

    totalSalary: 'total-salary',
    totalAdded: 'total-added',
    totalSalaryContributions: 'total-salary-contributions',
    totalSalaryPension: 'total-salary-pension',
    totalAddedPension: 'total-added-pension',
    totalCombined: 'total-combined',

    inflationInfo: 'inflation-info',
    futureProjectionWarning: 'future-projection-warning',
    exportButton: 'export-btn',
    importButton: 'import-btn',
    importFile: 'import-file',
    undoButton: 'undo-btn',
    redoButton: 'redo-btn',
    dob: 'dob',
    cpi: 'cpi',

    salaryRowTemplate: 'salary-row',
    addedRowTemplate: 'added-row'
});

export const DOM_CLASSES = Object.freeze({
    year: 'year',
    salary: 'salary',
    actuaryVersion: 'actuary-version',
    type: 'type',
    period: 'period',
    added: 'added',
    removeRow: 'remove-row',

    columnToggle: 'column-toggle',
    groupStart: 'group-start',

    info: 'info',
    total: 'total',
    spInfo: 'sp-info',
    spInfoExtra: 'sp-info-extra',
    apInfo: 'ap-info',
    apInfoExtra: 'ap-info-extra',

    stickyCol: 'sticky-col',
    stickyYear: 'sticky-year',
    stickyAge: 'sticky-age',
    stickyCpi: 'sticky-cpi',
    stickySalary: 'sticky-salary',

    /** @type {Record<AddedPensionGroup, string>} */
    addedPensionGroup: Object.freeze({
        [ADDED_PENSION_GROUP.TOTAL]: 'ap-total',
        [ADDED_PENSION_GROUP.SELF]: 'ap-self',
        [ADDED_PENSION_GROUP.DEPENDANTS]: 'ap-dependants'
    })
});

const currencyFormatter = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0
});

/**
 * @param {string} id
 * @returns {HTMLInputElement}
 */
export function inputById(id) {
    return /** @type {HTMLInputElement} */ (document.getElementById(id));
}

/**
 * @param {string} tableId
 * @returns {HTMLTableSectionElement}
 */
export function tableBody(tableId) {
    return /** @type {HTMLTableSectionElement} */ (document.querySelector(`#${tableId} tbody`));
}

/**
 * @param {ParentNode} row
 * @param {string} className
 * @returns {HTMLInputElement | HTMLSelectElement}
 */
export function cellInput(row, className) {
    return /** @type {HTMLInputElement | HTMLSelectElement} */ (row.querySelector(`.${className}`));
}

/**
 * @param {string} templateId
 * @returns {HTMLTableRowElement}
 */
export function cloneRowTemplate(templateId) {
    const template = /** @type {HTMLTemplateElement} */ (document.getElementById(templateId));
    return /** @type {HTMLTableRowElement} */ (template.content.cloneNode(true).querySelector('tr'));
}

/**
 * @param {string} id
 * @param {string} text
 */
export function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

/**
 * @param {string[]} classes
 * @param {string} content
 * @returns {string}
 */
export function cellHtml(classes, content) {
    return `<td class="${classes.join(' ')}">${content}</td>`;
}

/**
 * @param {number} value
 * @returns {string}
 */
export function formatCurrency(value) {
    return currencyFormatter.format(value);
}
