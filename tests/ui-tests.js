

const BREAKDOWN_VISIBILITY_KEY = 'historicSalaryBreakdownColumnVisibility';
const ALL_BREAKDOWN_GROUPS_VISIBLE = JSON.stringify({
    info: true,
    sp: true,
    spPresent: true,
    apTotal: true,
    apPresent: true,
    apSelf: true,
    apDependants: true,
    total: true
});

const SCENARIO_STATE = {
    version: 1,
    salaryRows: [
        { year: 2015, salary: 24407 },
        { year: 2023, salary: 57131 }
    ],
    addedRows: [
        { year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1428 },
        { year: 2023, actuaryVersion: '2025-02', type: 'dependants', period: 'month', added: 100 }
    ],
    settings: { dob: '1980-01-01', cpi: 0 }
};

const BASE_STATE = {
    version: 1,
    salaryRows: [{ year: 2015, salary: 24407 }],
    addedRows: [],
    settings: { dob: '1980-01-01', cpi: 0 }
};

// Added pension in 2023 for each actuary version and type.
// Yearly rows use 1,000 a year; monthly rows use 100 a month (1,200 a year).
const ADDED_PENSION_EXPECTATIONS = {
    '2016-04': { self: { year: '£128', month: '£153' }, dependants: { year: '£115', month: '£138' } },
    '2019-07': { self: { year: '£102', month: '£123' }, dependants: { year: '£94', month: '£113' } },
    '2025-02': { self: { year: '£84', month: '£101' }, dependants: { year: '£76', month: '£91' } }
};

const ADDED_PENSION_GROUPS = { self: 'apSelf', dependants: 'apDependants' };

let iframe;
let iFrameDocument;
let iframeWindow;
let previousBreakdownVisibility;

