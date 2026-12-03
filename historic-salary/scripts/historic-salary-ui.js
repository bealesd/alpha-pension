/**
 * Controller for the historic salary calculator page.
 *
 * Reads the salary and added pension tables, works out the yearly breakdown and totals,
 * renders them, and saves, loads, imports and exports the settings.
 * @import { AddedPensionGroup, AddedPensionLedgerState, AddedPensionType, AddedRow, BreakdownYear, HistoricSalaryState, LedgerRow, PensionSummary, SalaryPensionSummary, SalaryRow, Settings } from './types.js'
 */
import { AddedPension } from '../../scripts/added-pension.js';
import { cpiSeptember } from '../../data/inflation/cpi-september.js';
import { MemberTimeline } from '../../scripts/member-timeline.js';
import TableEnhancer from '../../scripts/table-enhancer.js';
import { CpiCalculator } from './cpi-calculator.js';
import { EmployeeContributions } from './employee-contributions.js';
import { BREAKDOWN_COLUMN_GROUPS, BREAKDOWN_COLUMNS } from './breakdown-columns.js';
import {
    ADDED_PENSION_GROUP,
    ADDED_PENSION_PERIOD,
    ADDED_PENSION_TYPE,
    BREAKDOWN_COLUMN_VISIBILITY_KEY,
    CONTRIBUTION_RATE,
    DEFAULT_ACTUARY_VERSION,
    DEFAULT_ADDED,
    DEFAULT_DOB,
    DEFAULT_SALARY,
    DEFAULT_STORAGE_KEY,
    STATE_VERSION,
    THEME_KEY,
    VALID_ADDED_PENSION_PERIODS,
    VALID_ADDED_PENSION_TYPES
} from './constants.js';
import { formatValidationErrors, validateHistoricSalaryState } from './state-validation.js';

const DOM_IDS = Object.freeze({
    themeToggle: 'theme-toggle',
    breakdownColumnControls: 'breakdown-column-controls',

    salaryTable: 'salary-table',
    addedTable: 'added-table',
    breakdownTable: 'breakdown-table',

    addSalaryRowButton: 'add-salary-row',
    addAddedRowButton: 'add-added-row',

    totalSalary: 'total-salary',
    totalAdded: 'total-added',
    totalSalaryContributions: 'total-salary-contributions',
    totalSalaryPension: 'total-salary-pension',
    totalAddedPension: 'total-added-pension',
    totalCombined: 'total-combined',

    inflationInfo: 'inflation-info',
    exportButton: 'export-btn',
    importButton: 'import-btn',
    importFile: 'import-file',
    dob: 'dob',
    cpi: 'cpi',

    salaryRowTemplate: 'salary-row',
    addedRowTemplate: 'added-row'
});

/** Values filled in from the calculator state by `data-bind` attributes in the HTML. */
const DOM_BINDINGS = Object.freeze({
    currentYear: 'current-year',
    latestYear: 'latest-year',
    lastYearOfCpi: 'last-year-of-cpi'
});

const DOM_CLASSES = Object.freeze({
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
    spInfo: 'sp-info',
    spInfoExtra: 'sp-info-extra',
    apInfo: 'ap-info',
    apInfoExtra: 'ap-info-extra',

    stickyCol: 'sticky-col',
    stickyYear: 'sticky-year',
    stickyAge: 'sticky-age',
    stickyCpi: 'sticky-cpi',
    stickySalary: 'sticky-salary',

    addedPensionGroup: Object.freeze({
        [ADDED_PENSION_GROUP.TOTAL]: 'ap-total',
        [ADDED_PENSION_GROUP.SELF]: 'ap-self',
        [ADDED_PENSION_GROUP.DEPENDANTS]: 'ap-dependants'
    })
});

const LAST_YEAR_OF_CPI = Math.max(...Object.keys(cpiSeptember).map(Number));

const currencyFormatter = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0
});

/**
 * @param {unknown} value
 * @returns {value is AddedPensionType}
 */
function isAddedPensionType(value) {
    return typeof value === 'string' && VALID_ADDED_PENSION_TYPES.includes(/** @type {AddedPensionType} */ (value));
}

/**
 * @param {unknown} value
 * @returns {value is 'year' | 'month'}
 */
function isAddedPensionPeriod(value) {
    return typeof value === 'string' && VALID_ADDED_PENSION_PERIODS.includes(/** @type {'year' | 'month'} */ (value));
}

