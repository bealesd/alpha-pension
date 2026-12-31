/**
 * Controller for the historic salary calculator page. Reads the salary and added pension
 * tables, asks the calculator for the figures, and renders the results.
 * @import { AddedPensionType, AddedRow, SalaryRow, Settings } from './types.js'
 */
import { cpiSeptember } from '../../data/inflation/cpi-september.js';
import { ALPHA_NORMAL_PENSION_AGE, MAX_CONTRIBUTION_AGE, MemberTimeline } from '../../scripts/member-timeline.js';
import TableEnhancer from '../../scripts/table-enhancer.js';
import {
    ADDED_PENSION_PERIOD,
    ADDED_PENSION_TYPE,
    DEFAULT_ACTUARY_VERSION,
    DEFAULT_ADDED,
    DEFAULT_DOB,
    DEFAULT_SALARY,
    DEFAULT_STORAGE_KEY,
    SALARY_PENSION_ACCRUAL_RATE,
    THEME_KEY
} from './constants.js';
import { BreakdownTable } from './breakdown-table.js';
import { DOM_CLASSES, DOM_IDS, cellInput, cloneRowTemplate, formatCurrency, inputById, setText, tableBody } from './dom.js';
import { calculateAutoFillRows, getFirstFutureSchemeYear, HistoricSalaryCalculator, isAddedPensionPeriod, isAddedPensionType } from './historic-salary-calculator.js';
import * as storage from './historic-salary-storage.js';
import { dismissToast, showToast, updateFieldError } from '../../scripts/toast.js';
import { FORECASTER_DATA_SOURCES, getAddedPensionSources, recommendedActuaryVersion } from './data-sources.js';

/** Values filled in from the calculator state by `data-bind` attributes in the HTML. */
const DOM_BINDINGS = Object.freeze({
    currentYear: 'current-year',
    latestYear: 'latest-year',
    lastYearOfCpi: 'last-year-of-cpi'
});

const LAST_YEAR_OF_CPI = Math.max(...Object.keys(cpiSeptember).map(Number));
const SAVE_ERROR_TOAST = 'Settings could not be saved. Check the fields or browser storage.';
const SAVE_ERROR_TOAST_ID = 'settings-save-error';
const HISTORY_LIMIT = 25;
const HISTORY_DEBOUNCE_MS = 500;
const HISTORY_TOAST_ID = 'history';
const factorDateFormatter = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC'
});

/** @typedef {{state: string, label: string, focusTarget?: string}} HistoryEntry */

/**
 * @typedef {{currentYear: number, latestYear: number, lastYearOfCpi: number}} DataBindingState
 */

/**
 * Handlers for the `data-bind` elements in the page header and cards.
 * @type {Record<string, (el: Element, state: DataBindingState) => void>}
 */
const DATA_BINDING_HANDLERS = {
    [DOM_BINDINGS.currentYear]: (el, state) => {
        if (el instanceof HTMLInputElement) {
            if (el.value === '')
                el.value = String(state.currentYear);
        } else {
            el.textContent = String(state.currentYear);
        }
    },

    [DOM_BINDINGS.latestYear]: (el, state) => {
        el.textContent = String(state.latestYear).slice(-2);
    },

    [DOM_BINDINGS.lastYearOfCpi]: (el, state) => {
        el.textContent = String(state.lastYearOfCpi);
    }
};

/**
 * Moves a year on by one, for a new row added after the last one.
 * The year is capped so it stays within the range of the year inputs.
 * @param {number} year 0 for a row without a valid year.
 * @param {number} maxYear
 * @returns {number}
 */