export function registerTests(runner) {
    const {
        it,
        fit,
        xfail,
        describe,
        expect,
        spy,
        beforeEach,
        afterEach
    } = runner;

    describe("UI Tests", () => {
        beforeEach(async () => {
            previousBreakdownVisibility = localStorage.getItem(BREAKDOWN_VISIBILITY_KEY);
            localStorage.setItem(BREAKDOWN_VISIBILITY_KEY, ALL_BREAKDOWN_GROUPS_VISIBLE);
            await loadHistoricSalaryIframe();
        });

        afterEach(() => {
            removeHistoricSalaryIframe();
            if (previousBreakdownVisibility === null) {
                localStorage.removeItem(BREAKDOWN_VISIBILITY_KEY);
            } else {
                localStorage.setItem(BREAKDOWN_VISIBILITY_KEY, previousBreakdownVisibility);
            }
        });

        describe("Salary history", () => {
            it("Check a single 2015 salary returns expected pension for that year", async () => {
                // Act
                addSalaryRow(2015, 24407);

                // Assert
                expect(breakdownCell(2015, 'sp', 'Pension increase')).toEqual('£566');
            });

            it("Check a single 2023 salary returns expected pension for that year", async () => {
                // Act
                addSalaryRow(2023, 57131);

                // Assert
                expect(breakdownCell(2023, 'sp', 'Pension increase')).toEqual('£1,325');
            });

            it("Multiple salary years carry forward in the breakdown and overview", async () => {
                // Act
                addSalaryRow(2015, 24407);
                addSalaryRow(2023, 57131);

                // Assert
                expect(breakdownRowCount()).toEqual(2);
                expect(breakdownCell(2015, 'info', 'Salary')).toEqual('£24,407');
                expect(breakdownCell(2023, 'sp', 'Open SP')).toEqual('£566');
                expect(breakdownCell(2023, 'sp', 'Close SP')).toEqual('£2,017');
                expect(overviewValue('total-salary')).toEqual('£81,538');
                expect(overviewValue('total-salary-pension')).toEqual('£2,356');
            });
        });

        describe("Added pension contributions", () => {
            for (const [actuaryVersion, expected] of Object.entries(ADDED_PENSION_EXPECTATIONS)) {
                for (const type of ['self', 'dependants']) {
                    for (const period of ['year', 'month']) {
                        const added = period === 'year' ? 1000 : 100;
                        const contribution = period === 'year' ? '£1,000' : '£1,200';
                        const frequency = period === 'year' ? 'yearly' : 'monthly';
                        const group = ADDED_PENSION_GROUPS[type];
                        const otherGroup = type === 'self' ? ADDED_PENSION_GROUPS.dependants : ADDED_PENSION_GROUPS.self;

                        it(`Check a ${frequency} ${type} contribution under actuary ${actuaryVersion} returns expected pension for 2023`, async () => {
                            // Act
                            addAddedRow({ year: 2023, actuaryVersion, type, period, added });

                            // Assert
                            expect(breakdownCell(2023, group, 'Contribution')).toEqual(contribution);
                            expect(breakdownCell(2023, group, 'AP')).toEqual(expected[type][period]);
                            expect(breakdownCell(2023, 'apTotal', 'AP')).toEqual(expected[type][period]);
                            expect(breakdownCell(2023, otherGroup, 'AP')).toEqual('£0');
                        });
                    }
                }
            }

            it("Check self and dependants contributions in the same year are split and totalled", async () => {
                // Act
                addAddedRow({ year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1000 });
                addAddedRow({ year: 2023, actuaryVersion: '2025-02', type: 'dependants', period: 'year', added: 1000 });

                // Assert
                expect(breakdownCell(2023, 'apSelf', 'AP')).toEqual('£102');
                expect(breakdownCell(2023, 'apDependants', 'AP')).toEqual('£76');
                expect(breakdownCell(2023, 'apTotal', 'AP')).toEqual('£178');
            });

            it("Check added pension alongside a salary in the same year is reported against that year", async () => {
                // Act
                addSalaryRow(2023, 57131);
                addAddedRow({ year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1428 });

                // Assert
                expect(breakdownCell(2023, 'sp', 'Pension increase')).toEqual('£1,325');
                expect(breakdownCell(2023, 'apSelf', 'AP')).toEqual('£146');
                expect(breakdownCell(2023, 'apTotal', 'Close AP')).toEqual('£156');
            });
        });

        describe("Overview and year-by-year breakdown", () => {
            it("Overview and 2023 breakdown match the saved salary and added pension rows", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);

                // Assert
                expect(overviewValue('total-salary')).toEqual('£81,538');
                expect(overviewValue('total-added')).toEqual('£2,628');
                expect(overviewValue('total-salary-pension')).toEqual('£2,356');
                expect(overviewValue('total-added-pension')).toEqual('£276');
                expect(overviewValue('total-combined')).toEqual('£2,632');
                expect(breakdownCell(2023, 'apTotal', 'Close AP')).toEqual('£253');
                expect(breakdownCell(2023, 'total', 'Total Pension')).toEqual('£2,632');
            });

            it("Paid from salary sums the employee contribution cost for each salary year", async () => {
                // Arrange
                addSalaryRow(2015, 24407);
                addSalaryRow(2023, 57131);

                // Assert
                expect(overviewValue('total-salary-contributions')).toEqual('£5,529');
            });

            it("Year-by-year rows are listed in ascending year order", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);

                // Assert
                expect(breakdownRowLabels()).toEqual(['15/16', '23/24']);
            });
        });

        describe("Legend and column headers", () => {
            it("Legend lists the salary and added pension groups with the same names as the column toggles", async () => {
                // Assert
                expect(legendEntries().map(entry => entry.label)).toEqual([
                    'Salary Pension',
                    'SP Present Value',
                    'AP Total',
                    'AP Present Value',
                    'AP Self',
                    'AP Dependants'
                ]);
            });

            it("Each legend item has the same name as its column group toggle", async () => {
                // Assert
                for (const entry of legendEntries()) {
                    expect(entry.label).toEqual(toggleLabel(entry.group));
                }
            });

            it("Each legend item has breakdown columns under the same group", async () => {
                // Assert
                for (const entry of legendEntries()) {
                    expect(iFrameDocument.querySelectorAll(`#breakdown-table thead th.${entry.group}`).length).toBeGreaterThan(0);
                }
            });

            it("Hiding a column group also hides its legend item", async () => {
                // Act
                toggleGroup('apSelf', false);

                // Assert
                expect(legendItemVisible('apSelf')).toBeFalse();
                expect(legendItemVisible('apTotal')).toBeTrue();
            });

            it("Showing a hidden column group shows its legend item again", async () => {
                // Arrange
                toggleGroup('apSelf', false);

                // Act
                toggleGroup('apSelf', true);

                // Assert
                expect(legendItemVisible('apSelf')).toBeTrue();
            });
        });

        describe("Import and export", () => {
            it("Export downloads a JSON backup of the salary and added pension rows", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);
                const capture = captureExport();

                // Act
                iFrameDocument.querySelector('#export-btn').click();
                const exported = JSON.parse(await capture.blob.text());

                // Assert
                expect(/^pension-settings-\d{4}-\d{2}-\d{2}\.json$/.test(capture.filename)).toBeTrue();
                expect(exported.version).toEqual(1);
                expect(exported.salaryRows.map(salaryFields)).toEqual(SCENARIO_STATE.salaryRows);
                expect(exported.addedRows.map(addedFields)).toEqual(SCENARIO_STATE.addedRows);
                expect(exported.settings.dob).toEqual('1980-01-01');
            });

            it("Importing a valid backup replaces the rows and updates the overview", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                const alerts = captureAlerts();

                // Act
                selectImportFile(JSON.stringify(SCENARIO_STATE));
                await waitFor(() => alerts.length > 0);

                // Assert
                expect(alerts[0]).toEqual('Settings imported successfully!');
                expect(breakdownRowCount()).toEqual(2);
                expect(overviewValue('total-salary')).toEqual('£81,538');
                expect(overviewValue('total-added-pension')).toEqual('£276');
                expect(overviewValue('total-combined')).toEqual('£2,632');
                expect(breakdownCell(2023, 'total', 'Total Pension')).toEqual('£2,632');
            });

            it("Exporting after importing returns the imported rows unchanged", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                const alerts = captureAlerts();
                selectImportFile(JSON.stringify(SCENARIO_STATE));
                await waitFor(() => alerts.length > 0);
                const capture = captureExport();

                // Act
                iFrameDocument.querySelector('#export-btn').click();
                const exported = JSON.parse(await capture.blob.text());

                // Assert
                expect(exported.salaryRows.map(salaryFields)).toEqual(SCENARIO_STATE.salaryRows);
                expect(exported.addedRows.map(addedFields)).toEqual(SCENARIO_STATE.addedRows);
            });

            it("Importing an invalid backup shows validation errors and keeps the current rows", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                const alerts = captureAlerts();
                const invalidState = {
                    ...SCENARIO_STATE,
                    addedRows: [{ ...SCENARIO_STATE.addedRows[0], type: 'spouse' }]
                };

                // Act
                selectImportFile(JSON.stringify(invalidState));
                await waitFor(() => alerts.length > 0);

                // Assert
                expect(alerts[0].includes('not a valid pension settings backup')).toBeTrue();
                expect(alerts[0].includes('addedRows[0].type must be')).toBeTrue();
                expect(overviewValue('total-salary')).toEqual('£24,407');
                expect(breakdownRowCount()).toEqual(1);
            });

            it("Importing a file that is not JSON shows an error and keeps the current rows", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                const alerts = captureAlerts();

                // Act
                selectImportFile('this is not json');
                await waitFor(() => alerts.length > 0);

                // Assert
                expect(alerts[0]).toEqual('Invalid file format. Please upload a valid JSON backup.');
                expect(overviewValue('total-salary')).toEqual('£24,407');
            });
        });
    });
}

