/**
 * Renders the yearly breakdown table, its column group toggles, and sorting.
 * @import { AddedPensionGroup, AddedPensionLedgerRow, BreakdownDisplayRow } from './types.js'
 */
import TableEnhancer from '../../scripts/table-enhancer.js';
import { BREAKDOWN_COLUMN_GROUPS, BREAKDOWN_COLUMNS } from './breakdown-columns.js';
import { BREAKDOWN_COLUMN_VISIBILITY_KEY, ADDED_PENSION_GROUP } from './constants.js';
import { DOM_CLASSES, DOM_IDS, cellHtml, formatCurrency, tableBody } from './dom.js';

/**
 * @param {BreakdownDisplayRow} row
 * @returns {string[]}
 */
function renderInfoCells(row) {
    const startYearLastTwo = `${row.year}`.slice(-2);
    const endYearLastTwo = `${row.year + 1}`.slice(-2);

    return [
        cellHtml([DOM_CLASSES.info, DOM_CLASSES.groupStart, DOM_CLASSES.stickyCol, DOM_CLASSES.stickyYear], `${startYearLastTwo}/${endYearLastTwo}`),
        cellHtml([DOM_CLASSES.info, DOM_CLASSES.stickyCol, DOM_CLASSES.stickyAge], `${row.age}`),
        cellHtml([DOM_CLASSES.info, DOM_CLASSES.stickyCol, DOM_CLASSES.stickySalary], formatCurrency(row.sp.input)),
        cellHtml([DOM_CLASSES.info, DOM_CLASSES.stickyCol, DOM_CLASSES.stickyCpi], row.cpi.toFixed(1))
    ];
}

/**
 * @param {BreakdownDisplayRow} row
 * @returns {string[]}
 */
function renderSpCells(row) {
    const { spLedger, sp } = row;

    return [
        cellHtml([DOM_CLASSES.spInfo, DOM_CLASSES.groupStart], formatCurrency(spLedger.opening)),
        cellHtml([DOM_CLASSES.spInfo], formatCurrency(sp.unadjusted)),
        cellHtml([DOM_CLASSES.spInfo], formatCurrency(spLedger.inflationChange)),
        cellHtml([DOM_CLASSES.spInfo], formatCurrency(spLedger.closing)),
        cellHtml([DOM_CLASSES.spInfoExtra, DOM_CLASSES.groupStart], formatCurrency(sp.adjustedToPresent)),
        cellHtml([DOM_CLASSES.spInfoExtra], formatCurrency(row.closingSpAdjustedToPresent))
    ];
}

/**
 * @param {AddedPensionLedgerRow} apLedgerRow
 * @param {AddedPensionGroup} group
 * @returns {string[]}
 */
function renderApLedgerCells({ summary, ledger }, group) {
    const groupClass = DOM_CLASSES.addedPensionGroup[group];

    return [
        cellHtml([DOM_CLASSES.apInfo, groupClass, DOM_CLASSES.groupStart], formatCurrency(ledger.opening)),
        cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(summary.input)),
        cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(summary.unadjusted)),
        cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(ledger.inflationChange)),
        cellHtml([DOM_CLASSES.apInfo, groupClass], formatCurrency(ledger.closing))
    ];
}

export class BreakdownTable {
    constructor() {
        /** @type {TableEnhancer | null} */
        this.enhancedTable = null;
        /** @type {Record<string, boolean>} Visibility per column group. */
        this.columnVisibility = this.loadColumnVisibility();

        this.renderHeaders();
        this.renderColumnControls();
        this.observeThemeChanges();
        this.observeHorizontalScroll();
    }

    /**
     * Replaces the table body with one row per year.
     * @param {BreakdownDisplayRow[]} rows
     */
    render(rows) {
        const breakdownBody = tableBody(DOM_IDS.breakdownTable);
        breakdownBody.innerHTML = '';

        for (const row of rows) {
            const cells = [
                ...renderInfoCells(row),
                ...renderSpCells(row),
                ...renderApLedgerCells(row.apTotal, ADDED_PENSION_GROUP.TOTAL),
                cellHtml([DOM_CLASSES.apInfoExtra, DOM_CLASSES.groupStart], formatCurrency(row.apTotal.summary.adjustedToPresent)),
                cellHtml([DOM_CLASSES.apInfoExtra], formatCurrency(row.apTotal.closingAdjustedToPresent)),
                ...renderApLedgerCells(row.apSelf, ADDED_PENSION_GROUP.SELF),
                ...renderApLedgerCells(row.apDependants, ADDED_PENSION_GROUP.DEPENDANTS),
                cellHtml([DOM_CLASSES.total, DOM_CLASSES.groupStart], formatCurrency(row.totalAdjustedToPresent)),
                cellHtml([DOM_CLASSES.total], formatCurrency(row.cumulativeAdjustedToPresent))
            ];

            const tr = document.createElement('tr');
            tr.innerHTML = cells.join('');
            breakdownBody.appendChild(tr);
        }

        this.enhance();
        this.applyColumnVisibility();
        this.enhancedTable?.refresh();
    }