function bumpYear(year, maxYear) {
    if (year <= 0) return 0;

    const nextYear = year + 1;
    return Math.min(nextYear, maxYear);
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
        period: /** @type {import('./types.js').AddedPensionPeriod} */ (cellInput(row, DOM_CLASSES.period).value),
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
 * Reads each row, drops rows without a year, and sorts the rest by year.
 * @template {{ year: number }} T
 * @param {Element[]} rows
 * @param {(row: Element) => T} read
 * @returns {T[]}
 */
function sortedRowsWithYear(rows, read) {
    return rows
        .map(read)
        .filter(row => row.year > 0)
        .sort((a, b) => a.year - b.year);
}

/**
 * @param {{totalSalary: number, totalSalaryContributions: number, totalAdded: number, salaryPension: number, addedPension: number}} totals
 */
function renderSummaryCards(totals) {
    setText(DOM_IDS.totalSalary, formatCurrency(totals.totalSalary));
    setText(DOM_IDS.totalSalaryContributions, formatCurrency(totals.totalSalaryContributions));
    setText(DOM_IDS.totalAdded, formatCurrency(totals.totalAdded));
    setText(DOM_IDS.totalSalaryPension, formatCurrency(totals.salaryPension));
    setText(DOM_IDS.totalAddedPension, formatCurrency(totals.addedPension));
    setText(DOM_IDS.totalCombined, formatCurrency(totals.salaryPension + totals.addedPension));
}

class HistoricSalaryUI {
    /** @type {number} */
    currentYear;
    /** @type {number} */
    latestYear;
    /** @type {string} */
    storageKey;
    /** @type {HistoricSalaryCalculator} */
    calculator;
    /** @type {BreakdownTable} */
    breakdownTable;
    /** @type {HistoryEntry[]} */
    undoStack = [];
    /** @type {HistoryEntry[]} */
    redoStack = [];
    /** @type {HistoryEntry | null} */
    historySnapshot = null;
    /** @type {number | undefined} */
    historyTimer;
    /** @type {string} */
    pendingHistoryLabel = 'Change';
    /** @type {string | undefined} */
    pendingHistoryFocusTarget;
    /** @type {HTMLInputElement | null} */
    historyFlashElement = null;
    /** @type {number | undefined} */
    historyFlashTimer;
    /** @type {'salary' | 'added'} */
    autoFillTable = 'salary';

    constructor() {
        this.storageKey = new URLSearchParams(window.location.search).get('storageKey') || DEFAULT_STORAGE_KEY;
        this.currentYear = MemberTimeline.getCurrentYear();
        this.latestYear = this.currentYear;

        this.calculator = new HistoricSalaryCalculator(this.currentYear);
        this.breakdownTable = new BreakdownTable(this.currentYear);

        this.registerEventListeners();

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
        this.updateAssumptionCallout();
        this.historySnapshot = { state: this.serializeState(), label: 'Initial state' };
        this.updateHistoryButtons();
    }

    /**
     * @param {DataBindingState} state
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
        const undoButton = document.getElementById(DOM_IDS.undoButton);
        const redoButton = document.getElementById(DOM_IDS.redoButton);
        const importFile = inputById(DOM_IDS.importFile);
        const dobInput = inputById(DOM_IDS.dob);
        const cpiInput = inputById(DOM_IDS.cpi);
        const themeToggle = document.getElementById(DOM_IDS.themeToggle);
        const autoSelectActuary = inputById(DOM_IDS.autoSelectActuary);

        autoSelectActuary.addEventListener('change', () => {
            if (autoSelectActuary.checked) {
                tableRows(DOM_IDS.addedTable).forEach(row => this.recommendActuaryForRow(row));
            }
            this.update();
            this.scheduleHistory('Auto-select actuary version', true);
        });

        addSalaryRowButton?.addEventListener('click', event => this.handleAddSalaryRow(event));
        addAddedRowButton?.addEventListener('click', event => this.handleAddAddedRow(event));
        document.getElementById('autofill-salary')?.addEventListener('click', () => this.openAutoFill('salary'));
        document.getElementById('autofill-added')?.addEventListener('click', () => this.openAutoFill('added'));
        document.getElementById('autofill-cancel')?.addEventListener('click', () => this.autoFillDialog().close());
        const autoFillForm = /** @type {HTMLFormElement} */ (document.getElementById('autofill-form'));
        autoFillForm.addEventListener('input', () => this.updateAutoFill());
        autoFillForm.addEventListener('change', () => this.updateAutoFill());
        autoFillForm.addEventListener('submit', event => this.generateAutoFill(event));

        for (const tableId of [DOM_IDS.salaryTable, DOM_IDS.addedTable]) {
            tableBody(tableId).addEventListener('input', event => {
                if (event.target instanceof HTMLInputElement) {
                    if (event.target.hasAttribute('data-step')) event.target.step = '1';
                    updateFieldError(event.target);
                    if (tableId === DOM_IDS.addedTable && event.target.classList.contains(DOM_CLASSES.year) && autoSelectActuary.checked) {
                        const row = event.target.closest('tr');
                        if (row) this.recommendActuaryForRow(row);
                    }
                }
                if (tableId === DOM_IDS.addedTable && event.target instanceof HTMLSelectElement && event.target.classList.contains(DOM_CLASSES.period)) {
                    const row = event.target.closest('tr');
                    if (row) this.updateAddedPeriod(row, autoSelectActuary.checked);
                }
                this.update();
                this.scheduleHistory(this.getHistoryLabel(event.target), false, this.getHistoryFocusTarget(event.target));
            });
            tableBody(tableId).addEventListener('change', event => {
                if (event.target instanceof HTMLSelectElement) updateFieldError(event.target);
                if (tableId === DOM_IDS.addedTable && event.target instanceof HTMLSelectElement && event.target.classList.contains(DOM_CLASSES.actuaryVersion)) {
                    const row = event.target.closest('tr');
                    const recommended = row && recommendedActuaryVersion(Number(cellInput(row, DOM_CLASSES.year).value), cellInput(row, DOM_CLASSES.period).value);
                    if (recommended && event.target.value !== recommended) autoSelectActuary.checked = false;
                }
                if (event.target instanceof HTMLSelectElement && event.target.classList.contains(DOM_CLASSES.type)) {
                    this.updateAddedTypeLabel(event.target);
                }
                if (tableId === DOM_IDS.addedTable && event.target instanceof HTMLSelectElement && event.target.classList.contains(DOM_CLASSES.period)) {
                    const row = event.target.closest('tr');
                    if (row) this.updateAddedPeriod(row, autoSelectActuary.checked);
                }
                this.update();
                this.scheduleHistory(this.getHistoryLabel(event.target), false, this.getHistoryFocusTarget(event.target));
            });
            tableBody(tableId).addEventListener('click', event => this.handleRemoveRow(event));
        }

        exportButton?.addEventListener('click', () => this.exportState());
        importButton?.addEventListener('click', () => importFile.click());
        undoButton?.addEventListener('click', () => this.undo());
        redoButton?.addEventListener('click', () => this.redo());
        importFile.addEventListener('change', event => this.handleImportFile(event));
        document.addEventListener('keydown', event => this.handleHistoryShortcut(event));
        document.addEventListener('keydown', event => this.handleAmountStepKey(event));
        document.addEventListener('mousedown', event => this.handleAmountStepperPress(event, true));
        document.addEventListener('mouseup', event => this.handleAmountStepperPress(event, false));
        window.addEventListener('blur', () => this.resetAmountInputSteps());
        document.addEventListener('wheel', event => this.handleAmountWheel(event), { passive: false });

        dobInput.addEventListener('input', () => {
            updateFieldError(dobInput);
            this.update();
            this.updateAssumptionCallout();
            this.scheduleHistory('Date of birth', false, '#dob');
        });
        cpiInput.addEventListener('input', () => {
            updateFieldError(cpiInput);
            this.update();
            this.scheduleHistory('CPI', false, '#cpi');
        });
        window.addEventListener('resize', () => this.updateAddedTypeLabels());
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
     * Reads a chosen JSON file and, if it is a valid backup, replaces the saved settings with it.
     * @param {Event} event
     */
    handleImportFile(event) {
        const input = /** @type {HTMLInputElement} */ (event.target);
        const file = input.files?.[0];
        if (!file) return;

        const reader = new FileReader();

        reader.onload = () => {
            const result = storage.importState(this.storageKey, String(reader.result));

            if (!result.ok) {
                console.warn(result.message);
                showToast('The imported file could not be used.', 'error');
                return;
            }

            this.loadState();
            this.update();
            this.scheduleHistory('Import settings', true);
            showToast('Settings imported successfully!', 'status');
        };

        reader.onerror = () => {
            showToast('There was an error reading the selected file.', 'error');
        };

        reader.readAsText(file);
        input.value = '';
    }

    /** @param {Event} event */
    handleAddSalaryRow(event) {
        event.preventDefault();
        this.addSalaryRow(this.getNextSalaryRowDefaults());
        this.update();
        this.scheduleHistory('Add salary row', true);
    }

    /** @param {Event} event */
    handleAddAddedRow(event) {
        event.preventDefault();
        const defaults = this.getNextAddedRowDefaults();
        this.addAddedRow({ ...defaults, actuaryVersion: recommendedActuaryVersion(defaults.year, defaults.period) ?? defaults.actuaryVersion });
        this.update();
        this.scheduleHistory('Add contribution', true);
    }

    /** @param {Event} event */
    handleRemoveRow(event) {
        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.classList.contains(DOM_CLASSES.removeRow)) return;

        target.closest('tr')?.remove();
        this.update();
        this.scheduleHistory('Delete row', true);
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

    autoFillDialog() {
        return /** @type {HTMLDialogElement} */ (document.getElementById('autofill-dialog'));
    }

    /** @param {'salary' | 'added'} table */
    openAutoFill(table) {
        this.autoFillTable = table;
        const salary = this.readSalaryRows().at(-1);
        const added = this.readAddedRows().at(-1);
        const dob = this.parseDob(inputById(DOM_IDS.dob).value);
        const today = Temporal.Now.plainDateISO();
        const startYear = getFirstFutureSchemeYear(today.year, today.month);
        const endYear = inputById('autofill-end-year');
        endYear.min = String(startYear);
        const maxYear = this.getMaximumContributionYear(dob);
        endYear.max = String(maxYear);
        endYear.value = String(dob.year + ALPHA_NORMAL_PENSION_AGE);
        inputById('autofill-amount').value = String(table === 'salary' ? salary?.salary ?? DEFAULT_SALARY : added?.added ?? DEFAULT_ADDED);
        /** @type {HTMLSelectElement} */ (document.getElementById('autofill-type')).value = added?.type ?? ADDED_PENSION_TYPE.SELF;
        /** @type {HTMLSelectElement} */ (document.getElementById('autofill-period')).value = added?.period ?? ADDED_PENSION_PERIOD.YEAR;
        /** @type {HTMLSelectElement} */ (document.getElementById('autofill-growth')).value = 'cpi';
        inputById('autofill-growth-value').value = '';
        /** @type {HTMLElement} */ (document.getElementById('autofill-added-fields')).hidden = table !== 'added';
        this.updateAutoFill();
        this.autoFillDialog().showModal();
    }

    updateAutoFill() {
        const mode = /** @type {HTMLSelectElement} */ (document.getElementById('autofill-growth')).value;
        const growthInput = inputById('autofill-growth-value');
        const custom = mode === 'percent' || mode === 'amount';
        const selectedPeriod = /** @type {HTMLSelectElement} */ (document.getElementById('autofill-period')).value;
        const period = this.autoFillTable === 'added' && selectedPeriod === 'lump' ? 'lump sum' : this.autoFillTable === 'added' && selectedPeriod === 'month' ? 'month' : 'year';
        /** @type {HTMLElement} */ (document.getElementById('autofill-amount-label')).textContent = `Starting amount (£ per ${period})`;
        /** @type {HTMLElement} */ (document.getElementById('autofill-growth-value-field')).hidden = !custom;
        /** @type {HTMLElement} */ (document.getElementById('autofill-growth-value-label')).textContent = mode === 'percent' ? 'Annual increase (%)' : `Annual increase (£ per ${period})`;
        growthInput.disabled = !custom;
        growthInput.required = custom;
        growthInput.max = mode === 'percent' ? '50' : '';
        const cpiOption = /** @type {HTMLOptionElement} */ (document.querySelector('#autofill-growth option[value="cpi"]'));
        cpiOption.textContent = `CPI assumption (${inputById(DOM_IDS.cpi).value}%)`;
        const form = /** @type {HTMLFormElement} */ (document.getElementById('autofill-form'));
        const button = /** @type {HTMLButtonElement} */ (document.getElementById('autofill-generate'));
        const noMissingYears = inputById('autofill-end-year').checkValidity() && this.autoFillRows().length === 0;
        button.textContent = noMissingYears ? 'No missing years' : 'Generate rows';
        button.disabled = !form.checkValidity() || noMissingYears;
    }

    autoFillRows() {
        const endYear = Number(inputById('autofill-end-year').value);
        const today = Temporal.Now.plainDateISO();
        const startYear = getFirstFutureSchemeYear(today.year, today.month);
        if (!Number.isInteger(endYear) || endYear < startYear || endYear > this.getMaximumContributionYear(this.getSettings().dob)) return [];
        const mode = /** @type {HTMLSelectElement} */ (document.getElementById('autofill-growth')).value;
        const period = /** @type {HTMLSelectElement} */ (document.getElementById('autofill-period')).value;
        const existingYears = this.autoFillTable === 'salary'
            ? this.readSalaryRows().map(row => row.year)
            : this.readAddedRows().filter(row => row.period === period).map(row => row.year);
        return calculateAutoFillRows({
            startYear,
            endYear,
            amount: Number(inputById('autofill-amount').value),
            growth: mode === 'cpi' ? Number(inputById(DOM_IDS.cpi).value) : mode === 'flat' ? 0 : Number(inputById('autofill-growth-value').value),
            growthMode: mode === 'amount' || mode === 'flat' ? 'amount' : 'percent',
            existingYears
        });
    }

    /** @param {Event} event */
    generateAutoFill(event) {
        event.preventDefault();
        const form = /** @type {HTMLFormElement} */ (document.getElementById('autofill-form'));
        if (!form.checkValidity()) return;
        const rows = this.autoFillRows();
        if (rows.length === 0) return;
        const type = /** @type {HTMLSelectElement} */ (document.getElementById('autofill-type')).value;
        const period = /** @type {HTMLSelectElement} */ (document.getElementById('autofill-period')).value;
        for (const row of rows) {
            if (this.autoFillTable === 'salary') this.addSalaryRow({ year: row.year, salary: row.amount });
            else this.addAddedRow({ year: row.year, added: row.amount, type: /** @type {import('./types.js').AddedPensionType} */ (type), period: /** @type {import('./types.js').AddedPensionPeriod} */ (period), actuaryVersion: recommendedActuaryVersion(row.year, period) ?? DEFAULT_ACTUARY_VERSION });
        }
        this.update();
        this.scheduleHistory('Auto-fill future years', true);
        this.autoFillDialog().close();
        const label = this.autoFillTable === 'salary' ? 'salary' : 'added pension';
        const years = rows.length === 1 ? String(rows[0].year) : `${rows[0].year}–${rows[rows.length - 1].year}`;
        showToast({ id: 'autofill', message: `Added ${rows.length} future ${label} ${rows.length === 1 ? 'row' : 'rows'} (${years})`, duration: 4000 });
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

        const actuarySelect = cellInput(tr, DOM_CLASSES.actuaryVersion);
        this.updateActuaryVersionLabels(actuarySelect, period);
        actuarySelect.value = data.actuaryVersion || DEFAULT_ACTUARY_VERSION;
        cellInput(tr, DOM_CLASSES.year).value = String(data.year ?? this.currentYear);
        const typeSelect = cellInput(tr, DOM_CLASSES.type);
        typeSelect.value = type;
        this.updateAddedTypeLabel(typeSelect);
        cellInput(tr, DOM_CLASSES.period).value = period;
        cellInput(tr, DOM_CLASSES.added).value = String(data.added ?? 0);

        tableBody(DOM_IDS.addedTable).appendChild(tr);
    }

    /** @param {HTMLInputElement | HTMLSelectElement} actuarySelect @param {string} period */
    updateActuaryVersionLabels(actuarySelect, period) {
        if (actuarySelect instanceof HTMLSelectElement) {
            for (const option of actuarySelect.options) {
                const source = getAddedPensionSources(option.value, period)[0];
                if (source?.effectiveFrom) {
                    option.textContent = factorDateFormatter.format(new Date(`${source.effectiveFrom}T00:00:00Z`));
                }
            }
        }
    }

    /** @param {Element} row @param {boolean} recommend */
    updateAddedPeriod(row, recommend) {
        this.updateActuaryVersionLabels(cellInput(row, DOM_CLASSES.actuaryVersion), cellInput(row, DOM_CLASSES.period).value);
        if (recommend) this.recommendActuaryForRow(row);
    }

    /** @param {Element} row */
    recommendActuaryForRow(row) {
        const recommended = recommendedActuaryVersion(Number(cellInput(row, DOM_CLASSES.year).value), cellInput(row, DOM_CLASSES.period).value);
        if (recommended) cellInput(row, DOM_CLASSES.actuaryVersion).value = recommended;
    }

    updateAddedTypeLabels() {
        tableBody(DOM_IDS.addedTable).querySelectorAll('select.type').forEach(select => {
            this.updateAddedTypeLabel(/** @type {HTMLSelectElement} */ (select));
        });
    }

    /** @param {HTMLSelectElement} select */
    updateAddedTypeLabel(select) {
        const compact = window.matchMedia('(max-width: 570px)').matches;
        select.querySelectorAll('option').forEach(option => {
            option.textContent = option.value === ADDED_PENSION_TYPE.DEPENDANTS && compact
                ? 'Dep.'
                : option.value === ADDED_PENSION_TYPE.DEPENDANTS ? 'Dependants' : 'Self';
        });

        const selectedLabel = select.value === ADDED_PENSION_TYPE.DEPENDANTS ? 'Dependants' : 'Self';
        select.title = selectedLabel;
        select.setAttribute('aria-label', `Contribution type: ${selectedLabel}`);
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
        const maxYear = this.getMaximumContributionYear(this.getSettings().dob);
        const last = sortedRowsWithYear(tableRows(DOM_IDS.salaryTable), row => {
            const salaryRow = readSalaryRow(row);
            return { year: bumpYear(salaryRow.year, maxYear), salary: salaryRow.salary };
        }).at(-1);

        return last ?? { year: Math.min(this.currentYear, maxYear), salary: DEFAULT_SALARY };
    }

    /**
     * Values for a new added pension row: the last row's settings, one year on.
     * @returns {AddedRow}
     */
    getNextAddedRowDefaults() {
        const maxYear = this.getMaximumContributionYear(this.getSettings().dob);
        const last = sortedRowsWithYear(tableRows(DOM_IDS.addedTable), row => {
            const addedRow = readAddedRow(row);
            return { ...addedRow, year: bumpYear(addedRow.year, maxYear) };
        }).at(-1);

        return last ?? {
            year: Math.min(this.currentYear, maxYear),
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

    /** @param {Temporal.PlainDate} dob */
    getMaximumContributionYear(dob) {
        return Math.min(this.currentYear + 99, 2200, MemberTimeline.getLastSchemeYearAtAge(dob, MAX_CONTRIBUTION_AGE));
    }

    /** @param {number} maxYear */
    updateContributionYearLimits(maxYear) {
        for (const tableId of [DOM_IDS.salaryTable, DOM_IDS.addedTable]) {
            for (const row of tableRows(tableId)) {
                const year = /** @type {HTMLInputElement} */ (cellInput(row, DOM_CLASSES.year));
                year.max = String(maxYear);
                if (year.validity.rangeOverflow || year.parentElement?.querySelector('.field-error')) updateFieldError(year);
            }
        }
    }

    updateAssumptionCallout() {
        const dob = this.parseDob(inputById(DOM_IDS.dob).value);
        const currentAge = MemberTimeline.getMemberAgeAtDate(dob, Temporal.Now.plainDateISO());

        setText('scheme-accrual-rate', `${(SALARY_PENSION_ACCRUAL_RATE * 100).toFixed(2)}%`);
        setText('normal-pension-age', String(ALPHA_NORMAL_PENSION_AGE));
        setText('years-until-npa', String(Math.max(0, ALPHA_NORMAL_PENSION_AGE - currentAge)));
    }

    /** @param {AddedRow[]} addedRows */
    renderDataSources(addedRows) {
        const list = document.getElementById('data-sources-list');
        if (!list) return;

        const factorSources = [...new Set(addedRows.flatMap(row => getAddedPensionSources(row.actuaryVersion, row.period)))];
        const sources = [...FORECASTER_DATA_SOURCES.common, ...factorSources];

        list.replaceChildren();
        for (const source of sources) {
            const item = document.createElement('li');
            const description = document.createElement('span');
            const effectiveDate = source.effectiveFrom ? ` Effective from: ${source.effectiveFrom}.` : '';
            const selfFactorBasis = 'selfFactorBasis' in source && source.selfFactorBasis === 'male'
                ? ' Self uses male factors for all users; female factors are not used.'
                : 'selfFactorBasis' in source && source.selfFactorBasis === 'unisex'
                    ? ' Self uses unisex factors.'
                    : '';
            description.textContent = `${source.publisher}: ${source.publication}. ${source.reference}. Data vintage: ${source.vintage}.${effectiveDate}${selfFactorBasis}`;
            item.appendChild(description);

            if (source.sourceUrl) {
                const link = document.createElement('a');
                link.href = source.sourceUrl;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.textContent = ' Source';
                item.appendChild(link);
            }

            list.appendChild(item);
        }
    }

    /**
     * Works out the breakdown and totals, then renders them and saves the state.
     */
    update() {
        const settings = this.getSettings();
        const salaryRows = this.readSalaryRows();
        const addedRows = this.readAddedRows();
        const lumpWarning = /** @type {HTMLElement} */ (document.getElementById('lump-sum-date-warning'));
        lumpWarning.hidden = !addedRows.some(row => row.period === ADDED_PENSION_PERIOD.LUMP);
        const maxYear = this.getMaximumContributionYear(settings.dob);
        this.updateContributionYearLimits(maxYear);
        const hasUnsupportedYears = [...salaryRows, ...addedRows].some(row => row.year > maxYear);
        const unsupportedWarning = /** @type {HTMLElement} */ (document.getElementById('unsupported-contribution-years'));
        unsupportedWarning.hidden = !hasUnsupportedYears;
        const today = Temporal.Now.plainDateISO();
        const hasFutureRows = [...salaryRows, ...addedRows].some(row =>
            row.year > today.year || (row.year === today.year && today.month < 4)
        );
        const futureProjectionWarning = document.getElementById(DOM_IDS.futureProjectionWarning);
        if (futureProjectionWarning) futureProjectionWarning.hidden = !hasFutureRows;

        if (hasUnsupportedYears) {
            for (const id of [DOM_IDS.totalSalary, DOM_IDS.totalSalaryContributions, DOM_IDS.totalAdded, DOM_IDS.totalSalaryPension, DOM_IDS.totalAddedPension, DOM_IDS.totalCombined]) {
                setText(id, 'Unavailable');
            }
            this.breakdownTable.render([]);
        } else {
            const result = this.calculator.calculate({ salaryRows, addedRows, settings });
            this.latestYear = result.latestYear;
            renderSummaryCards(result.totals);
            this.breakdownTable.render(result.rows);
        }
        this.renderDataSources(addedRows);

        const saveResult = storage.saveState(this.storageKey, storage.createState(salaryRows, addedRows, settings, inputById(DOM_IDS.autoSelectActuary).checked));
        if (!saveResult.ok) {
            console.warn(saveResult.message);
            showToast(SAVE_ERROR_TOAST, 'error', SAVE_ERROR_TOAST_ID);
        } else {
            dismissToast(SAVE_ERROR_TOAST_ID);
        }
    }

    serializeState() {
        return JSON.stringify(storage.createState(
            this.readSalaryRows(),
            this.readAddedRows(),
            this.getSettings(),
            inputById(DOM_IDS.autoSelectActuary).checked
        ));
    }

    /** @param {string} label @param {boolean} [immediate] @param {string} [focusTarget] */
    scheduleHistory(label, immediate = false, focusTarget) {
        if (this.historyTimer !== undefined) {
            window.clearTimeout(this.historyTimer);
            this.historyTimer = undefined;
        }
        this.pendingHistoryLabel = label;
        this.pendingHistoryFocusTarget = focusTarget;

        if (immediate) {
            this.commitHistorySnapshot();
            return;
        }

        this.historyTimer = window.setTimeout(() => {
            this.historyTimer = undefined;
            this.commitHistorySnapshot();
        }, HISTORY_DEBOUNCE_MS);
        this.updateHistoryButtons();
    }

    commitHistorySnapshot() {
        if (this.historyTimer !== undefined) {
            window.clearTimeout(this.historyTimer);
            this.historyTimer = undefined;
        }

        const nextSnapshot = this.serializeState();
        if (this.historySnapshot === null) {
            this.historySnapshot = { state: nextSnapshot, label: this.pendingHistoryLabel };
        } else if (nextSnapshot !== this.historySnapshot.state) {
            this.undoStack.push(this.historySnapshot);
            if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
            this.redoStack = [];
            this.historySnapshot = {
                state: nextSnapshot,
                label: this.pendingHistoryLabel,
                focusTarget: this.pendingHistoryFocusTarget
            };
        }
        this.updateHistoryButtons();
    }

    updateHistoryButtons() {
        const undoButton = document.getElementById(DOM_IDS.undoButton);
        const redoButton = document.getElementById(DOM_IDS.redoButton);
        const hasPendingChange = this.historySnapshot !== null && this.serializeState() !== this.historySnapshot.state;

        if (undoButton) undoButton.disabled = this.undoStack.length === 0 && !hasPendingChange;
        if (redoButton) redoButton.disabled = this.redoStack.length === 0 || hasPendingChange;
    }

    undo() {
        this.commitHistorySnapshot();
        const previousSnapshot = this.undoStack.pop();
        if (!previousSnapshot || !this.historySnapshot) return;

        const undoneSnapshot = this.historySnapshot;
        this.redoStack.push(undoneSnapshot);
        if (this.redoStack.length > HISTORY_LIMIT) this.redoStack.shift();
        this.restoreHistorySnapshot(previousSnapshot, `Undid: ${undoneSnapshot.label}`, undoneSnapshot.focusTarget);
    }

    redo() {
        this.commitHistorySnapshot();
        const nextSnapshot = this.redoStack.pop();
        if (!nextSnapshot || !this.historySnapshot) return;

        this.undoStack.push(this.historySnapshot);
        if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
        this.restoreHistorySnapshot(nextSnapshot, `Redid: ${nextSnapshot.label}`, nextSnapshot.focusTarget);
    }

    /** @param {KeyboardEvent} event */
    handleHistoryShortcut(event) {
        if ((!event.ctrlKey && !event.metaKey) || event.altKey) return;

        const key = event.key.toLowerCase();
        const isUndo = key === 'z' && !event.shiftKey;
        const isRedo = (key === 'z' && event.shiftKey)
            || (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey);
        if (!isUndo && !isRedo) return;

        const target = event.target;
        if (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio') return;
        if (target instanceof HTMLTextAreaElement || (target instanceof Element && target.closest('[contenteditable="true"]'))) return;

        const hasPendingChange = this.historySnapshot !== null && this.serializeState() !== this.historySnapshot.state;
        const canUndo = this.undoStack.length > 0 || hasPendingChange;
        const canRedo = this.redoStack.length > 0 && !hasPendingChange;
        if ((isUndo && !canUndo) || (isRedo && !canRedo)) return;

        event.preventDefault();
        if (isUndo) this.undo();
        else this.redo();
    }

    /** @param {HistoryEntry} snapshot @param {string} message @param {string | undefined} focusTarget */
    restoreHistorySnapshot(snapshot, message, focusTarget) {
        this.applyState(JSON.parse(snapshot.state));
        this.update();
        this.historySnapshot = snapshot;
        this.updateHistoryButtons();
        showToast({ id: HISTORY_TOAST_ID, message, duration: 3000, type: 'info' });
        this.flashHistoryInput(focusTarget);
    }

    /** @param {EventTarget | null} target */
    getHistoryLabel(target) {
        if (!(target instanceof Element)) return 'Settings';
        if (target.id === DOM_IDS.dob) return 'Date of birth';
        if (target.id === DOM_IDS.cpi) return 'CPI';
        if (target.classList.contains(DOM_CLASSES.salary)) return 'Salary';
        if (target.classList.contains(DOM_CLASSES.year)) return 'Year';
        if (target.classList.contains(DOM_CLASSES.added)) return 'Added pension';
        if (target.classList.contains(DOM_CLASSES.actuaryVersion)) return 'Actuary version';
        if (target.classList.contains(DOM_CLASSES.type)) return 'Contribution type';
        if (target.classList.contains(DOM_CLASSES.period)) return 'Payment period';
        return 'Settings';
    }

    /** @param {EventTarget | null} target @returns {string | undefined} */
    getHistoryFocusTarget(target) {
        if (!(target instanceof HTMLInputElement)) return undefined;
        if (target.id) return `#${target.id}`;

        const row = target.closest('tr');
        const table = target.closest('table');
        const fieldClass = [...target.classList][0];
        if (!row || !table?.id || !fieldClass) return undefined;

        const rowIndex = [...table.querySelectorAll('tbody tr')].indexOf(row) + 1;
        return `#${table.id} tbody tr:nth-child(${rowIndex}) .${fieldClass}`;
    }

    /** @param {string | undefined} selector */
    flashHistoryInput(selector) {
        if (!selector) return;
        const input = document.querySelector(selector);
        if (!(input instanceof HTMLInputElement)) return;

        if (this.historyFlashTimer !== undefined) window.clearTimeout(this.historyFlashTimer);
        this.historyFlashElement?.classList.remove('history-flash');
        this.historyFlashElement = input;
        input.classList.remove('history-flash');
        void input.offsetWidth;
        input.classList.add('history-flash');
        this.historyFlashTimer = window.setTimeout(() => {
            input.classList.remove('history-flash');
            this.historyFlashElement = null;
            this.historyFlashTimer = undefined;
        }, 1000);
    }

    /** @param {KeyboardEvent} event */
    handleAmountStepKey(event) {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.type !== 'number' || !target.hasAttribute('data-step')) return;
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

        event.preventDefault();
        const step = Number(target.dataset.step) || 100;
        const current = Number(target.value) || 0;
        target.value = String(Math.max(0, current + (event.key === 'ArrowUp' ? step : -step)));
        target.dispatchEvent(new Event('input', { bubbles: true }));
    }

    /** @param {MouseEvent} event @param {boolean} pressing */
    handleAmountStepperPress(event, pressing) {
        if (!pressing) {
            this.resetAmountInputSteps();
            return;
        }

        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.type !== 'number' || !target.hasAttribute('data-step')) return;
        target.step = target.dataset.step ?? '100';
    }

    resetAmountInputSteps() {
        document.querySelectorAll('input[type="number"][data-step]').forEach(input => {
            /** @type {HTMLInputElement} */ (input).step = '1';
        });
    }

    /** @param {WheelEvent} event */
    handleAmountWheel(event) {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.type !== 'number' || !target.hasAttribute('data-step')) return;
        if (document.activeElement !== target) return;

        event.preventDefault();
        const step = Number(target.dataset.step) || 100;
        const current = Number(target.value) || 0;
        target.value = String(Math.max(0, current + (event.deltaY < 0 ? step : -step)));
        target.dispatchEvent(new Event('input', { bubbles: true }));
    }

    /**
     * Restores the saved settings into the form. Does nothing when nothing is saved.
     */
    loadState() {
        const result = storage.loadState(this.storageKey);
        if (!result) return;

        if (!result.ok) {
            console.warn(result.message);
            showToast('Saved settings could not be loaded.', 'error');
            return;
        }

        const { state } = result;

        this.applyState(state);
    }

    /** @param {import('./types.js').HistoricSalaryState} state */
    applyState(state) {
        const dobInput = inputById(DOM_IDS.dob);
        dobInput.value = state.settings.dob ?? dobInput.value;

        const cpiInput = inputById(DOM_IDS.cpi);
        cpiInput.value = String(state.settings.cpi ?? Number(cpiInput.value));

        inputById(DOM_IDS.autoSelectActuary).checked = state.autoSelectActuaryVersion
            ?? state.addedRows.every(row => row.actuaryVersion === recommendedActuaryVersion(row.year, row.period));

        tableBody(DOM_IDS.salaryTable).innerHTML = '';
        state.salaryRows.forEach(row => this.addSalaryRow(row));

        tableBody(DOM_IDS.addedTable).innerHTML = '';
        state.addedRows.forEach(row => this.addAddedRow(row));
    }

    /**
     * Downloads the saved settings as a pretty-printed JSON file.
     */
    exportState() {
        const result = storage.exportState(this.storageKey);
        if (!result.ok) {
            console.warn(result.message);
            showToast('Settings could not be exported.', 'error');
        }
    }
}

new HistoricSalaryUI();