/**
 * Moves a year on by one, for a new row added after the last one.
 * The year is capped so it stays within the range of the year inputs.
 * @param {number} year 0 for a row without a valid year.
 * @param {number} currentYear
 * @returns {number}
 */
function bumpYear(year, currentYear) {
    if (year <= 0) return 0;

    const nextYear = year + 1;
    return nextYear < currentYear + 99 ? nextYear : year;
}

/**
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function inputById(id) {
    return /** @type {HTMLInputElement} */ (document.getElementById(id));
}

/**
 * @param {string} tableId
 * @returns {HTMLTableSectionElement}
 */
function tableBody(tableId) {
    return /** @type {HTMLTableSectionElement} */ (document.querySelector(`#${tableId} tbody`));
}

/**
 * @param {ParentNode} row
 * @param {string} className
 * @returns {HTMLInputElement | HTMLSelectElement}
 */
function cellInput(row, className) {
    return /** @type {HTMLInputElement | HTMLSelectElement} */ (row.querySelector(`.${className}`));
}

/**
 * @param {string} templateId
 * @returns {HTMLTableRowElement}
 */
function cloneRowTemplate(templateId) {
    const template = /** @type {HTMLTemplateElement} */ (document.getElementById(templateId));
    return /** @type {HTMLTableRowElement} */ (template.content.cloneNode(true).querySelector('tr'));
}

/**
 * @param {Element} row
 * @returns {SalaryRow}
 */
function readSalaryRow(row) {
    return {
        year: Number(cellInput(row, DOM_CLASSES.year).value) || 0,
        salary: Number(cellInput(row, DOM_CLASSES.salary).value) || 0
    };
}

/**
 * @param {Element} row
 * @returns {AddedRow}
 */
function readAddedRow(row) {
    return {
        year: Number(cellInput(row, DOM_CLASSES.year).value) || 0,
        actuaryVersion: cellInput(row, DOM_CLASSES.actuaryVersion).value,
        type: /** @type {AddedPensionType} */ (cellInput(row, DOM_CLASSES.type).value),
        period: /** @type {'year' | 'month'} */ (cellInput(row, DOM_CLASSES.period).value),
        added: Number(cellInput(row, DOM_CLASSES.added).value) || 0
    };
}

/**
 * @param {string} tableId
 * @returns {Element[]}
 */
function tableRows(tableId) {
    return [...tableBody(tableId).querySelectorAll('tr')];
}

/**
 * @param {Element[]} rows
 * @param {(row: Element) => {year: number}} read
 */