async function loadHistoricSalaryIframe() {
    const storageKey = `historic-salary-test-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    iframe = document.createElement("iframe");
    iframe.style = "width: 700px; height: 1000px; border: 1px solid black;";
    iframe.dataset.storageKey = storageKey;

    const iframeLoaded = waitForIframeLoad(iframe);
    iframe.src = `../historic-salary/index.html?storageKey=${encodeURIComponent(storageKey)}`;
    document.body.appendChild(iframe);

    await iframeLoaded;
    await waitFor(() => iframe.contentDocument?.getElementById('add-added-row') && iframe.contentDocument.getElementById('add-salary-row'));
    refreshFrameReferences();
}

async function seedStateAndReload(state) {
    localStorage.setItem(iframe.dataset.storageKey, JSON.stringify(state));

    const reloaded = waitForIframeLoad(iframe);
    iframe.contentWindow.location.reload();
    await reloaded;
    refreshFrameReferences();
}

function refreshFrameReferences() {
    iframeWindow = iframe.contentWindow;
    iFrameDocument = iframe.contentDocument;
}

function removeHistoricSalaryIframe() {
    localStorage.removeItem(iframe.dataset.storageKey);
    iframe.remove();
}

function waitForIframeLoad(iframe) {
    return new Promise(resolve => {
        iframe.addEventListener("load", () => resolve(), { once: true });
    });
}

function dispatchInput(element) {
    element.dispatchEvent(new iframeWindow.Event("input", { bubbles: true }));
}

function addSalaryRow(year, salary) {
    iFrameDocument.querySelector('#add-salary-row').click();

    const row = iFrameDocument.querySelector('#salary-table tbody').lastElementChild;
    const [yearInput, salaryInput] = row.querySelectorAll('input');
    yearInput.value = year;
    salaryInput.value = salary;
    dispatchInput(salaryInput);
}

function addAddedRow({ year, actuaryVersion, type, period, added }) {
    iFrameDocument.querySelector('#add-added-row').click();

    const row = iFrameDocument.querySelector('#added-table tbody').lastElementChild;
    row.querySelector('input.year').value = year;
    row.querySelector('select.actuary-version').value = actuaryVersion;
    row.querySelector('select.type').value = type;
    row.querySelector('select.period').value = period;

    const amountInput = row.querySelector('input.added');
    amountInput.value = added;
    dispatchInput(amountInput);
}

function overviewValue(id) {
    return iFrameDocument.querySelector(`#${id}`).textContent.trim();
}

