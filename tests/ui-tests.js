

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

        describe("Auto-fill future years", () => {
            it("Auto-fills lump sums only where the same year and period are missing", async () => {
                const now = new Date();
                const firstFutureYear = now.getFullYear() + (now.getMonth() < 3 ? 0 : 1);
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [
                        { year: firstFutureYear, actuaryVersion: '2025-02', type: 'self', period: 'lump', added: 10 },
                        { year: firstFutureYear + 1, actuaryVersion: '2025-02', type: 'self', period: 'year', added: 20 }
                    ]
                });
                iFrameDocument.querySelector('#autofill-added').click();
                const end = iFrameDocument.querySelector('#autofill-end-year');
                end.value = String(firstFutureYear + 1);
                dispatchInput(end);
                const period = iFrameDocument.querySelector('#autofill-period');
                period.value = 'lump';
                period.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#autofill-amount-label').textContent).toEqual('Starting amount (£ per lump sum)');
                const amount = iFrameDocument.querySelector('#autofill-amount');
                amount.value = '100';
                dispatchInput(amount);
                const growth = iFrameDocument.querySelector('#autofill-growth');
                growth.value = 'flat';
                growth.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                iFrameDocument.querySelector('#autofill-generate').click();
                const rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
                expect(rows.length).toEqual(3);
                expect(rows[2].querySelector('.year').value).toEqual(String(firstFutureYear + 1));
                expect(rows[2].querySelector('.period').value).toEqual('lump');
                expect(rows[2].querySelector('.added').value).toEqual('100');
                iFrameDocument.querySelector('#autofill-added').click();
                const nextEnd = iFrameDocument.querySelector('#autofill-end-year');
                nextEnd.value = String(firstFutureYear + 1);
                dispatchInput(nextEnd);
                expect(iFrameDocument.querySelector('#autofill-period').value).toEqual('lump');
                expect(iFrameDocument.querySelector('#autofill-generate').disabled).toBeTrue();
                iFrameDocument.querySelector('#autofill-cancel').click();
                iFrameDocument.querySelector('#undo-btn').click();
                expect(iFrameDocument.querySelectorAll('#added-table tbody tr').length).toEqual(2);
            });

            it("Applies the age-75 April limit to both tables and auto-fill dialogs", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    settings: { ...BASE_STATE.settings, dob: '1980-04-01' },
                    salaryRows: [{ year: 2055, salary: 1000 }],
                    addedRows: [{ year: 2055, actuaryVersion: '2025-02', type: 'self', period: 'year', added: 100 }]
                });
                for (const table of ['salary', 'added']) {
                    expect(iFrameDocument.querySelector(`#${table}-table tbody .year`).max).toEqual('2055');
                    iFrameDocument.querySelector(`#autofill-${table}`).click();
                    expect(iFrameDocument.querySelector('#autofill-end-year').max).toEqual('2055');
                    iFrameDocument.querySelector('#autofill-cancel').click();
                }
                iFrameDocument.querySelector('#add-salary-row').click();
                iFrameDocument.querySelector('#add-added-row').click();
                expect(iFrameDocument.querySelector('#salary-table tbody tr:last-child .year').value).toEqual('2055');
                expect(iFrameDocument.querySelector('#added-table tbody tr:last-child .year').value).toEqual('2055');

                changeDob('1980-04-02');
                for (const table of ['salary', 'added']) {
                    expect(iFrameDocument.querySelector(`#${table}-table tbody .year`).max).toEqual('2056');
                    iFrameDocument.querySelector(`#autofill-${table}`).click();
                    expect(iFrameDocument.querySelector('#autofill-end-year').max).toEqual('2056');
                    iFrameDocument.querySelector('#autofill-cancel').click();
                }
            });

            it("Preserves unsupported saved rows and restores calculations after correcting the date of birth", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    settings: { ...BASE_STATE.settings, dob: '1980-04-01' },
                    salaryRows: [{ year: 2056, salary: 40000 }],
                    addedRows: [{ year: 2056, actuaryVersion: '2025-02', type: 'self', period: 'year', added: 100 }]
                });
                let warning = iFrameDocument.querySelector('#unsupported-contribution-years');
                expect(warning.hidden).toBeFalse();
                expect(overviewValue('total-combined')).toEqual('Unavailable');
                expect(breakdownRowCount()).toEqual(0);
                expect(iFrameDocument.querySelector('#salary-table tbody .year').value).toEqual('2056');
                expect(iFrameDocument.querySelector('#added-table tbody .year').value).toEqual('2056');
                const saved = JSON.parse(localStorage.getItem(iframe.dataset.storageKey));
                expect(saved.salaryRows[0].year).toEqual(2056);
                expect(saved.addedRows[0].year).toEqual(2056);

                const reloaded = waitForIframeLoad(iframe);
                iframe.contentWindow.location.reload();
                await reloaded;
                refreshFrameReferences();
                warning = iFrameDocument.querySelector('#unsupported-contribution-years');
                expect(warning.hidden).toBeFalse();
                expect(iFrameDocument.querySelector('#salary-table tbody .year').value).toEqual('2056');
                expect(iFrameDocument.querySelector('#added-table tbody .year').value).toEqual('2056');

                changeDob('1980-04-02');
                expect(warning.hidden).toBeTrue();
                expect(overviewValue('total-combined') === 'Unavailable').toBeFalse();
                expect(breakdownRowCount()).toEqual(1);
                changeDob('1980-04-01');
                expect(warning.hidden).toBeFalse();
                const salaryYear = iFrameDocument.querySelector('#salary-table tbody .year');
                salaryYear.value = '2055';
                dispatchInput(salaryYear);
                expect(warning.hidden).toBeFalse();
                const addedYear = iFrameDocument.querySelector('#added-table tbody .year');
                addedYear.value = '2055';
                dispatchInput(addedYear);
                expect(warning.hidden).toBeTrue();
                expect(breakdownRowCount()).toEqual(1);

                addedYear.value = '2056';
                dispatchInput(addedYear);
                expect(warning.hidden).toBeFalse();
                expect(addedYear.validity.rangeOverflow).toBeTrue();
                expect(overviewValue('total-combined')).toEqual('Unavailable');
                addedYear.value = '2055';
                dispatchInput(addedYear);
                expect(warning.hidden).toBeTrue();
            });

            it("Uses the CPI assumption or a custom percentage and disables generation when years are filled", async () => {
                const now = new Date();
                const firstFutureYear = now.getFullYear() + (now.getMonth() < 3 ? 0 : 1);
                await seedStateAndReload({ ...BASE_STATE, salaryRows: [], settings: { ...BASE_STATE.settings, cpi: 5 } });
                const open = () => {
                    iFrameDocument.querySelector('#autofill-salary').click();
                    const end = iFrameDocument.querySelector('#autofill-end-year');
                    end.value = String(firstFutureYear + 1);
                    dispatchInput(end);
                    const amount = iFrameDocument.querySelector('#autofill-amount');
                    amount.value = '1000';
                    dispatchInput(amount);
                };
                const values = () => [...iFrameDocument.querySelectorAll('#salary-table tbody tr')].map(row => row.querySelector('.salary').value);
                open();
                expect(iFrameDocument.querySelector('#autofill-growth option[value="cpi"]').textContent).toEqual('CPI assumption (5%)');
                iFrameDocument.querySelector('#autofill-generate').click();
                expect(values()).toEqual(['1000', '1050']);
                open();
                const generate = iFrameDocument.querySelector('#autofill-generate');
                expect(generate.disabled).toBeTrue();
                expect(generate.textContent).toEqual('No missing years');
                expect(iframeWindow.getComputedStyle(generate).cursor).toEqual('not-allowed');
                const end = iFrameDocument.querySelector('#autofill-end-year');
                end.value = '';
                dispatchInput(end);
                expect(generate.disabled).toBeTrue();
                expect(generate.textContent).toEqual('Generate rows');
                end.value = String(firstFutureYear + 2);
                dispatchInput(end);
                expect(generate.disabled).toBeFalse();
                expect(generate.textContent).toEqual('Generate rows');
                expect(iframeWindow.getComputedStyle(generate).cursor).toEqual('pointer');
                iFrameDocument.querySelector('#autofill-cancel').click();
                iFrameDocument.querySelector('#undo-btn').click();
                open();
                const growth = iFrameDocument.querySelector('#autofill-growth');
                growth.value = 'percent';
                growth.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#autofill-generate').disabled).toBeTrue();
                const custom = iFrameDocument.querySelector('#autofill-growth-value');
                custom.value = '10';
                dispatchInput(custom);
                iFrameDocument.querySelector('#autofill-generate').click();
                expect(values()).toEqual(['1000', '1100']);
            });

            it("Fills salary gaps with fixed growth and undoes the batch together", async () => {
                const now = new Date();
                const firstFutureYear = now.getFullYear() + (now.getMonth() < 3 ? 0 : 1);
                await seedStateAndReload({
                    ...BASE_STATE,
                    salaryRows: [{ year: firstFutureYear + 1, salary: 777 }]
                });
                iFrameDocument.querySelector('#autofill-salary').click();
                expect(iFrameDocument.querySelector('#autofill-dialog').open).toBeTrue();
                expect(iFrameDocument.querySelector('#autofill-end-year').value).toEqual('2048');
                const end = iFrameDocument.querySelector('#autofill-end-year');
                end.value = String(firstFutureYear + 2);
                dispatchInput(end);
                const amount = iFrameDocument.querySelector('#autofill-amount');
                amount.value = '1000';
                dispatchInput(amount);
                const growth = iFrameDocument.querySelector('#autofill-growth');
                growth.value = 'amount';
                growth.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                const increase = iFrameDocument.querySelector('#autofill-growth-value');
                increase.value = '100';
                dispatchInput(increase);
                iFrameDocument.querySelector('#autofill-generate').click();
                const salaryRows = () => [...iFrameDocument.querySelectorAll('#salary-table tbody tr')].map(row => [row.querySelector('.year').value, row.querySelector('.salary').value]);
                expect(salaryRows()).toEqual([[String(firstFutureYear + 1), '777'], [String(firstFutureYear), '1000'], [String(firstFutureYear + 2), '1200']]);
                expect(toastMessages().includes(`Added 2 future salary rows (${firstFutureYear}–${firstFutureYear + 2})`)).toBeTrue();
                iFrameDocument.querySelector('#undo-btn').click();
                expect(salaryRows()).toEqual([[String(firstFutureYear + 1), '777']]);
                iFrameDocument.querySelector('#redo-btn').click();
                expect(salaryRows()).toEqual([[String(firstFutureYear), '1000'], [String(firstFutureYear + 1), '777'], [String(firstFutureYear + 2), '1200']]);
            });

            it("Only skips added-pension rows with the same year and period", async () => {
                const now = new Date();
                const firstFutureYear = now.getFullYear() + (now.getMonth() < 3 ? 0 : 1);
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [
                        { year: firstFutureYear, actuaryVersion: '2025-02', type: 'self', period: 'month', added: 10 },
                        { year: firstFutureYear + 1, actuaryVersion: '2025-02', type: 'self', period: 'year', added: 20 }
                    ]
                });
                iFrameDocument.querySelector('#autofill-added').click();
                const end = iFrameDocument.querySelector('#autofill-end-year');
                end.value = String(firstFutureYear + 1);
                dispatchInput(end);
                const period = iFrameDocument.querySelector('#autofill-period');
                period.value = 'month';
                period.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#autofill-amount-label').textContent).toEqual('Starting amount (£ per month)');
                const amount = iFrameDocument.querySelector('#autofill-amount');
                amount.value = '100';
                dispatchInput(amount);
                const growth = iFrameDocument.querySelector('#autofill-growth');
                growth.value = 'amount';
                growth.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#autofill-growth-value-label').textContent).toEqual('Annual increase (£ per month)');
                growth.value = 'flat';
                growth.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#autofill-generate').disabled).toBeFalse();
                iFrameDocument.querySelector('#autofill-generate').click();
                const rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
                expect(rows.length).toEqual(3);
                expect(rows[2].querySelector('.year').value).toEqual(String(firstFutureYear + 1));
                expect(rows[2].querySelector('.period').value).toEqual('month');
                expect(rows[2].querySelector('.added').value).toEqual('100');
                expect(toastMessages().includes(`Added 1 future added pension row (${firstFutureYear + 1})`)).toBeTrue();
                iFrameDocument.querySelector('#autofill-added').click();
                const nextEnd = iFrameDocument.querySelector('#autofill-end-year');
                nextEnd.value = String(firstFutureYear + 1);
                dispatchInput(nextEnd);
                const nextPeriod = iFrameDocument.querySelector('#autofill-period');
                nextPeriod.value = 'month';
                nextPeriod.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#autofill-generate').disabled).toBeTrue();
                expect(iFrameDocument.querySelector('#autofill-generate').textContent).toEqual('No missing years');
                iFrameDocument.querySelector('#autofill-cancel').click();
                expect(iFrameDocument.querySelector('#autofill-added').disabled).toBeFalse();
            });
        });

        describe("Salary history", () => {
            it("Shows nominal pension as the combined closing balances", async () => {
                await seedStateAndReload(BASE_STATE);
                expect(breakdownCell(2015, 'total', 'Total Pension (Nominal)')).toEqual(breakdownCell(2015, 'sp', 'Close SP'));
            });
            it("Undo and redo row additions immediately", async () => {
                await seedStateAndReload(BASE_STATE);
                const undoButton = iFrameDocument.querySelector('#undo-btn');
                const redoButton = iFrameDocument.querySelector('#redo-btn');

                expect(undoButton.disabled).toBeTrue();
                expect(redoButton.disabled).toBeTrue();

                iFrameDocument.querySelector('#add-salary-row').click();
                expect(undoButton.disabled).toBeFalse();
                expect(iFrameDocument.querySelectorAll('#salary-table tbody tr').length).toEqual(2);

                undoButton.click();
                expect(iFrameDocument.querySelectorAll('#salary-table tbody tr').length).toEqual(1);
                expect(undoButton.disabled).toBeTrue();
                expect(redoButton.disabled).toBeFalse();

                redoButton.click();
                expect(iFrameDocument.querySelectorAll('#salary-table tbody tr').length).toEqual(2);
                expect(redoButton.disabled).toBeTrue();
                expect(undoButton.disabled).toBeFalse();
            });

            it("Undo and redo shortcuts work from checkbox and radio focus without hijacking text undo", async () => {
                await seedStateAndReload(BASE_STATE);
                const undoButton = iFrameDocument.querySelector('#undo-btn');
                const redoButton = iFrameDocument.querySelector('#redo-btn');
                expect(undoButton.title.includes('Ctrl+Z')).toBeTrue();
                expect(undoButton.title.includes('Cmd+Z')).toBeTrue();
                expect(redoButton.title.includes('Ctrl+Y')).toBeTrue();
                expect(redoButton.title.includes('Cmd+Shift+Z')).toBeTrue();

                iFrameDocument.querySelector('#add-salary-row').click();
                const checkbox = iFrameDocument.querySelector('#breakdown-column-controls input[type="checkbox"]');
                checkbox.focus();
                const undoEvent = new iframeWindow.KeyboardEvent('keydown', {
                    key: 'z', ctrlKey: true, bubbles: true, cancelable: true
                });
                checkbox.dispatchEvent(undoEvent);
                expect(undoEvent.defaultPrevented).toBeTrue();
                expect(iFrameDocument.querySelectorAll('#salary-table tbody tr').length).toEqual(1);

                const radio = iFrameDocument.createElement('input');
                radio.type = 'radio';
                iFrameDocument.body.appendChild(radio);
                radio.focus();
                const redoEvent = new iframeWindow.KeyboardEvent('keydown', {
                    key: 'y', ctrlKey: true, bubbles: true, cancelable: true
                });
                radio.dispatchEvent(redoEvent);
                expect(redoEvent.defaultPrevented).toBeTrue();
                expect(iFrameDocument.querySelectorAll('#salary-table tbody tr').length).toEqual(2);
                radio.remove();

                const salaryInput = iFrameDocument.querySelector('#salary-table tbody tr input.salary');
                salaryInput.focus();
                const nativeUndoEvent = new iframeWindow.KeyboardEvent('keydown', {
                    key: 'z', ctrlKey: true, bubbles: true, cancelable: true
                });
                salaryInput.dispatchEvent(nativeUndoEvent);
                expect(nativeUndoEvent.defaultPrevented).toBeFalse();
                expect(iFrameDocument.querySelectorAll('#salary-table tbody tr').length).toEqual(2);
            });

            it("Undo and redo debounced salary edits", async () => {
                await seedStateAndReload(BASE_STATE);
                const salaryInput = /** @type {HTMLInputElement} */ (
                    iFrameDocument.querySelector('#salary-table tbody tr input.salary')
                );
                salaryInput.value = '30000';
                dispatchInput(salaryInput);
                await new Promise(resolve => setTimeout(resolve, 550));

                iFrameDocument.querySelector('#undo-btn').click();
                expect(iFrameDocument.querySelector('#salary-table tbody tr input.salary').value).toEqual('24407');
                const historyToast = iFrameDocument.querySelector('[data-toast-id="history"]');
                expect(historyToast.querySelector('.toast-message').textContent).toEqual('Undid: Salary');
                expect(iFrameDocument.querySelector('#salary-table tbody tr input.salary').classList.contains('history-flash')).toBeTrue();
                expect(iFrameDocument.querySelectorAll('[data-toast-id="history"]').length).toEqual(1);

                await new Promise(resolve => setTimeout(resolve, 1050));
                expect(iFrameDocument.querySelector('#salary-table tbody tr input.salary').classList.contains('history-flash')).toBeFalse();

                iFrameDocument.querySelector('#redo-btn').click();
                const restoredInput = iFrameDocument.querySelector('#salary-table tbody tr input.salary');
                expect(restoredInput.value).toEqual('30000');
                expect(iFrameDocument.querySelector('[data-toast-id="history"] .toast-message').textContent).toEqual('Redid: Salary');
                expect(restoredInput.classList.contains('history-flash')).toBeTrue();

                await new Promise(resolve => setTimeout(resolve, 3050));
                expect(iFrameDocument.querySelector('[data-toast-id="history"]') === null).toBeTrue();
            });

            it("Check a single 2015 salary returns expected pension for that year", async () => {
                // Act
                addSalaryRow(2015, 24407);

                // Assert
                expect(breakdownCell(2015, 'sp', 'SP Added')).toEqual('£566');
            });

            it("Check a single 2023 salary returns expected pension for that year", async () => {
                // Act
                addSalaryRow(2023, 57131);

                // Assert
                expect(breakdownCell(2023, 'sp', 'SP Added')).toEqual('£1,325');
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

            it("Editing a salary is preserved when salary rows are reordered", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    salaryRows: [
                        { year: 2020, salary: 30000 },
                        { year: 2023, salary: 50000 }
                    ]
                });
                const editedSalary = iFrameDocument.querySelector('#salary-table tbody tr:first-child input.salary');
                editedSalary.value = '32000';
                dispatchInput(editedSalary);

                iFrameDocument.querySelector('#salary-table thead th:first-child').click();

                const rows = [...iFrameDocument.querySelectorAll('#salary-table tbody tr')];
                expect(rows.map(row => row.querySelector('input.year').value)).toEqual(['2023', '2020']);
                expect(rows.map(row => row.querySelector('input.salary').value)).toEqual(['50000', '32000']);
                expect(overviewValue('total-salary')).toEqual('£82,000');
            });

            it("Removing a salary row recalculates totals and the breakdown", async () => {
                // Arrange
                addSalaryRow(2015, 24407);
                addSalaryRow(2023, 57131);

                // Act
                removeSalaryRow(2023);

                // Assert
                expect(breakdownRowCount()).toEqual(1);
                expect(breakdownRowLabels()).toEqual(['15/16']);
                expect(breakdownCell(2015, 'info', 'Salary')).toEqual('£24,407');
                expect(overviewValue('total-salary')).toEqual('£24,407');
                expect(overviewValue('total-salary-pension')).toEqual('£813');
            });
        });

        describe("Added pension contributions", () => {
            it("Fits the Lump period label on mobile", async () => {
                await seedStateAndReload(BASE_STATE);
                iFrameDocument.querySelector('#add-added-row').click();
                const originalWidth = iframe.style.width;
                try {
                    for (const width of [480, 360]) {
                        iframe.style.width = `${width}px`;
                        await waitFor(() => iframeWindow.innerWidth === width);
                        const select = iFrameDocument.querySelector('#added-table tbody .period');
                        select.value = 'lump';
                        select.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                        const style = iframeWindow.getComputedStyle(select);
                        const context = iFrameDocument.createElement('canvas').getContext('2d');
                        context.font = style.font;
                        const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 22;
                        expect(context.measureText(select.selectedOptions[0].textContent).width <= available).toBeTrue();
                    }
                } finally {
                    iframe.style.width = originalWidth;
                }
            });

            it("Calculates multiple lump sums and periodical contributions in the same year", async () => {
                await seedStateAndReload(BASE_STATE);
                addAddedRow({ year: 2019, actuaryVersion: '2019-07', type: 'self', period: 'lump', added: 1000 });
                addAddedRow({ year: 2019, actuaryVersion: '2019-07', type: 'self', period: 'lump', added: 500 });
                addAddedRow({ year: 2019, actuaryVersion: '2019-07', type: 'dependants', period: 'month', added: 100 });
                const rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
                expect([...rows[0].querySelector('.period').options].map(option => option.textContent)).toEqual(['Month', 'Year', 'Lump']);
                expect(rows.map(row => row.querySelector('.period').value)).toEqual(['lump', 'lump', 'month']);
                expect(breakdownCell(2019, 'apTotal', 'AP Contrib.')).toEqual('£2,700');
                expect(breakdownCell(2019, 'apSelf', 'Self AP Bought')).toEqual('£170');
                expect(breakdownCell(2019, 'apDependants', 'Dep. AP Bought')).toEqual('£122');
                expect(breakdownCell(2019, 'apTotal', 'AP Bought')).toEqual('£292');
                expect(iFrameDocument.querySelector('#lump-sum-date-warning').hidden).toBeFalse();
                const sources = [...iFrameDocument.querySelectorAll('#data-sources-list li')].map(source => source.textContent);
                expect(sources.filter(source => source.includes('Lump Sum factors')).length).toEqual(1);
                expect(sources.filter(source => source.includes('periodical contribution factors')).length).toEqual(1);
                expect(sources.filter(source => source.includes('revaluation factors')).length).toEqual(1);
                expect(sources.filter(source => source.includes('Self uses unisex factors.')).length).toEqual(2);

                rows[0].querySelector('.period').value = 'year';
                rows[0].querySelector('.period').dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#lump-sum-date-warning').hidden).toBeFalse();
                rows[1].querySelector('.period').value = 'year';
                rows[1].querySelector('.period').dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(iFrameDocument.querySelector('#lump-sum-date-warning').hidden).toBeTrue();
                expect([...iFrameDocument.querySelectorAll('#data-sources-list li')].some(source => source.textContent.includes('Lump Sum factors'))).toBeFalse();
            });

            it("Recommends factor versions from the scheme-year start", async () => {
                await seedStateAndReload(BASE_STATE);
                const toggle = iFrameDocument.querySelector('#auto-select-actuary');
                expect(toggle.checked).toBeTrue();
                iFrameDocument.querySelector('#add-added-row').click();
                const row = iFrameDocument.querySelector('#added-table tbody tr');
                const year = row.querySelector('input.year');
                const version = row.querySelector('select.actuary-version');

                expect([...version.options].map(option => option.textContent)).toEqual([
                    '15/09/23', '01/04/19', '16/03/16', '01/04/15'
                ]);

                for (const [value, expected] of [
                    ['2015', '2015-06'], ['2016', '2016-04'], ['2018', '2016-04'],
                    ['2019', '2019-07'], ['2023', '2019-07'], ['2024', '2025-02']
                ]) {
                    year.value = value;
                    dispatchInput(year);
                    expect(version.value).toEqual(expected);
                }
            });

            it("Preserves overrides, recommends new rows, and restores automatic mode through history and reload", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [{ year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1000 }]
                });
                let toggle = iFrameDocument.querySelector('#auto-select-actuary');
                let row = iFrameDocument.querySelector('#added-table tbody tr');
                let year = row.querySelector('input.year');
                let version = row.querySelector('select.actuary-version');
                expect(toggle.checked).toBeTrue();

                year.value = '2024';
                dispatchInput(year);
                expect(version.value).toEqual('2025-02');
                version.value = '2016-04';
                version.dispatchEvent(new iframeWindow.Event('change', { bubbles: true }));
                expect(toggle.checked).toBeFalse();
                year.value = '2023';
                dispatchInput(year);
                expect(version.value).toEqual('2016-04');

                iFrameDocument.querySelector('#add-added-row').click();
                let rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
                expect(rows[1].querySelector('input.year').value).toEqual('2024');
                expect(rows[1].querySelector('select.actuary-version').value).toEqual('2025-02');

                const reloaded = waitForIframeLoad(iframe);
                iframe.contentWindow.location.reload();
                await reloaded;
                refreshFrameReferences();
                toggle = iFrameDocument.querySelector('#auto-select-actuary');
                rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
                expect(toggle.checked).toBeFalse();
                expect(rows[0].querySelector('select.actuary-version').value).toEqual('2016-04');

                toggle.click();
                expect(toggle.checked).toBeTrue();
                expect(rows[0].querySelector('select.actuary-version').value).toEqual('2019-07');
                iFrameDocument.querySelector('#undo-btn').click();
                toggle = iFrameDocument.querySelector('#auto-select-actuary');
                row = iFrameDocument.querySelector('#added-table tbody tr');
                expect(toggle.checked).toBeFalse();
                expect(row.querySelector('select.actuary-version').value).toEqual('2016-04');
                iFrameDocument.querySelector('#redo-btn').click();
                expect(toggle.checked).toBeTrue();
                expect(iFrameDocument.querySelector('#added-table tbody tr select.actuary-version').value).toEqual('2019-07');
            });

            it("Keeps legacy saved non-recommended selections with automatic mode off", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [{ year: 2023, actuaryVersion: '2025-02', type: 'self', period: 'year', added: 1000 }]
                });
                expect(iFrameDocument.querySelector('#auto-select-actuary').checked).toBeFalse();
                expect(iFrameDocument.querySelector('#added-table tbody tr select.actuary-version').value).toEqual('2025-02');
            });

            it("Keeps the recommendation control inside its header on narrow screens", async () => {
                const originalWidth = iframe.style.width;
                try {
                    iframe.style.width = '320px';
                    await waitFor(() => iframeWindow.innerWidth <= 320);
                    const heading = iFrameDocument.querySelector('.section-added-pension .section-heading').getBoundingClientRect();
                    const label = iFrameDocument.querySelector('.auto-select-actuary-label').getBoundingClientRect();
                    expect(label.left >= heading.left).toBeTrue();
                    expect(label.right <= heading.right).toBeTrue();
                    expect(label.bottom <= heading.bottom).toBeTrue();
                } finally {
                    iframe.style.width = originalWidth;
                }
            });

            it("Fits factor dates and aligns the dropdown with its cell at each table width", async () => {
                await seedStateAndReload(BASE_STATE);
                iFrameDocument.querySelector('#add-added-row').click();
                const originalWidth = iframe.style.width;
                try {
                    for (const width of [1100, 750, 570, 480]) {
                        iframe.style.width = `${width}px`;
                        await waitFor(() => iframeWindow.innerWidth === width);
                        const select = iFrameDocument.querySelector('#added-table select.actuary-version');
                        await waitFor(() => iframeWindow.getComputedStyle(select).minWidth === (width <= 570 ? '0px' : '88px'));
                        const cell = select.closest('td');
                        const cellStyle = iframeWindow.getComputedStyle(cell);
                        const selectStyle = iframeWindow.getComputedStyle(select);
                        const availableWidth = cell.getBoundingClientRect().width
                            - parseFloat(cellStyle.paddingLeft) - parseFloat(cellStyle.paddingRight);
                        if (Math.abs(select.getBoundingClientRect().width - availableWidth) >= 1) {
                            throw new Error(`At ${width}px, dropdown width ${select.getBoundingClientRect().width} differs from cell width ${availableWidth}`);
                        }

                        const canvas = iFrameDocument.createElement('canvas');
                        const context = canvas.getContext('2d');
                        context.font = selectStyle.font;
                        const labelWidth = Math.max(...[...select.options].map(option => context.measureText(option.textContent).width));
                        const textWidth = select.clientWidth - parseFloat(selectStyle.paddingLeft)
                            - parseFloat(selectStyle.paddingRight) - 16;
                        if (labelWidth > textWidth) {
                            throw new Error(`At ${width}px, factor label width ${labelWidth} exceeds available width ${textWidth}`);
                        }
                    }
                } finally {
                    iframe.style.width = originalWidth;
                }
            });

            for (const [actuaryVersion, expected] of Object.entries(ADDED_PENSION_EXPECTATIONS)) {
                for (const type of ['self', 'dependants']) {
                    for (const period of ['year', 'month']) {
                        const added = period === 'year' ? 1000 : 100;
                        const contribution = period === 'year' ? '£1,000' : '£1,200';
                        const frequency = period === 'year' ? 'yearly' : 'monthly';
                        const group = ADDED_PENSION_GROUPS[type];
                        const otherGroup = type === 'self' ? ADDED_PENSION_GROUPS.dependants : ADDED_PENSION_GROUPS.self;
                        const groupLabel = type === 'self' ? 'Self' : 'Dep.';
                        const otherLabel = type === 'self' ? 'Dep.' : 'Self';

                        it(`Check a ${frequency} ${type} contribution under actuary ${actuaryVersion} returns expected pension for 2023`, async () => {
                            // Act
                            addAddedRow({ year: 2023, actuaryVersion, type, period, added });

                            // Assert
                            expect(breakdownCell(2023, group, `${groupLabel} Contrib.`)).toEqual(contribution);
                            expect(breakdownCell(2023, group, `${groupLabel} AP Bought`)).toEqual(expected[type][period]);
                            expect(breakdownCell(2023, 'apTotal', 'AP Bought')).toEqual(expected[type][period]);
                            expect(breakdownCell(2023, otherGroup, `${otherLabel} AP Bought`)).toEqual('£0');
                        });
                    }
                }
            }

            it("Removing an added-pension row recalculates totals and the breakdown", async () => {
                // Arrange
                addAddedRow({ year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1000 });
                addAddedRow({ year: 2023, actuaryVersion: '2025-02', type: 'dependants', period: 'year', added: 1000 });

                // Act
                removeAddedRow({ year: 2023, type: 'dependants', period: 'year' });

                // Assert
                expect(overviewValue('total-added')).toEqual('£1,000');
                expect(overviewValue('total-added-pension')).toEqual('£119');
                expect(overviewValue('total-combined')).toEqual('£119');
                expect(breakdownCell(2023, 'apTotal', 'AP Contrib.')).toEqual('£1,000');
                expect(breakdownCell(2023, 'apSelf', 'Self Contrib.')).toEqual('£1,000');
                expect(breakdownCell(2023, 'apDependants', 'Dep. Contrib.')).toEqual('£0');
            });

            it("Editing a contribution is preserved when added-pension rows are reordered", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [
                        { year: 2020, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1000 },
                        { year: 2023, actuaryVersion: '2025-02', type: 'dependants', period: 'month', added: 2000 }
                    ]
                });
                const editedContribution = iFrameDocument.querySelector('#added-table tbody tr:first-child input.added');
                editedContribution.value = '1200';
                dispatchInput(editedContribution);

                iFrameDocument.querySelector('#added-table thead th:first-child').click();

                const rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
                expect(rows.map(row => row.querySelector('input.year').value)).toEqual(['2023', '2020']);
                expect(rows.map(row => row.querySelector('input.added').value)).toEqual(['2000', '1200']);
                expect(overviewValue('total-added')).toEqual('£25,200');
            });

            it("Check self and dependants contributions in the same year are split and totalled", async () => {
                // Act
                addAddedRow({ year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1000 });
                addAddedRow({ year: 2023, actuaryVersion: '2025-02', type: 'dependants', period: 'year', added: 1000 });

                // Assert
                expect(breakdownCell(2023, 'apSelf', 'Self AP Bought')).toEqual('£102');
                expect(breakdownCell(2023, 'apDependants', 'Dep. AP Bought')).toEqual('£76');
                expect(breakdownCell(2023, 'apTotal', 'AP Bought')).toEqual('£178');
            });

            it("Check added pension alongside a salary in the same year is reported against that year", async () => {
                // Act
                addSalaryRow(2023, 57131);
                addAddedRow({ year: 2023, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1428 });

                // Assert
                expect(breakdownCell(2023, 'sp', 'SP Added')).toEqual('£1,325');
                expect(breakdownCell(2023, 'apSelf', 'Self AP Bought')).toEqual('£146');
                expect(breakdownCell(2023, 'apTotal', 'Close AP')).toEqual('£156');
            });
        });

        describe("Overview and year-by-year breakdown", () => {
            it("Main page grid stacks at 1100px and pairs assumptions with salary above it", async () => {
                await seedStateAndReload(BASE_STATE);
                const originalWidth = iframe.style.width;
                const assumptions = iFrameDocument.querySelector('.section-assumptions');
                const salary = iFrameDocument.querySelector('.section-salary');

                try {
                    iframe.style.width = '1100px';
                    await waitFor(() => iFrameDocument.defaultView.innerWidth === 1100);
                    expect(salary.getBoundingClientRect().top > assumptions.getBoundingClientRect().top).toBeTrue();

                    iframe.style.width = '1101px';
                    await waitFor(() => iFrameDocument.defaultView.innerWidth === 1101);
                    expect(salary.getBoundingClientRect().top).toEqual(assumptions.getBoundingClientRect().top);
                    expect(assumptions.getBoundingClientRect().right <= salary.getBoundingClientRect().left).toBeTrue();
                } finally {
                    iframe.style.width = originalWidth;
                }
            });

            it("Table compaction follows section card width", async () => {
                await seedStateAndReload(BASE_STATE);
                const originalWidth = iframe.style.width;

                try {
                    iframe.style.width = '1200px';
                    await waitFor(() => iFrameDocument.defaultView.innerWidth === 1200);

                    const salaryCard = iFrameDocument.querySelector('.section-salary');
                    const addedCard = iFrameDocument.querySelector('.section-added-pension');
                    const salaryHeader = iFrameDocument.querySelector('#salary-table thead th');
                    const addedHeader = iFrameDocument.querySelector('#added-table thead th');

                    expect(salaryCard.getBoundingClientRect().width < addedCard.getBoundingClientRect().width).toBeTrue();
                    expect(iFrameDocument.defaultView.getComputedStyle(salaryCard).containerType).toEqual('inline-size');
                    expect(iFrameDocument.defaultView.getComputedStyle(salaryHeader).paddingLeft).toEqual('4px');
                    expect(iFrameDocument.defaultView.getComputedStyle(addedHeader).paddingLeft).toEqual('8px');
                } finally {
                    iframe.style.width = originalWidth;
                }
            });

            it("Each main page section is a card without an outer shell card", async () => {
                const container = iFrameDocument.querySelector('.container');
                const cards = [...iFrameDocument.querySelectorAll('.container > section.section, .container > section.summary')];
                const cardBackground = iFrameDocument.defaultView.getComputedStyle(cards[0]).backgroundColor;

                expect(cards.length).toEqual(5);
                expect(iFrameDocument.defaultView.getComputedStyle(container).backgroundColor).toEqual('rgba(0, 0, 0, 0)');
                expect(cards.every(card => iFrameDocument.defaultView.getComputedStyle(card).backgroundColor === cardBackground)).toBeTrue();
                expect(iFrameDocument.querySelector('.summary h2').textContent).toEqual('Contribution Summary');
                expect(iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector('.summary-card')).backgroundImage !== 'none').toBeTrue();
                expect(iFrameDocument.querySelectorAll('.summary-grid .summary-card').length).toEqual(6);
            });

            it("Assumptions callout shows model rates and updates years until NPA with DOB", async () => {
                await seedStateAndReload(BASE_STATE);
                expect(iFrameDocument.querySelector('#assumption-callout-heading').textContent).toEqual('How Alpha is modelled');
                expect(iFrameDocument.querySelector('#scheme-accrual-rate').textContent).toEqual('2.32%');
                expect(iFrameDocument.querySelector('#normal-pension-age').textContent).toEqual('68');

                const yearsBeforeDobChange = Number(iFrameDocument.querySelector('#years-until-npa').textContent);
                changeDob('1975-01-01');
                expect(Number(iFrameDocument.querySelector('#years-until-npa').textContent)).toEqual(yearsBeforeDobChange - 5);
            });

            it("Data source disclosure shows common data and selected added-pension vintages", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [
                        { year: 2020, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 1000 },
                        { year: 2023, actuaryVersion: '2025-02', type: 'dependants', period: 'month', added: 100 }
                    ]
                });

                const disclosure = iFrameDocument.querySelector('.data-sources');
                disclosure.open = true;
                const sources = [...iFrameDocument.querySelectorAll('#data-sources-list li')];
                const sourceText = sources.map(source => source.textContent).join(' ');

                expect(sources.length).toEqual(6);
                expect(sourceText.includes('Office for National Statistics')).toBeTrue();
                expect(sourceText.includes('Civil Service Pensions')).toBeTrue();
                expect(sourceText.includes('2019-07')).toBeTrue();
                expect(sourceText.includes('2026-01')).toBeTrue();
                expect(sourceText.includes('Effective from: 2023-09-15')).toBeTrue();
                expect(sources.filter(source => source.textContent.includes('Self uses unisex factors.')).length).toEqual(2);
                expect(sourceText.includes('2016-04')).toBeFalse();
            });

            it("Identifies male Self factors in pre-2019 purchase sources", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    addedRows: [
                        { year: 2015, actuaryVersion: '2015-06', type: 'self', period: 'year', added: 100 },
                        { year: 2016, actuaryVersion: '2016-04', type: 'self', period: 'year', added: 100 },
                        { year: 2019, actuaryVersion: '2019-07', type: 'self', period: 'year', added: 100 }
                    ]
                });
                const sources = [...iFrameDocument.querySelectorAll('#data-sources-list li')];
                const maleSources = sources.filter(source => source.textContent.includes('Self uses male factors for all users; female factors are not used.'));
                const unisexSources = sources.filter(source => source.textContent.includes('Self uses unisex factors.'));
                expect(maleSources.length).toEqual(2);
                expect(unisexSources.length).toEqual(1);
                expect(maleSources.every(source => source.textContent.includes('periodical contribution factors'))).toBeTrue();
                expect(unisexSources.every(source => source.textContent.includes('periodical contribution factors'))).toBeTrue();
                removeAddedRow({ year: 2015, type: 'self', period: 'year' });
                removeAddedRow({ year: 2016, type: 'self', period: 'year' });
                const remainingSources = [...iFrameDocument.querySelectorAll('#data-sources-list li')];
                expect(remainingSources.some(source => source.textContent.includes('Self uses male factors'))).toBeFalse();
                expect(remainingSources.some(source => source.textContent.includes('Self uses unisex factors.'))).toBeTrue();
            });

            it("Future-dated salary rows show and clear the projection warning", async () => {
                await seedStateAndReload(BASE_STATE);
                const warning = iFrameDocument.querySelector('#future-projection-warning');
                expect(warning.hidden).toBeTrue();

                addSalaryRow(2090, 50000);
                expect(warning.hidden).toBeFalse();
                expect(warning.textContent.trim()).toEqual(`Projections use published CPI and GAD actuarial factors. Figures labelled in ${iframeWindow.Temporal.Now.plainDateISO().year} £ include future pension amounts without adjusting them back to that year.`);

                removeSalaryRow(2090);
                expect(warning.hidden).toBeTrue();
            });

            it("Pension forecast warns when late-retirement factors are unavailable", async () => {
                const storageKey = 'pensionCalculatorState';
                const previousState = localStorage.getItem(storageKey);
                localStorage.removeItem(storageKey);

                const forecastFrame = document.createElement('iframe');
                const loaded = waitForIframeLoad(forecastFrame);
                forecastFrame.src = '../quick-pension-forecast/index.html';
                document.body.appendChild(forecastFrame);

                try {
                    await loaded;
                    const forecastDocument = forecastFrame.contentDocument;
                    const forecastWindow = forecastFrame.contentWindow;
                    const pensionStartAge = forecastDocument.querySelector('#pension-start-age');
                    pensionStartAge.value = '69';
                    pensionStartAge.dispatchEvent(new forecastWindow.Event('input', { bubbles: true }));

                    const warning = forecastDocument.querySelector('#pension-start-age-warning');
                    expect(warning.hidden).toBeFalse();
                    expect(warning.textContent).toEqual('Late retirement reduction factors are unavailable above age 68.');
                    expect(forecastDocument.querySelector('#pension-forecast-value').textContent).toEqual('Unavailable');
                } finally {
                    forecastFrame.remove();
                    if (previousState === null) localStorage.removeItem(storageKey);
                    else localStorage.setItem(storageKey, previousState);
                }
            });

            it("Search and sort work together in the breakdown table", async () => {
                await seedStateAndReload({
                    ...SCENARIO_STATE,
                    salaryRows: [
                        { year: 2015, salary: 24407 },
                        { year: 2020, salary: 24407 },
                        { year: 2023, salary: 57131 }
                    ]
                });
                const searchInput = /** @type {HTMLInputElement} */ (
                    iFrameDocument.querySelector('#ts-search-wrapper-breakdown-table .ts-search-input')
                );

                searchInput.value = '£24,407';
                searchInput.dispatchEvent(new iframeWindow.Event('input', { bubbles: true }));

                const allRows = [...iFrameDocument.querySelectorAll('#breakdown-table tbody tr')];
                const matchingRows = allRows.filter(row => row.style.display !== 'none');
                expect(matchingRows.length).toEqual(2);
                expect(matchingRows.every(row => row.children[2].textContent.trim() === '£24,407')).toBeTrue();

                const ageHeader = iFrameDocument.querySelector('#breakdown-table thead th:nth-child(2)');
                ageHeader.click();
                ageHeader.click();

                const filteredAges = [...iFrameDocument.querySelectorAll('#breakdown-table tbody tr')]
                    .filter(row => row.style.display !== 'none')
                    .map(row => Number(row.children[1].textContent.trim()));
                expect(filteredAges.length).toEqual(2);
                expect(filteredAges.every((age, index) => index === 0 || filteredAges[index - 1] >= age)).toBeTrue();
                expect([...iFrameDocument.querySelectorAll('#breakdown-table tbody tr')]
                    .filter(row => row.style.display !== 'none')
                    .map(row => row.firstElementChild.textContent.trim())).toEqual(['20/21', '15/16']);
                expect(allRows.filter(row => row.style.display === 'none').length).toEqual(1);

                searchInput.value = '';
                searchInput.dispatchEvent(new iframeWindow.Event('input', { bubbles: true }));
                expect(allRows.every(row => row.style.display !== 'none')).toBeTrue();
            });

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
                expect(breakdownCell(2023, 'total', 'Total Pension (Nominal)')).toEqual('£2,270');
            });

            it("The overview cards show all predictable scenario totals", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);

                // Assert
                expect(overviewValue('total-salary')).toEqual('£81,538');
                expect(overviewValue('total-salary-contributions')).toEqual('£5,529');
                expect(overviewValue('total-added')).toEqual('£2,628');
                expect(overviewValue('total-combined')).toEqual('£2,632');
                expect(overviewValue('total-salary-pension')).toEqual('£2,356');
                expect(overviewValue('total-added-pension')).toEqual('£276');
            });

            it("Theme toggle updates the table and sticky header styling", async () => {
                await seedStateAndReload(SCENARIO_STATE);
                iFrameDocument.documentElement.setAttribute('data-theme', 'light');
                const waitForThemeStyles = () => new Promise(resolve => iFrameDocument.defaultView.requestAnimationFrame(() => {
                    iFrameDocument.defaultView.requestAnimationFrame(resolve);
                }));
                const assertThemeAndStickyStyles = theme => {
                    expect(iFrameDocument.documentElement.getAttribute('data-theme')).toEqual(theme);
                    const stickyHeader = iFrameDocument.querySelector('#breakdown-table thead th.sticky-year');
                    if (!stickyHeader) throw new Error('Could not find sticky breakdown header');

                    const expectedBackground = theme === 'dark' ? 'rgb(30, 36, 48)' : 'rgb(248, 250, 252)';
                    expect(iFrameDocument.defaultView.getComputedStyle(stickyHeader).backgroundColor).toEqual(expectedBackground);
                    assertStickyBreakdownHeaders();
                    assertStickyBreakdownCells();
                };

                await waitForThemeStyles();
                assertThemeAndStickyStyles('light');

                iFrameDocument.querySelector('#theme-toggle')?.click();
                await waitForThemeStyles();
                assertThemeAndStickyStyles('dark');

                iFrameDocument.querySelector('#theme-toggle')?.click();
                await waitForThemeStyles();
                assertThemeAndStickyStyles('light');
            });

            it("Theme persistence after reload", async () => {
                const previousTheme = localStorage.getItem('pensionCalculatorTheme');

                try {
                    await seedStateAndReload(SCENARIO_STATE);
                    iFrameDocument.querySelector('#theme-toggle').click();
                    const selectedTheme = iFrameDocument.documentElement.getAttribute('data-theme');

                    const reloaded = waitForIframeLoad(iframe);
                    iframe.contentWindow.location.reload();
                    await reloaded;
                    refreshFrameReferences();

                    expect(iFrameDocument.documentElement.getAttribute('data-theme')).toEqual(selectedTheme);
                } finally {
                    if (previousTheme === null) {
                        localStorage.removeItem('pensionCalculatorTheme');
                    } else {
                        localStorage.setItem('pensionCalculatorTheme', previousTheme);
                    }
                }
            });

            it("Mobile breakdown keeps only year and age sticky and scrolls column controls", async () => {
                await seedStateAndReload(SCENARIO_STATE);
                const originalWidth = iframe.style.width;
                iframe.style.width = '750px';
                await waitFor(() => iFrameDocument.defaultView.innerWidth <= 760);
                expect(iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector('#salary-table th')).fontSize).toEqual('12px');
                expect(iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector('#salary-table th')).paddingLeft).toEqual('5px');
                expect(iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector('#salary-table th')).paddingRight).toEqual('20px');
                expect(iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector('#added-table th')).whiteSpace).toEqual('normal');
                const yearHeader = iFrameDocument.querySelector('#added-table thead th:first-child');
                const amountHeader = iFrameDocument.querySelector('#added-table thead th:nth-child(5)');
                expect(iFrameDocument.defaultView.getComputedStyle(yearHeader.querySelector('.table-heading-full')).display).toEqual('inline');
                expect(iFrameDocument.defaultView.getComputedStyle(amountHeader.querySelector('.table-heading-full')).display).toEqual('inline');
                iframe.style.width = '560px';
                await waitFor(() => iFrameDocument.defaultView.matchMedia('(max-width: 570px)').matches);
                await waitFor(() => iFrameDocument.querySelector('#added-table .type').options[1].textContent === 'Dep.');
                expect(iFrameDocument.defaultView.getComputedStyle(yearHeader.querySelector('.table-heading-full')).display).toEqual('none');
                expect(iFrameDocument.defaultView.getComputedStyle(yearHeader.querySelector('.table-heading-mobile')).display).toEqual('inline');
                const addedTableWrapper = iFrameDocument.querySelector('#added-table').closest('.table-wrapper');
                expect(addedTableWrapper.scrollWidth <= addedTableWrapper.clientWidth).toBeTrue();
                iframe.style.width = '480px';
                expect(iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector('.breakdown-wrapper')).maxHeight === 'none').toBeFalse();

                try {
                    await waitFor(() => iFrameDocument.defaultView.matchMedia('(max-width: 520px)').matches);
                    const styles = selector => iFrameDocument.defaultView.getComputedStyle(iFrameDocument.querySelector(selector));

                    expect(styles('#breakdown-table tbody .sticky-year').position).toEqual('sticky');
                    expect(styles('#breakdown-table tbody .sticky-age').position).toEqual('sticky');
                    expect(styles('#breakdown-table tbody .sticky-salary').position).toEqual('static');
                    expect(styles('#breakdown-table tbody .sticky-cpi').position).toEqual('static');
                    expect(styles('#breakdown-table tbody .sticky-age').borderRightWidth).toEqual(renderedBorderWidth(1));
                    expect(styles('#breakdown-table tbody .sticky-cpi').borderRightWidth).toEqual('0px');
                    expect(styles('#breakdown-table thead th.sticky-salary').position).toEqual('sticky');
                    expect(styles('#breakdown-table thead th.sticky-salary').left).toEqual('auto');

                    const controls = iFrameDocument.querySelector('#breakdown-column-controls');
                    expect(iFrameDocument.defaultView.getComputedStyle(controls).flexWrap).toEqual('nowrap');
                    expect(iFrameDocument.defaultView.getComputedStyle(controls).overflowX).toEqual('auto');
                    expect(iFrameDocument.defaultView.getComputedStyle(controls.firstElementChild).flexShrink).toEqual('0');
                    expect(controls.scrollWidth > controls.clientWidth).toBeTrue();
                    const breakdownWrapper = iFrameDocument.querySelector('.breakdown-wrapper');
                    expect(styles('.breakdown-wrapper').maxHeight === 'none').toBeFalse();
                    expect(breakdownWrapper.scrollHeight <= breakdownWrapper.clientHeight).toBeTrue();
                    expect(styles('body').scrollbarWidth).toEqual('thin');
                    expect(styles('.table-wrapper').scrollbarWidth).toEqual('thin');
                    expect(styles('#breakdown-column-controls').scrollbarWidth).toEqual('thin');
                    const scrollbarWidth = element => iFrameDocument.defaultView.getComputedStyle(element, '::-webkit-scrollbar').width;
                    expect(scrollbarWidth(iFrameDocument.body)).toEqual('6px');
                    expect(scrollbarWidth(iFrameDocument.querySelector('.breakdown-wrapper'))).toEqual('6px');
                    expect(scrollbarWidth(controls)).toEqual('6px');

                    const addedType = [...iFrameDocument.querySelectorAll('#added-table .type')]
                        .find(select => select.value === 'dependants');
                    expect(styles('#added-table thead th').whiteSpace).toEqual('normal');
                    expect(styles('#salary-table thead th').fontSize).toEqual('12px');
                    expect(styles('#added-table thead th').fontSize).toEqual('12px');
                    expect(Number.parseFloat(iFrameDocument.defaultView.getComputedStyle(addedType).width) <= 72).toBeTrue();
                    expect(addedType.options[1].textContent).toEqual('Dep.');
                    expect(addedType.title).toEqual('Dependants');
                    expect(addedType.getAttribute('aria-label')).toEqual('Contribution type: Dependants');
                    expect(addedTableWrapper.scrollWidth <= addedTableWrapper.clientWidth).toBeTrue();
                    expect(iFrameDocument.defaultView.getComputedStyle(yearHeader.querySelector('.table-heading-mobile')).display).toEqual('inline');
                    expect(iFrameDocument.defaultView.getComputedStyle(amountHeader.querySelector('.table-heading-mobile')).display).toEqual('inline');
                } finally {
                    iframe.style.width = originalWidth;
                }
            });

            it("Invalid DOB falls back to the default without changing the calculated age", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);

                // Act
                changeDob('');

                // Assert
                expect(iFrameDocument.querySelector('#dob').value).toEqual('');
                expect(breakdownCell(2023, 'info', 'Age')).toEqual('43');
            });

            it("Negative CPI is rejected and reported", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                // Act
                changeCpi('-1');

                // Assert
                await waitFor(() => toastMessages().length > 0);
                expect(toastMessages().some(message => message.includes('Settings could not be saved'))).toBeTrue();

                // Correct the invalid value with a decimal and verify it is accepted.
                changeCpi('2.5');
                expect(iFrameDocument.querySelector('#cpi').checkValidity()).toBeTrue();
                expect(iFrameDocument.querySelector('#cpi').validity.stepMismatch).toBeFalse();
                expect(toastMessages().some(message => message.includes('Settings could not be saved'))).toBeFalse();
            });

            it("Browser storage unavailable shows a save error without blocking edits", async () => {
                await seedStateAndReload(BASE_STATE);
                const originalSetItem = iframeWindow.Storage.prototype.setItem;
                iframeWindow.Storage.prototype.setItem = function (key, value) {
                    if (key === iframe.dataset.storageKey) {
                        throw new iframeWindow.DOMException('Storage quota exceeded', 'QuotaExceededError');
                    }
                    return originalSetItem.call(this, key, value);
                };

                try {
                    changeCpi('2.5');
                    await waitFor(() => toastMessages().some(message => message.includes('Settings could not be saved')));

                    expect(iFrameDocument.querySelector('#cpi').value).toEqual('2.5');
                    expect(toastMessages().filter(message => message.includes('Settings could not be saved')).length).toEqual(1);
                } finally {
                    iframeWindow.Storage.prototype.setItem = originalSetItem;
                }
            });

            it("Negative salary and added-pension row values are rejected", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                // Act
                addSalaryRow(2027, -1);

                // Assert
                await waitFor(() => toastMessages().length > 0);
                const salaryAlerts = toastMessages();
                if (!salaryAlerts.some(message => message.includes('Settings could not be saved'))) {
                    throw new Error(`Negative salary alerts: ${JSON.stringify(salaryAlerts)}`);
                }

                // Arrange

                // Act
                addAddedRow({ year: 2027, actuaryVersion: '2019-07', type: 'self', period: 'year', added: -1 });

                // Assert
                await waitFor(() => toastMessages().some(message => message.includes('Settings could not be saved')));
                const addedValidationAlert = toastMessages().find(message =>
                    message.includes('Settings could not be saved')
                );
                if (!addedValidationAlert) {
                    throw new Error(`Negative added-pension alerts: ${JSON.stringify(toastMessages())}`);
                }
            });

            it("Repeated invalid edits show only one unsaved-settings alert", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                addSalaryRow(2027, -1);
                const salaryInput = /** @type {HTMLInputElement} */ (
                    iFrameDocument.querySelector('#salary-table tbody tr:last-child input.salary')
                );

                // Act
                salaryInput.value = '-10';
                dispatchInput(salaryInput);

                // Assert
                const saveAlerts = toastMessages().filter(message => message.includes('Settings could not be saved'));
                expect(saveAlerts.length).toEqual(1);
            });

            it("Whole values remain valid after correcting a negative value during 100-step editing", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                addSalaryRow(2027, -1);
                const salaryInput = /** @type {HTMLInputElement} */ (
                    iFrameDocument.querySelector('#salary-table tbody tr:last-child input.salary')
                );

                // Simulate a stepper press, then replace the negative value with a valid whole amount.
                salaryInput.dispatchEvent(new iframeWindow.MouseEvent('mousedown', { bubbles: true }));
                salaryInput.value = '43';

                // Act
                salaryInput.dispatchEvent(new iframeWindow.Event('input', { bubbles: true }));

                // Assert
                expect(salaryInput.step).toEqual('1');
                expect(salaryInput.checkValidity()).toBeTrue();
                expect(salaryInput.validity.stepMismatch).toBeFalse();
                expect(iFrameDocument.querySelector('#salary-table tbody tr:last-child .field-error.is-visible') === null).toBeTrue();
            });

            it("Changing CPI updates future CPI and present-value breakdowns", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                addSalaryRow(2027, 65000);

                // Assert baseline
                const baselineCpi = breakdownCell(2027, 'info', 'CPI');
                const baselineCloseSp = breakdownCell(2027, 'sp', 'Close SP');
                const baselineSpPresent = breakdownCell(2027, 'spPresent', 'SP Added');
                const baselineTotalPresent = breakdownCell(2027, 'total', 'Total Pension');

                // Act
                changeCpi('2.5');

                // Assert recalculation
                const changedCpi = breakdownCell(2027, 'info', 'CPI');
                const changedCloseSp = breakdownCell(2027, 'sp', 'Close SP');
                const changedSpPresent = breakdownCell(2027, 'spPresent', 'SP Added');
                const changedTotalPresent = breakdownCell(2027, 'total', 'Total Pension');

                if (baselineCpi !== '0.0' || baselineCloseSp !== '£2,074' || baselineSpPresent !== '£1,508' || baselineTotalPresent !== '£2,321'
                    || changedCpi !== '2.5' || changedCloseSp !== '£2,125' || changedSpPresent !== '£1,508' || changedTotalPresent !== '£2,321') {
                    throw new Error(`CPI values: baseline CPI=${baselineCpi}, close SP=${baselineCloseSp}, SP present=${baselineSpPresent}, total present=${baselineTotalPresent}; changed CPI=${changedCpi}, close SP=${changedCloseSp}, SP present=${changedSpPresent}, total present=${changedTotalPresent}`);
                }
            });

            it("Changing DOB changes the calculated age and pension values", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);

                // Assert baseline
                const baselineAge = breakdownCell(2023, 'info', 'Age');
                const baselineCloseAp = breakdownCell(2023, 'apTotal', 'Close AP');
                const baselineCombined = overviewValue('total-combined');

                // Act
                changeDob('1975-01-01');

                // Assert recalculation
                const changedAge = breakdownCell(2023, 'info', 'Age');
                const changedCloseAp = breakdownCell(2023, 'apTotal', 'Close AP');
                const changedCombined = overviewValue('total-combined');

                if (baselineAge !== '43' || baselineCloseAp !== '£253' || baselineCombined !== '£2,632'
                    || changedAge !== '48' || changedCloseAp !== '£231' || changedCombined !== '£2,609') {
                    throw new Error(`DOB values: baseline age=${baselineAge}, close AP=${baselineCloseAp}, combined=${baselineCombined}; changed age=${changedAge}, close AP=${changedCloseAp}, combined=${changedCombined}`);
                }
            });

            it("Row highlighting works across sticky and non-sticky cells", async () => {
                // Arrange
                await seedStateAndReload(SCENARIO_STATE);
                const row = iFrameDocument.querySelector('#breakdown-table tbody tr');
                if (!row) throw new Error('Could not find a breakdown table row');

                // Act
                row.click();

                // Assert selected
                expect(row.classList.contains('table-row-selected')).toBeTrue();

                const cells = Array.from(row.querySelectorAll('td'));
                for (const cell of cells) {
                    const styles = iFrameDocument.defaultView.getComputedStyle(cell);
                    if (!styles.backgroundImage.includes('rgba(99, 102, 241, 0.14)')) {
                        throw new Error(`Selected row cell missing indigo tint: ${styles.backgroundImage}`);
                    }
                    if (!styles.boxShadow.includes('0px 1px 0px 0px inset')
                        || !styles.boxShadow.includes('0px -1px 0px 0px inset')) {
                        throw new Error(`Selected row cell missing inset horizontal borders: ${styles.boxShadow}`);
                    }
                }

                const firstCellStyles = iFrameDocument.defaultView.getComputedStyle(cells[0]);
                const lastCellStyles = iFrameDocument.defaultView.getComputedStyle(cells[cells.length - 1]);
                if (!firstCellStyles.boxShadow.includes('1px 0px 0px 0px inset')) {
                    throw new Error(`First selected cell missing left inset cap: ${firstCellStyles.boxShadow}`);
                }
                if (!lastCellStyles.boxShadow.includes('-1px 0px 0px 0px inset')) {
                    throw new Error(`Last selected cell missing right inset cap: ${lastCellStyles.boxShadow}`);
                }

                // Act
                row.click();

                // Assert deselected
                expect(row.classList.contains('table-row-selected')).toBeFalse();
            });

            it("Multiple breakdown rows can be selected independently", async () => {
                await seedStateAndReload(SCENARIO_STATE);
                const rows = [...iFrameDocument.querySelectorAll('#breakdown-table tbody tr')];

                rows[0].click();
                rows[1].click();
                expect(rows[0].classList.contains('table-row-selected')).toBeTrue();
                expect(rows[1].classList.contains('table-row-selected')).toBeTrue();

                rows[0].click();
                expect(rows[0].classList.contains('table-row-selected')).toBeFalse();
                expect(rows[1].classList.contains('table-row-selected')).toBeTrue();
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

        describe("Column controls and headers", () => {
            it("Keeps breakdown headers visible during vertical and horizontal scrolling", async () => {
                await seedStateAndReload({
                    ...BASE_STATE,
                    salaryRows: Array.from({ length: 36 }, (_, index) => ({ year: 2015 + index, salary: 40000 }))
                });
                const originalWidth = iframe.style.width;
                const wrapper = iFrameDocument.querySelector('.breakdown-wrapper');
                try {
                    for (const width of [700, 480]) {
                        iframe.style.width = `${width}px`;
                        await waitFor(() => iframeWindow.innerWidth === width);
                        expect(wrapper.scrollHeight > wrapper.clientHeight).toBeTrue();
                        wrapper.scrollTo({ top: 250, left: 200, behavior: 'instant' });
                        await waitFor(() => wrapper.scrollTop > 0 && wrapper.scrollLeft > 0);
                        await new Promise(resolve => iframeWindow.requestAnimationFrame(() => iframeWindow.requestAnimationFrame(resolve)));

                        const stickyHeader = iFrameDocument.querySelector('#breakdown-table thead th.sticky-year');
                        const otherHeader = iFrameDocument.querySelector('#breakdown-table thead th.total');
                        const rowCell = iFrameDocument.querySelector('#breakdown-table tbody .sticky-year');
                        const top = wrapper.getBoundingClientRect().top + wrapper.clientTop;
                        expect(Math.abs(stickyHeader.getBoundingClientRect().top - top) < 1).toBeTrue();
                        expect(Math.abs(otherHeader.getBoundingClientRect().top - top) < 1).toBeTrue();
                        expect(Math.abs(stickyHeader.getBoundingClientRect().left - wrapper.getBoundingClientRect().left - wrapper.clientLeft) < 1).toBeTrue();
                        expect(Number(iframeWindow.getComputedStyle(stickyHeader).zIndex) > Number(iframeWindow.getComputedStyle(rowCell).zIndex)).toBeTrue();
                        expect(Number(iframeWindow.getComputedStyle(otherHeader).zIndex) > Number(iframeWindow.getComputedStyle(rowCell).zIndex)).toBeTrue();
                        if (width === 480) {
                            const scrollingHeader = iFrameDocument.querySelector('#breakdown-table thead th.sticky-cpi');
                            expect(Number(iframeWindow.getComputedStyle(stickyHeader).zIndex) > Number(iframeWindow.getComputedStyle(scrollingHeader).zIndex)).toBeTrue();
                        }
                    }
                } finally {
                    iframe.style.width = originalWidth;
                    wrapper.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                }
            });

            it("Uses unambiguous headers with the current year, not the last entered year", async () => {
                await seedStateAndReload(SCENARIO_STATE);
                const year = iframeWindow.Temporal.Now.plainDateISO().year;
                const expected = {
                    sp: ['Open SP', 'SP Added', 'SP CPI Rise', 'Close SP'],
                    spPresent: [`SP Added (${year} £)`, `Close SP (${year} £)`],
                    apTotal: ['Open AP', 'AP Contrib.', 'AP Bought', 'AP CPI Rise', 'Close AP'],
                    apPresent: [`AP Bought (${year} £)`, `Close AP (${year} £)`],
                    apSelf: ['Open AP (Self)', 'Self Contrib.', 'Self AP Bought', 'Self CPI Rise', 'Close AP (Self)'],
                    apDependants: ['Open AP (Dep.)', 'Dep. Contrib.', 'Dep. AP Bought', 'Dep. CPI Rise', 'Close AP (Dep.)'],
                    total: [`Total Added (${year} £)`, `Total Pension (${year} £)`, 'Total Pension (Nominal)']
                };
                for (const [group, labels] of Object.entries(expected)) {
                    const actual = [...iFrameDocument.querySelectorAll(`#breakdown-table thead th.${group}`)]
                        .map(header => header.textContent.trim());
                    expect(actual).toEqual(labels);
                }
            });

            it("Lists every breakdown column group as a checkbox control", async () => {
                // Assert
                const expectedLabels = {
                    info: 'Info',
                    sp: 'Salary Pension',
                    spPresent: `SP (${iframeWindow.Temporal.Now.plainDateISO().year} £)`,
                    apTotal: 'AP Total',
                    apPresent: `AP (${iframeWindow.Temporal.Now.plainDateISO().year} £)`,
                    apSelf: 'AP Self',
                    apDependants: 'AP Dependants',
                    total: 'Totals'
                };

                const entries = columnControlEntries();
                if (entries.length !== Object.keys(expectedLabels).length) {
                    throw new Error(`Expected ${Object.keys(expectedLabels).length} column controls, got ${entries.length}`);
                }

                for (const [group, label] of Object.entries(expectedLabels)) {
                    const actual = entries.find(entry => entry.group === group)?.label;
                    if (actual !== label) {
                        throw new Error(`Column control ${group}: expected ${JSON.stringify(label)}, got ${JSON.stringify(actual)}`);
                    }
                }

                if (iFrameDocument.querySelector('.table-legend')) {
                    throw new Error('The separate table legend is still present');
                }
            });

            it("Each control has breakdown columns under the same group", async () => {
                // Assert
                for (const entry of columnControlEntries()) {
                    expect(iFrameDocument.querySelectorAll(`#breakdown-table thead th.${entry.group}`).length).toBeGreaterThan(0);
                }
            });

            it("Hiding a column group updates the checkbox and table columns", async () => {
                // Act
                toggleGroup('apSelf', false);

                // Assert
                expect(columnControlChecked('apSelf')).toBeFalse();
                expect(breakdownGroupVisible('apSelf')).toBeFalse();
                expect(breakdownGroupVisible('apTotal')).toBeTrue();
            });

            it("Showing a hidden column group restores its table columns", async () => {
                // Arrange
                toggleGroup('apSelf', false);

                // Act
                toggleGroup('apSelf', true);

                // Assert
                expect(columnControlChecked('apSelf')).toBeTrue();
                expect(breakdownGroupVisible('apSelf')).toBeTrue();
            });

            it("Sticky info headers and data cells stay visually on top with flush edges and distinct category borders on scroll", async () => {
                await seedStateAndReload(SCENARIO_STATE);

                const table = /** @type {HTMLTableElement} */ (iFrameDocument.querySelector('#breakdown-table'));
                if (!table) throw new Error('Could not find #breakdown-table');

                const wrapper = /** @type {HTMLElement} */ (
                    iFrameDocument.querySelector('.breakdown-wrapper') || table.parentElement
                );

                await waitFor(() => iFrameDocument.querySelectorAll('#breakdown-table tbody tr').length > 0);
                expect(iFrameDocument.defaultView.getComputedStyle(table).borderCollapse).toBe('separate');
                expect(iFrameDocument.defaultView.getComputedStyle(table.tHead.rows[0].cells[0]).top).toEqual('0px');

                const previousStyles = {
                    maxWidth: wrapper.style.maxWidth,
                    overflowX: wrapper.style.overflowX
                };

                try {
                    wrapper.style.maxWidth = '500px';
                    wrapper.style.overflowX = 'auto';

                    await scrollBreakdownTableHorizontally(wrapper, 250);

                    assertStickyBreakdownHeaders();
                    assertStickyBreakdownCells();
                    assertDistinctCategoryHeaderBorders();
                } finally {
                    wrapper.style.maxWidth = previousStyles.maxWidth;
                    wrapper.style.overflowX = previousStyles.overflowX;
                    wrapper.scrollLeft = 0;
                }
            });



        });

        describe("Import and export", () => {
            it("Imports, reloads and exports multiple lump sums in the same year", async () => {
                await seedStateAndReload(BASE_STATE);
                const state = {
                    ...BASE_STATE,
                    addedRows: [
                        { year: 2019, actuaryVersion: '2019-07', type: 'self', period: 'lump', added: 1000 },
                        { year: 2019, actuaryVersion: '2019-07', type: 'dependants', period: 'lump', added: 500 }
                    ]
                };
                selectImportFile(JSON.stringify(state));
                await waitFor(() => toastMessages().includes('Settings imported successfully!'));
                const reloaded = waitForIframeLoad(iframe);
                iframe.contentWindow.location.reload();
                await reloaded;
                refreshFrameReferences();
                const capture = captureExport();
                iFrameDocument.querySelector('#export-btn').click();
                const exported = JSON.parse(await capture.blob.text());
                expect(exported.addedRows.map(addedFields)).toEqual(state.addedRows);
                expect(iFrameDocument.querySelector('#lump-sum-date-warning').hidden).toBeFalse();
            });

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
                // Act
                selectImportFile(JSON.stringify(SCENARIO_STATE));
                await waitFor(() => toastMessages().length > 0);

                // Assert
                const successMessages = toastMessages();
                if (!successMessages.includes('Settings imported successfully!')) {
                    throw new Error(`Valid import toast missing: ${JSON.stringify(successMessages)}`);
                }
                expect(breakdownRowCount()).toEqual(2);
                expect(overviewValue('total-salary')).toEqual('£81,538');
                expect(overviewValue('total-added-pension')).toEqual('£276');
                expect(overviewValue('total-combined')).toEqual('£2,632');
                expect(breakdownCell(2023, 'total', 'Total Pension')).toEqual('£2,632');
            });

            it("Exporting after importing returns the imported rows unchanged", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                selectImportFile(JSON.stringify(SCENARIO_STATE));
                await waitFor(() => toastMessages().length > 0);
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
                const invalidState = {
                    ...SCENARIO_STATE,
                    addedRows: [{ ...SCENARIO_STATE.addedRows[0], type: 'spouse' }]
                };

                // Act
                selectImportFile(JSON.stringify(invalidState));
                await waitFor(() => toastMessages().length > 0);

                // Assert
                expect(toastMessages().some(message => message.includes('imported file could not be used'))).toBeTrue();
                expect(overviewValue('total-salary')).toEqual('£24,407');
                expect(breakdownRowCount()).toEqual(1);
            });

            it("Importing a file that is not JSON shows an error and keeps the current rows", async () => {
                // Arrange
                await seedStateAndReload(BASE_STATE);
                // Act
                selectImportFile('this is not json');
                await waitFor(() => toastMessages().length > 0);

                // Assert
                const malformedMessages = toastMessages();
                if (!malformedMessages.includes('The imported file could not be used.')) {
                    throw new Error(`Malformed import toast missing: ${JSON.stringify(malformedMessages)}`);
                }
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
    iframe.src = `../alpha-pension-forecaster/index.html?storageKey=${encodeURIComponent(storageKey)}`;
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

function removeSalaryRow(year) {
    const rows = [...iFrameDocument.querySelectorAll('#salary-table tbody tr')];
    const row = rows.find(item => item.querySelector('input.year')?.value === String(year));
    if (!row) throw new Error(`No salary row found for ${year}`);

    row.querySelector('button.remove-row')?.click();
}

function removeAddedRow({ year, type, period }) {
    const rows = [...iFrameDocument.querySelectorAll('#added-table tbody tr')];
    const row = rows.find(item =>
        item.querySelector('input.year')?.value === String(year)
        && item.querySelector('select.type')?.value === type
        && item.querySelector('select.period')?.value === period
    );
    if (!row) throw new Error(`No added-pension row found for ${year}, ${type}, ${period}`);

    row.querySelector('button.remove-row')?.click();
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

function changeCpi(cpi) {
    const input = /** @type {HTMLInputElement} */ (iFrameDocument.querySelector('#cpi'));
    input.value = cpi;
    dispatchInput(input);
}

function changeDob(dob) {
    const input = /** @type {HTMLInputElement} */ (iFrameDocument.querySelector('#dob'));
    input.value = dob;
    dispatchInput(input);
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

function columnControlEntries() {
    return [...iFrameDocument.querySelectorAll('#breakdown-column-controls .column-toggle')]
        .map(label => ({ group: label.dataset.columnGroup, label: label.textContent.trim() }));
}

function columnControlChecked(group) {
    return /** @type {HTMLInputElement} */ (iFrameDocument.querySelector(`input[data-column-group="${group}"]`)).checked;
}

function toggleGroup(group, visible) {
    const input = /** @type {HTMLInputElement} */ (iFrameDocument.querySelector(`input[data-column-group="${group}"]`));
    if (input.checked !== visible) input.click();
}

async function scrollBreakdownTableHorizontally(wrapper, desiredLeft) {
    const targetScroll = Math.min(desiredLeft, wrapper.scrollWidth - wrapper.clientWidth);
    if (targetScroll <= 50) throw new Error(`Not enough horizontal overflow: ${wrapper.scrollWidth}px table, ${wrapper.clientWidth}px viewport`);

    wrapper.scrollTo({ left: targetScroll, behavior: 'instant' });
    await waitFor(() => Math.abs(wrapper.scrollLeft - targetScroll) < 2);
    await new Promise(resolve => iFrameDocument.defaultView.requestAnimationFrame(() => {
        iFrameDocument.defaultView.requestAnimationFrame(resolve);
    }));
}

function stickyBreakdownClasses() {
    return ['sticky-year', 'sticky-age', 'sticky-salary', 'sticky-cpi'];
}

function renderedBorderWidth(width) {
    const element = iFrameDocument.createElement('div');
    element.style.borderTop = `${width}px solid`;
    iFrameDocument.body.appendChild(element);
    const result = iFrameDocument.defaultView.getComputedStyle(element).borderTopWidth;
    element.remove();
    return result;
}

function assertStickyBreakdownHeaders() {
    const stickyClasses = stickyBreakdownClasses();
    const expectedBorderWidth = renderedBorderWidth(3);
    const stickyHeaders = stickyClasses.map(className => {
        const header = /** @type {HTMLElement} */ (
            iFrameDocument.querySelector(`#breakdown-table thead th.${className}`)
        );
        if (!header) throw new Error(`Missing sticky header .${className}`);
        return header;
    });

    for (let i = 0; i < stickyHeaders.length; i++) {
        const header = stickyHeaders[i];
        const rect = header.getBoundingClientRect();
        const styles = iFrameDocument.defaultView.getComputedStyle(header);

        if (styles.borderTopWidth !== expectedBorderWidth
            || styles.borderTopColor !== 'rgb(148, 163, 184)'
            || styles.backgroundColor === 'transparent'
            || styles.backgroundColor === 'rgba(0, 0, 0, 0)') {
            throw new Error(`Sticky header ${stickyClasses[i]}: border=${styles.borderTop}, background=${styles.backgroundColor}, z=${styles.zIndex}`);
        }

        if (parseInt(styles.zIndex, 10) < 20) {
            throw new Error(`Sticky header ${stickyClasses[i]} z-index is ${styles.zIndex}`);
        }

        if (i > 0) {
            const previousRect = stickyHeaders[i - 1].getBoundingClientRect();
            if (Math.abs(rect.left - previousRect.right) >= 0.5) {
                throw new Error(`Sticky header edges do not flush: ${stickyClasses[i]} starts at ${rect.left}, previous ends at ${previousRect.right}`);
            }
        }
    }
}

function assertStickyBreakdownCells() {
    const firstRow = iFrameDocument.querySelector('#breakdown-table tbody tr');
    if (!firstRow) throw new Error('Missing first breakdown table row');

    const stickyClasses = stickyBreakdownClasses();
    const stickyCells = stickyClasses.map(className => {
        const cell = /** @type {HTMLElement} */ (firstRow.querySelector(`td.${className}`));
        if (!cell) throw new Error(`Missing sticky body cell .${className}`);
        return cell;
    });

    for (let i = 0; i < stickyCells.length; i++) {
        const cell = stickyCells[i];
        const rect = cell.getBoundingClientRect();
        const styles = iFrameDocument.defaultView.getComputedStyle(cell);
        const backgroundMatch = styles.backgroundColor.match(/rgba?\(\d+,\s*\d+,\s*\d+(?:,\s*([\d.]+))?\)/);
        const alpha = backgroundMatch && backgroundMatch[1] !== undefined
            ? parseFloat(backgroundMatch[1])
            : 1;

        if (styles.backgroundColor === 'transparent' || alpha !== 1) {
            throw new Error(`Sticky cell ${stickyClasses[i]}: background=${styles.backgroundColor}, z=${styles.zIndex}`);
        }

        if (parseInt(styles.zIndex, 10) < 7) {
            throw new Error(`Sticky cell ${stickyClasses[i]} z-index is ${styles.zIndex}`);
        }

        if (i > 0) {
            const previousRect = stickyCells[i - 1].getBoundingClientRect();
            if (Math.abs(rect.left - previousRect.right) >= 0.5) {
                throw new Error(`Sticky cell edges do not flush: ${stickyClasses[i]} starts at ${rect.left}, previous ends at ${previousRect.right}`);
            }
        }
    }
}

function assertDistinctCategoryHeaderBorders() {
    const seenCategoryColors = new Set();
    const categoryGroups = ['sp', 'spPresent', 'apTotal', 'apPresent', 'apSelf', 'apDependants', 'total'];
    const expectedBorderWidth = renderedBorderWidth(3);

    for (const group of categoryGroups) {
        const headers = Array.from(iFrameDocument.querySelectorAll(`#breakdown-table thead th.${group}`));

        for (const header of headers) {
            if (/** @type {HTMLElement} */ (header).hidden) continue;

            const styles = iFrameDocument.defaultView.getComputedStyle(header);
            if (styles.borderTopWidth !== expectedBorderWidth
                || styles.borderTopColor === 'rgb(148, 163, 184)'
                || styles.borderTopColor === 'rgba(0, 0, 0, 0)') {
                throw new Error(`Scrolling ${group} header: border=${styles.borderTop}`);
            }

            seenCategoryColors.add(styles.borderTopColor);
        }
    }

    if (seenCategoryColors.size !== categoryGroups.length) {
        throw new Error(`Expected ${categoryGroups.length} distinct category border colors, found ${seenCategoryColors.size}`);
    }
}

function breakdownGroupVisible(group) {
    const headers = [...iFrameDocument.querySelectorAll(`#breakdown-table thead th.${group}`)];
    return headers.some(header => !header.hidden && iFrameDocument.defaultView.getComputedStyle(header).display !== 'none');
}

function yearLabel(year) {
    return `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`;
}

// Current-year value headers include the year and currency after their labels.
function columnIndex(group, label) {
    const headers = [...iFrameDocument.querySelectorAll('#breakdown-table thead th')];
    const index = headers.findIndex(th =>
        th.classList.contains(group) && th.textContent.trim().replace(/\s\(\d{4} £\)$/, '') === label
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

function toastMessages() {
    return [...iFrameDocument.querySelectorAll('.toast-message')]
        .map(message => message.textContent.trim());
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