function sortedRowsWithYear(rows, read) {
    return rows
        .map(read)
        .filter(row => row.year > 0)
        .sort((a, b) => a.year - b.year);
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
 * @param {string[]} classes
 * @param {string} content
 * @returns {string}
 */
function cellHtml(classes, content) {
    return `<td class="${classes.join(' ')}">${content}</td>`;
}

/**
 * @param {number} value
 * @returns {string}
 */
function formatCurrency(value) {
    return currencyFormatter.format(value);
}

/**
 * Handlers for the `data-bind` elements in the page header and cards.
 * @type {Record<string, (el: Element, state: {currentYear: number, latestYear: number, lastYearOfCpi: number}) => void>}
 */
const DATA_BINDING_HANDLERS = {
    [DOM_BINDINGS.currentYear]: (el, state) => {
        if (el instanceof HTMLInputElement) {
            if (el.value === '')
                el.value = String(state.currentYear);
            el.max = String(state.currentYear + 99);
        } else {
            el.textContent = String(state.currentYear).slice(-2);
        }
    },

    [DOM_BINDINGS.latestYear]: (el, state) => {
        el.textContent = String(state.latestYear).slice(-2);
    },

    [DOM_BINDINGS.lastYearOfCpi]: (el, state) => {
        el.textContent = String(state.lastYearOfCpi);
    }
};

class HistoricSalaryUI {
    /** @type {number} */
    currentYear;
    /** @type {number} */
    latestYear;
    /** @type {string} */
    storageKey;
    /** @type {CpiCalculator} */
    cpiHelper;
    /** @type {AddedPension} */
    addedPension;
    /** @type {TableEnhancer | null} */
    enhancedBreakdownTable = null;
    /** @type {Record<string, boolean>} */
    breakdownColumnVisibility;

    constructor() {
        this.cpiHelper = new CpiCalculator();
        this.storageKey = new URLSearchParams(window.location.search).get('storageKey') || DEFAULT_STORAGE_KEY;
        this.currentYear = MemberTimeline.getCurrentYear();
        this.latestYear = this.currentYear;

        this.addedPension = new AddedPension();
        this.breakdownColumnVisibility = this.loadBreakdownColumnVisibility();

        this.registerEventListeners();

        this.renderBreakdownHeaders();
        this.renderBreakdownColumnControls();

        this.loadTheme();
        this.loadState();
        this.update();

        this.addTableSortingForAp();
        this.addTableSortingForSalary();

        this.updateDataBindings({
            currentYear: this.currentYear,
            latestYear: this.latestYear,
            lastYearOfCpi: LAST_YEAR_OF_CPI
        });
    }

    /**
     * @param {{currentYear: number, latestYear: number, lastYearOfCpi: number}} state
     */
    updateDataBindings(state) {
        Object.entries(DATA_BINDING_HANDLERS).forEach(([binding, handler]) => {
            document
                .querySelectorAll(`[data-bind="${binding}"]`)
                .forEach(el => handler(el, state));
        });
    }

    registerEventListeners() {
        const addSalaryRowButton = document.getElementById(DOM_IDS.addSalaryRowButton);
        const addAddedRowButton = document.getElementById(DOM_IDS.addAddedRowButton);
        const exportButton = document.getElementById(DOM_IDS.exportButton);
        const importButton = document.getElementById(DOM_IDS.importButton);
        const importFile = inputById(DOM_IDS.importFile);
        const dobInput = inputById(DOM_IDS.dob);
        const cpiInput = inputById(DOM_IDS.cpi);
        const themeToggle = document.getElementById(DOM_IDS.themeToggle);

        addSalaryRowButton?.addEventListener('click', event => this.handleAddSalaryRow(event));
        addAddedRowButton?.addEventListener('click', event => this.handleAddAddedRow(event));

        for (const tableId of [DOM_IDS.salaryTable, DOM_IDS.addedTable]) {
            tableBody(tableId).addEventListener('input', () => this.update());
            tableBody(tableId).addEventListener('click', event => this.handleRemoveRow(event));
        }

        exportButton?.addEventListener('click', () => this.exportState());
        importButton?.addEventListener('click', () => importFile.click());
        importFile.addEventListener('change', event => this.handleImportFile(event));
        dobInput.addEventListener('input', () => this.update());
        cpiInput.addEventListener('input', () => this.update());
        themeToggle?.addEventListener('click', () => this.handleThemeToggle());
    }

    loadTheme() {
        const saved = localStorage.getItem(THEME_KEY);
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const theme = saved ?? (prefersDark ? 'dark' : 'light');

        document.documentElement.setAttribute('data-theme', theme);
    }

    handleThemeToggle() {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';

        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem(THEME_KEY, next);
    }

    /**
     * Reads a chosen JSON file, validates it, and replaces the saved settings with it.
     * @param {Event} event
     */
    handleImportFile(event) {
        const input = /** @type {HTMLInputElement} */ (event.target);
        const file = input.files?.[0];
        if (!file) return;

        const reader = new FileReader();

        reader.onload = () => {
            try {
                const parsedState = JSON.parse(String(reader.result));
                const validation = validateHistoricSalaryState(parsedState);

                if (!validation.valid) {
                    alert(`The imported file is not a valid pension settings backup.\n\n${formatValidationErrors(validation.errors)}`);
                    return;
                }

                localStorage.setItem(this.storageKey, JSON.stringify(parsedState));
                this.loadState();
                this.update();
                alert('Settings imported successfully!');
            } catch (err) {
                alert('Invalid file format. Please upload a valid JSON backup.');
                console.error(err);
            }
        };

        reader.onerror = () => {
            alert('There was an error reading the selected file.');
        };

        reader.readAsText(file);
        input.value = '';
    }

    /** @param {Event} event */
    handleAddSalaryRow(event) {
        event.preventDefault();
        this.addSalaryRow(this.getNextSalaryRowDefaults());
        this.update();
    }

    /** @param {Event} event */
    handleAddAddedRow(event) {
        event.preventDefault();
        this.addAddedRow(this.getNextAddedRowDefaults());
        this.update();
    }

    /** @param {Event} event */
    handleRemoveRow(event) {
        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.classList.contains(DOM_CLASSES.removeRow)) return;

        target.closest('tr')?.remove();
        this.update();
    }

    addTableSortingForAp() {
        new TableEnhancer(DOM_IDS.addedTable, {
            columns: {
                0: { sortable: true, type: 'number' },
                1: { sortable: true, type: 'string' },
                2: { sortable: true, type: 'string' },
                3: { sortable: true, type: 'string' },
                4: { sortable: true, type: 'number' }
            },
            defaultSort: { index: 0, direction: 'asc' }
        });
    }

    addTableSortingForSalary() {
        new TableEnhancer(DOM_IDS.salaryTable, {
            columns: {
                0: { sortable: true, type: 'number' },
                1: { sortable: true, type: 'number' }
            },
            defaultSort: { index: 0, direction: 'asc' }
        });
    }

    /**
     * @param {Partial<SalaryRow>} data
     */
    addSalaryRow(data) {
        const tr = cloneRowTemplate(DOM_IDS.salaryRowTemplate);

        cellInput(tr, DOM_CLASSES.year).value = String(data.year ?? this.currentYear);
        cellInput(tr, DOM_CLASSES.salary).value = String(data.salary ?? 0);

        tableBody(DOM_IDS.salaryTable).appendChild(tr);
    }

    /**
     * @param {Partial<AddedRow>} data
     */
    addAddedRow(data) {
        const tr = cloneRowTemplate(DOM_IDS.addedRowTemplate);

        const type = isAddedPensionType(data.type) ? data.type : ADDED_PENSION_TYPE.DEPENDANTS;
        const period = isAddedPensionPeriod(data.period) ? data.period : ADDED_PENSION_PERIOD.YEAR;

        cellInput(tr, DOM_CLASSES.actuaryVersion).value = data.actuaryVersion || DEFAULT_ACTUARY_VERSION;
        cellInput(tr, DOM_CLASSES.year).value = String(data.year ?? this.currentYear);
        cellInput(tr, DOM_CLASSES.type).value = type;
        cellInput(tr, DOM_CLASSES.period).value = period;
        cellInput(tr, DOM_CLASSES.added).value = String(data.added ?? 0);

        tableBody(DOM_IDS.addedTable).appendChild(tr);
    }

    /**
     * The salary rows on the page, sorted by year. Rows without a year are ignored.
     * @returns {SalaryRow[]}
     */
    readSalaryRows() {
        return sortedRowsWithYear(tableRows(DOM_IDS.salaryTable), readSalaryRow);
    }

    /**
     * The added pension rows on the page, sorted by year. Rows without a year are ignored.
     * @returns {AddedRow[]}
     */
    readAddedRows() {
        return sortedRowsWithYear(tableRows(DOM_IDS.addedTable), readAddedRow);
    }

    /**
     * Values for a new salary row: the last row's salary, one year on.
     * @returns {SalaryRow}
     */
    getNextSalaryRowDefaults() {
        const last = sortedRowsWithYear(tableRows(DOM_IDS.salaryTable), row => {
            const salaryRow = readSalaryRow(row);
            return { year: bumpYear(salaryRow.year, this.currentYear), salary: salaryRow.salary };
        }).at(-1);

        return last ?? { year: this.currentYear, salary: DEFAULT_SALARY };
    }

    /**
     * Values for a new added pension row: the last row's settings, one year on.
     * @returns {AddedRow}
     */
    getNextAddedRowDefaults() {
        const last = sortedRowsWithYear(tableRows(DOM_IDS.addedTable), row => {
            const addedRow = readAddedRow(row);
            return { ...addedRow, year: bumpYear(addedRow.year, this.currentYear) };
        }).at(-1);

        return last ?? {
            year: this.currentYear,
            added: DEFAULT_ADDED,
            actuaryVersion: DEFAULT_ACTUARY_VERSION,
            period: ADDED_PENSION_PERIOD.YEAR,
            type: ADDED_PENSION_TYPE.SELF
        };
    }

    /**
     * @returns {Settings}
     */
    getSettings() {
        const dobInput = inputById(DOM_IDS.dob);
        const cpiInput = inputById(DOM_IDS.cpi);

        return {
            dob: this.parseDob(dobInput.value),
            cpi: Number(cpiInput.value) || 0
        };
    }

    /**
     * @param {string} value
     * @returns {Temporal.PlainDate}
     */
    parseDob(value) {
        try {
            return Temporal.PlainDate.from(value || DEFAULT_DOB);
        } catch {
            return Temporal.PlainDate.from(DEFAULT_DOB);
        }
    }

    /**
     * Salary pension for the year: what was paid in, the pension earned, and the
     * employee's out-of-pocket cost.
     * @param {SalaryRow | undefined} salaryRow
     * @param {{ year: number }} schemeStartDate
     * @returns {SalaryPensionSummary}
     */
    getYearlySpSummary(salaryRow, schemeStartDate) {
        const input = salaryRow ? salaryRow.salary : 0;
        const unadjusted = salaryRow ? input * CONTRIBUTION_RATE : 0;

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
    getYearlyApSummaries(addedRowsForYear, dob, schemeStartDate) {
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
                row.actuaryVersion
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
     * Works out every year's figures and totals, then renders the page and saves the state.
     */
    update() {
        const settings = this.getSettings();
        const salaryRows = this.readSalaryRows();
        const addedRows = this.readAddedRows();

        const salaryByYear = new Map(salaryRows.map(row => [row.year, row]));
        const addedByYear = Map.groupBy(addedRows, row => row.year);

        const allYears = [...new Set([...salaryByYear.keys(), ...addedByYear.keys()])]
            .sort((a, b) => a - b);

        this.latestYear = allYears.at(-1) ?? this.currentYear;
        this.cpiHelper.addFutureYearsToCpiData({ endYear: this.latestYear, fallbackCpiRate: settings.cpi });

        let totalSalaryPension = 0;
        let totalAddedPension = 0;

        /** @type {BreakdownYear[]} */
        const breakdownYears = allYears.map(year => {
            const { schemeStartDate } = MemberTimeline.getSchemeDatesForYear(year);
            const age = MemberTimeline.getMemberAgeAtDate(settings.dob, schemeStartDate);

            const sp = this.getYearlySpSummary(salaryByYear.get(year), schemeStartDate);
            const apByGroup = this.getYearlyApSummaries(addedByYear.get(year) ?? [], settings.dob, schemeStartDate);
            const apTotal = apByGroup[ADDED_PENSION_GROUP.TOTAL];

            totalSalaryPension += sp.adjustedToPresent;
            totalAddedPension += apTotal.adjustedToPresent;

            return {
                year,
                age,
                sp,
                ap: apTotal,
                apByGroup,
                totalAdjustedToPresent: sp.adjustedToPresent + apTotal.adjustedToPresent
            };
        });

        this.renderSummaryCards({
            totalSalary: sumBy(breakdownYears, row => row.sp.input),
            totalSalaryContributions: sumBy(breakdownYears, row => row.sp.outOfPocketCost),
            totalAdded: sumBy(breakdownYears, row => row.ap.input),
            salaryPension: totalSalaryPension,
            addedPension: totalAddedPension
        });

        this.renderBreakdown(breakdownYears);
        this.saveState(salaryRows, addedRows, settings);
    }

    /**
     * @param {{totalSalary: number, totalSalaryContributions: number, totalAdded: number, salaryPension: number, addedPension: number}} totals
     */
    renderSummaryCards(totals) {
        setText(DOM_IDS.totalSalary, formatCurrency(totals.totalSalary));
        setText(DOM_IDS.totalSalaryContributions, formatCurrency(totals.totalSalaryContributions));
        setText(DOM_IDS.totalAdded, formatCurrency(totals.totalAdded));
        setText(DOM_IDS.totalSalaryPension, formatCurrency(totals.salaryPension));
        setText(DOM_IDS.totalAddedPension, formatCurrency(totals.addedPension));
        setText(DOM_IDS.totalCombined, formatCurrency(totals.salaryPension + totals.addedPension));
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
     * @returns {{ summary: PensionSummary, ledger: LedgerRow, closingAdjustedToPresent: number }}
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

    /**
     * @param {BreakdownYear[]} rows
     */
    renderBreakdown(rows) {
        const breakdownBody = tableBody(DOM_IDS.breakdownTable);
        breakdownBody.innerHTML = '';

        let cumulativePensionAdjustedToPresentYear = 0;
        let closingSpAdjustedToPresentYear = 0;
        let currentSp = 0;

        const apLedgers = createAddedPensionLedgers();

        for (const row of rows) {
            const cpi = this.cpiHelper.getSingleYearCpi(row.year);

            cumulativePensionAdjustedToPresentYear += row.totalAdjustedToPresent;
            closingSpAdjustedToPresentYear += row.sp.adjustedToPresent;

            const spLedger = this.calculateLedgerRow(row.year, currentSp, row.sp.unadjusted);
            currentSp = spLedger.closing;

            const apTotal = this.advanceAddedPensionLedger(row, apLedgers[ADDED_PENSION_GROUP.TOTAL], ADDED_PENSION_GROUP.TOTAL);
            const apSelf = this.advanceAddedPensionLedger(row, apLedgers[ADDED_PENSION_GROUP.SELF], ADDED_PENSION_GROUP.SELF);
            const apDependants = this.advanceAddedPensionLedger(row, apLedgers[ADDED_PENSION_GROUP.DEPENDANTS], ADDED_PENSION_GROUP.DEPENDANTS);

            const cells = [
                ...this.renderInfoCells(row, cpi),
                ...this.renderSpCells(row, spLedger, closingSpAdjustedToPresentYear),
                ...this.renderApLedgerCells(apTotal, ADDED_PENSION_GROUP.TOTAL),
                cellHtml([DOM_CLASSES.apInfoExtra, DOM_CLASSES.groupStart], formatCurrency(row.ap.adjustedToPresent)),
                cellHtml([DOM_CLASSES.apInfoExtra], formatCurrency(apTotal.closingAdjustedToPresent)),
                ...this.renderApLedgerCells(apSelf, ADDED_PENSION_GROUP.SELF),
                ...this.renderApLedgerCells(apDependants, ADDED_PENSION_GROUP.DEPENDANTS),
                cellHtml([DOM_CLASSES.info, DOM_CLASSES.groupStart], formatCurrency(row.totalAdjustedToPresent)),
                cellHtml([DOM_CLASSES.info], formatCurrency(cumulativePensionAdjustedToPresentYear))
            ];

            const tr = document.createElement('tr');
            tr.innerHTML = cells.join('');
            breakdownBody.appendChild(tr);
        }

        this.enhanceBreakdownTable();
        this.applyBreakdownColumnVisibility();
        this.enhancedBreakdownTable?.refresh();
    }

    /**
     * @param {BreakdownYear} row
     * @param {number} cpi
     * @returns {string[]}
     */
    renderInfoCells(row, cpi) {
        const startYearLastTwo = `${row.year}`.slice(-2);
        const endYearLastTwo = `${row.year + 1}`.slice(-2);

        return [
            cellHtml([DOM_CLASSES.info, DOM_CLASSES.groupStart, DOM_CLASSES.stickyCol, DOM_CLASSES.stickyYear], `${startYearLastTwo}/${endYearLastTwo}`),
            cellHtml([DOM_CLASSES.info, DOM_CLASSES.stickyCol, DOM_CLASSES.stickyAge], `${row.age}`),
            cellHtml([DOM_CLASSES.info, DOM_CLASSES.stickyCol, DOM_CLASSES.stickySalary], formatCurrency(row.sp.input)),
            cellHtml([DOM_CLASSES.info, DOM_CLASSES.stickyCol, DOM_CLASSES.stickyCpi], cpi.toFixed(1))
        ];
    }

    /**
     * @param {BreakdownYear} row
     * @param {LedgerRow} spLedger
     * @param {number} closingSpAdjustedToPresentYear
     * @returns {string[]}
     */
    renderSpCells(row, spLedger, closingSpAdjustedToPresentYear) {
        return [
            cellHtml([DOM_CLASSES.spInfo, DOM_CLASSES.groupStart], formatCurrency(spLedger.opening)),
            cellHtml([DOM_CLASSES.spInfo], formatCurrency(row.sp.unadjusted)),
            cellHtml([DOM_CLASSES.spInfo], formatCurrency(spLedger.inflationChange)),
            cellHtml([DOM_CLASSES.spInfo], formatCurrency(spLedger.closing)),
            cellHtml([DOM_CLASSES.spInfoExtra, DOM_CLASSES.groupStart], formatCurrency(row.sp.adjustedToPresent)),
            cellHtml([DOM_CLASSES.spInfoExtra], formatCurrency(closingSpAdjustedToPresentYear))
        ];
    }

    /**
     * @param {{ summary: PensionSummary, ledger: LedgerRow }} apLedgerResult
     * @param {AddedPensionGroup} group
     * @returns {string[]}
     */
    renderApLedgerCells({ summary, ledger }, group) {
        const groupClass = DOM_CLASSES.addedPensionGroup[group];

        return [
            cellHtml([DOM_CLASSES.apInfo, groupClass, DOM_CLASSES.groupStart], formatCurrency(ledger.opening)),
            cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(summary.input)),
            cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(summary.unadjusted)),
            cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(ledger.inflationChange)),
            cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(ledger.closing))
        ];
    }

    enhanceBreakdownTable() {
        if (this.enhancedBreakdownTable) return;

        this.enhancedBreakdownTable = new TableEnhancer(DOM_IDS.breakdownTable, {
            searchable: true,
            searchPlaceholder: 'Search years, age...',
            rowHover: true,
            columns: this.getBreakdownSortableColumns(),
            defaultSort: {
                index: 0,
                direction: 'asc'
            }
        });
    }

    /**
     * Every breakdown column is sortable numerically, keyed by its column index.
     * @returns {Record<number, { sortable: boolean, type: 'number' }>}
     */
    getBreakdownSortableColumns() {
        return Object.fromEntries(
            BREAKDOWN_COLUMNS.map((_, index) => [index, { sortable: true, type: 'number' }])
        );
    }

    /**
     * @returns {Record<string, boolean>} Saved visibility per column group. Groups default to visible.
     */
    loadBreakdownColumnVisibility() {
        const defaultVisibility = Object.fromEntries(
            Object.keys(BREAKDOWN_COLUMN_GROUPS).map(group => [group, true])
        );

        const saved = localStorage.getItem(BREAKDOWN_COLUMN_VISIBILITY_KEY);
        if (!saved) return defaultVisibility;

        try {
            return { ...defaultVisibility, ...JSON.parse(saved) };
        } catch (error) {
            console.warn('Failed to load breakdown column visibility', error);
            return defaultVisibility;
        }
    }

    saveBreakdownColumnVisibility() {
        localStorage.setItem(BREAKDOWN_COLUMN_VISIBILITY_KEY, JSON.stringify(this.breakdownColumnVisibility));
    }

    /**
     * @param {string} groupKey
     * @returns {boolean}
     */
    isGroupVisible(groupKey) {
        return this.breakdownColumnVisibility[groupKey] !== false;
    }

    renderBreakdownHeaders() {
        const headerRow = document.querySelector(`#${DOM_IDS.breakdownTable} thead tr`);
        if (!headerRow) return;

        headerRow.innerHTML = '';
        for (const column of BREAKDOWN_COLUMNS) {
            const th = document.createElement('th');
            th.innerHTML = column.headerHtml;
            th.classList.add(column.group);

            if (BREAKDOWN_COLUMN_GROUPS[column.group]?.sticky)
                th.classList.add(DOM_CLASSES.stickyCol, `sticky-${column.key}`);

            headerRow.appendChild(th);
        }
    }

    renderBreakdownColumnControls() {
        const controls = document.getElementById(DOM_IDS.breakdownColumnControls);
        if (!controls) return;

        controls.innerHTML = '';

        for (const [groupKey, group] of Object.entries(BREAKDOWN_COLUMN_GROUPS)) {
            const label = document.createElement('label');
            label.className = DOM_CLASSES.columnToggle;

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = this.isGroupVisible(groupKey);
            input.dataset.columnGroup = groupKey;
            input.addEventListener('change', () => this.setColumnGroupVisibility(groupKey, input.checked));

            label.append(input, document.createTextNode(group.label));
            controls.appendChild(label);
        }
    }

    /**
     * @param {string} groupKey
     * @param {boolean} visible
     */
    setColumnGroupVisibility(groupKey, visible) {
        this.breakdownColumnVisibility[groupKey] = visible;
        this.saveBreakdownColumnVisibility();

        if (!visible && this.enhancedBreakdownTable) {
            this.enhancedBreakdownTable.removeSortForColumns(this.getColumnIndexesForGroup(groupKey));
        }

        this.applyBreakdownColumnVisibility();
        this.enhancedBreakdownTable?.refresh();
    }

    /**
     * @param {string} groupKey
     * @returns {number[]} Table column indexes belonging to the group.
     */
    getColumnIndexesForGroup(groupKey) {
        return BREAKDOWN_COLUMNS.flatMap((column, index) => column.group === groupKey ? [index] : []);
    }

    applyBreakdownColumnVisibility() {
        const table = document.getElementById(DOM_IDS.breakdownTable);
        if (!table) return;

        BREAKDOWN_COLUMNS.forEach((column, index) => {
            const hidden = !this.isGroupVisible(column.group);

            table.querySelectorAll('tr').forEach(row => {
                const cell = /** @type {HTMLElement | undefined} */ (row.children[index]);
                if (cell) cell.hidden = hidden;
            });
        });

        this.updateVisibleGroupStarts();
    }

    /**
     * Marks the first visible column of each group, so groups keep their left border when columns are hidden.
     */
    updateVisibleGroupStarts() {
        const table = document.getElementById(DOM_IDS.breakdownTable);
        if (!table) return;

        for (const groupKey of Object.keys(BREAKDOWN_COLUMN_GROUPS)) {
            const firstVisibleIndex = BREAKDOWN_COLUMNS.findIndex((column, index) => {
                const header = /** @type {HTMLElement | undefined} */ (table.tHead?.rows[0]?.children[index]);
                return column.group === groupKey && header !== undefined && !header.hidden;
            });

            if (firstVisibleIndex === -1) continue;

            table.querySelectorAll('tr').forEach(row => {
                const cell = /** @type {HTMLElement | undefined} */ (row.children[firstVisibleIndex]);
                if (cell && !cell.hidden) cell.classList.add(DOM_CLASSES.groupStart);
            });
        }
    }

    /**
     * Builds the settings object that is saved and exported.
     * @param {SalaryRow[]} salaryRows
     * @param {AddedRow[]} addedRows
     * @param {Settings} settings
     */
    saveState(salaryRows, addedRows, settings) {
        /** @type {HistoricSalaryState} */
        const state = {
            version: STATE_VERSION,
            salaryRows,
            addedRows,
            settings: {
                dob: settings.dob.toString(),
                cpi: settings.cpi
            }
        };

        const validation = validateHistoricSalaryState(state);

        if (!validation.valid) {
            console.error('Refusing to save invalid historic salary state', validation.errors);
            return;
        }

        try {
            localStorage.setItem(this.storageKey, JSON.stringify(state));
        } catch (error) {
            console.error('Failed to save historic salary state', error);
        }
    }

    /**
     * Restores the saved settings into the form. Does nothing when nothing is saved.
     */
    loadState() {
        const saved = localStorage.getItem(this.storageKey);
        if (!saved) return;

        try {
            const parsed = JSON.parse(saved);
            const validation = validateHistoricSalaryState(parsed);

            if (!validation.valid) {
                console.warn('Invalid saved historic salary state', validation.errors);
                alert(`Your saved settings appear to be invalid and could not be loaded.\n\n${formatValidationErrors(validation.errors)}`);
                return;
            }

            const state = /** @type {HistoricSalaryState} */ (parsed);

            const dobInput = inputById(DOM_IDS.dob);
            dobInput.value = state.settings.dob ?? dobInput.value;

            const cpiInput = inputById(DOM_IDS.cpi);
            cpiInput.value = String(state.settings.cpi ?? Number(cpiInput.value));

            tableBody(DOM_IDS.salaryTable).innerHTML = '';
            state.salaryRows.forEach(row => this.addSalaryRow(row));

            tableBody(DOM_IDS.addedTable).innerHTML = '';
            state.addedRows.forEach(row => this.addAddedRow(row));
        } catch (error) {
            console.warn('Failed to load historic salary state', error);
            alert('Your saved settings could not be loaded because they are not valid JSON.');
        }
    }

    /**
     * Downloads the saved settings as a pretty-printed JSON file.
     */
    exportState() {
        const saved = localStorage.getItem(this.storageKey);

        if (!saved) {
            alert('No settings found to export.');
            return;
        }

        try {
            const state = JSON.parse(saved);
            const validation = validateHistoricSalaryState(state);

            if (!validation.valid) {
                alert(`Your saved settings appear to be invalid and cannot be exported.\n\n${formatValidationErrors(validation.errors)}`);
                return;
            }

            const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);

            const a = document.createElement('a');
            a.href = url;
            a.download = `pension-settings-${new Date().toISOString().split('T')[0]}.json`;

            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Failed to export state', error);
            alert('There was an error generating the export file.');
        }
    }
}

/**
 * @param {string} id
 * @param {string} text
 */
function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

/**
 * @template T
 * @param {T[]} items
 * @param {(item: T) => number} select
 * @returns {number}
 */
function sumBy(items, select) {
    return items.reduce((sum, item) => sum + select(item), 0);
}

new HistoricSalaryUI();