function breakdownRowCount() {
    return iFrameDocument.querySelectorAll('#breakdown-table tbody tr').length;
}

function breakdownRowLabels() {
    return [...iFrameDocument.querySelectorAll('#breakdown-table tbody tr')]
        .map(tr => tr.firstElementChild.textContent.trim());
}

function legendEntries() {
    return [...iFrameDocument.querySelectorAll('.table-legend .legend-item')]
        .map(item => ({ group: item.dataset.columnGroup, label: item.textContent.trim() }));
}

function toggleLabel(group) {
    return iFrameDocument.querySelector(`input[data-column-group="${group}"]`).closest('label').textContent.trim();
}

function toggleGroup(group, visible) {
    const input = /** @type {HTMLInputElement} */ (iFrameDocument.querySelector(`input[data-column-group="${group}"]`));
    if (input.checked !== visible) input.click();
}

function legendItemVisible(group) {
    const item = /** @type {HTMLElement} */ (iFrameDocument.querySelector(`.table-legend .legend-item[data-column-group="${group}"]`));
    return iFrameDocument.defaultView.getComputedStyle(item).display !== 'none';
}

function yearLabel(year) {
    return `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`;
}

// Header text has the latest year appended (e.g. "Total Pension 23"), so strip it before matching.
function columnIndex(group, label) {
    const headers = [...iFrameDocument.querySelectorAll('#breakdown-table thead th')];
    const index = headers.findIndex(th =>
        th.classList.contains(group) && th.textContent.trim().replace(/\s\d{2}$/, '') === label
    );

    if (index < 0) throw new Error(`No breakdown column "${label}" in group "${group}"`);
    return index;
}

function breakdownCell(year, group, label) {
    const row = [...iFrameDocument.querySelectorAll('#breakdown-table tbody tr')]
        .find(tr => tr.firstElementChild.textContent.trim() === yearLabel(year));

    if (!row) throw new Error(`No breakdown row for ${yearLabel(year)}`);
    return row.children[columnIndex(group, label)].textContent.trim();
}

function salaryFields(row) {
    return { year: row.year, salary: row.salary };
}

function addedFields(row) {
    return {
        year: row.year,
        actuaryVersion: row.actuaryVersion,
        type: row.type,
        period: row.period,
        added: row.added
    };
}

function captureExport() {
    const capture = { filename: null, blob: null };

    iframeWindow.URL.createObjectURL = blob => {
        capture.blob = blob;
        return 'blob:historic-salary-test';
    };
    iframeWindow.URL.revokeObjectURL = () => { };
    iframeWindow.HTMLAnchorElement.prototype.click = function () {
        capture.filename = this.download;
    };

    return capture;
}

function captureAlerts() {
    const alerts = [];
    iframeWindow.alert = message => alerts.push(String(message));
    return alerts;
}

function selectImportFile(contents) {
    const file = new iframeWindow.File([contents], 'backup.json', { type: 'application/json' });
    const transfer = new iframeWindow.DataTransfer();
    transfer.items.add(file);

    const importFile = iFrameDocument.querySelector('#import-file');
    importFile.files = transfer.files;
    importFile.dispatchEvent(new iframeWindow.Event('change'));
}

async function waitFor(predicate, timeoutMs = 3000) {
    const start = Date.now();
    while (!predicate()) {
        if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
        await new Promise(resolve => setTimeout(resolve, 25));
    }
}