    observeThemeChanges() {
        this.applyStickyHeaderTheme();
        new MutationObserver(() => this.applyStickyHeaderTheme())
            .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    observeHorizontalScroll() {
        const wrapper = document.querySelector('.breakdown-wrapper');
        if (!wrapper) return;

        const syncScrolledState = () => {
            wrapper.classList.toggle('is-scrolled-right', wrapper.scrollLeft > 0);
        };

        wrapper.addEventListener('scroll', syncScrolledState, { passive: true });
        syncScrolledState();
    }

    applyStickyHeaderTheme() {
        const dark = document.documentElement.getAttribute('data-theme') === 'dark';
        document.querySelectorAll('#breakdown-table thead th.sticky-col').forEach(header => {
            header.style.setProperty('background', dark ? '#1e2430' : '#f8fafc', 'important');
            header.style.setProperty('border-top', '3px solid #94a3b8', 'important');
            header.style.setProperty('box-shadow', 'none', 'important');
        });
    }

    /**
     * @returns {Record<string, boolean>} Saved visibility per column group. Groups default to visible.
     */
    loadColumnVisibility() {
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

    saveColumnVisibility() {
        localStorage.setItem(BREAKDOWN_COLUMN_VISIBILITY_KEY, JSON.stringify(this.columnVisibility));
    }

    /**
     * @param {string} groupKey
     * @returns {boolean}
     */
    isGroupVisible(groupKey) {
        return this.columnVisibility[groupKey] !== false;
    }

    /**
     * @param {string} groupKey
     * @param {boolean} visible
     */
    setGroupVisibility(groupKey, visible) {
        this.columnVisibility[groupKey] = visible;
        this.saveColumnVisibility();

        if (!visible && this.enhancedTable) {
            this.enhancedTable.removeSortForColumns(this.getColumnIndexesForGroup(groupKey));
        }

        this.applyColumnVisibility();
        this.enhancedTable?.refresh();
    }

    /**
     * @param {string} groupKey
     * @returns {number[]} Table column indexes belonging to the group.
     */
    getColumnIndexesForGroup(groupKey) {
        return BREAKDOWN_COLUMNS.flatMap((column, index) => column.group === groupKey ? [index] : []);
    }

    renderHeaders() {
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

    renderColumnControls() {
        const controls = document.getElementById(DOM_IDS.breakdownColumnControls);
        if (!controls) return;

        controls.innerHTML = '';

        for (const [groupKey, group] of Object.entries(BREAKDOWN_COLUMN_GROUPS)) {
            const label = document.createElement('label');
            label.className = DOM_CLASSES.columnToggle;
            label.dataset.columnGroup = groupKey;

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = this.isGroupVisible(groupKey);
            input.dataset.columnGroup = groupKey;
            input.addEventListener('change', () => this.setGroupVisibility(groupKey, input.checked));

            label.append(input, document.createTextNode(group.label));
            controls.appendChild(label);
        }
    }

    enhance() {
        if (this.enhancedTable) return;

        this.enhancedTable = new TableEnhancer(DOM_IDS.breakdownTable, {
            searchable: true,
            searchPlaceholder: 'Search years, age...',
            rowHover: true,
            columns: this.getSortableColumns(),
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
    getSortableColumns() {
        return Object.fromEntries(
            BREAKDOWN_COLUMNS.map((_, index) => [index, { sortable: true, type: 'number' }])
        );
    }

    applyColumnVisibility() {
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

        table.querySelectorAll('tr').forEach(row => {
            row.querySelectorAll(`.${DOM_CLASSES.groupStart}`).forEach(cell => {
                cell.classList.remove(DOM_CLASSES.groupStart);
            });
        });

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
}
