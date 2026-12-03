/**
 * Saves, loads, imports and exports the historic salary settings.
 * Functions return a result object, and the page decides what to show the user.
 * @import { AddedRow, HistoricSalaryState, SalaryRow, Settings } from './types.js'
 */
import { STATE_VERSION } from './constants.js';
import { formatValidationErrors, validateHistoricSalaryState } from './state-validation.js';

/**
 * @typedef {{ ok: true, state: HistoricSalaryState } | { ok: false, message: string }} LoadResult
 * @typedef {{ ok: true } | { ok: false, message: string }} ActionResult
 */

/**
 * @param {SalaryRow[]} salaryRows
 * @param {AddedRow[]} addedRows
 * @param {Settings} settings
 * @returns {HistoricSalaryState}
 */
export function createState(salaryRows, addedRows, settings) {
    return {
        version: STATE_VERSION,
        salaryRows,
        addedRows,
        settings: {
            dob: settings.dob.toString(),
            cpi: settings.cpi
        }
    };
}

/**
 * Saves the state under `storageKey`. Invalid states are not saved.
 * @param {string} storageKey
 * @param {HistoricSalaryState} state
 */
export function saveState(storageKey, state) {
    const validation = validateHistoricSalaryState(state);

    if (!validation.valid) {
        console.error('Refusing to save invalid historic salary state', validation.errors);
        return;
    }

    try {
        localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (error) {
        console.error('Failed to save historic salary state', error);
    }
}

/**
 * Reads the saved state. Returns `null` when nothing has been saved.
 * @param {string} storageKey
 * @returns {LoadResult | null}
 */
export function loadState(storageKey) {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return null;

    try {
        const parsed = JSON.parse(saved);
        const validation = validateHistoricSalaryState(parsed);

        if (!validation.valid) {
            console.warn('Invalid saved historic salary state', validation.errors);
            return {
                ok: false,
                message: `Your saved settings appear to be invalid and could not be loaded.\n\n${formatValidationErrors(validation.errors)}`
            };
        }

        return { ok: true, state: /** @type {HistoricSalaryState} */ (parsed) };
    } catch (error) {
        console.warn('Failed to load historic salary state', error);
        return { ok: false, message: 'Your saved settings could not be loaded because they are not valid JSON.' };
    }
}

/**
 * Validates the text of an imported backup and, if valid, saves it under `storageKey`.
 * @param {string} storageKey
 * @param {string} text The file contents.
 * @returns {ActionResult}
 */
export function importState(storageKey, text) {
    try {
        const parsedState = JSON.parse(text);
        const validation = validateHistoricSalaryState(parsedState);

        if (!validation.valid) {
            return {
                ok: false,
                message: `The imported file is not a valid pension settings backup.\n\n${formatValidationErrors(validation.errors)}`
            };
        }

        localStorage.setItem(storageKey, JSON.stringify(parsedState));
        return { ok: true };
    } catch (err) {
        console.error(err);
        return { ok: false, message: 'Invalid file format. Please upload a valid JSON backup.' };
    }
}

/**
 * Downloads the saved state as a pretty-printed JSON file.
 * @param {string} storageKey
 * @returns {ActionResult}
 */
export function exportState(storageKey) {
    const saved = localStorage.getItem(storageKey);

    if (!saved) {
        return { ok: false, message: 'No settings found to export.' };
    }

    try {
        const state = JSON.parse(saved);
        const validation = validateHistoricSalaryState(state);

        if (!validation.valid) {
            return {
                ok: false,
                message: `Your saved settings appear to be invalid and cannot be exported.\n\n${formatValidationErrors(validation.errors)}`
            };
        }

        const fileDate = new Date().toISOString().split('T')[0];
        downloadJson(`pension-settings-${fileDate}.json`, JSON.stringify(state, null, 2));
        return { ok: true };
    } catch (error) {
        console.error('Failed to export state', error);
        return { ok: false, message: 'There was an error generating the export file.' };
    }
}

/**
 * @param {string} filename
 * @param {string} json
 */
function downloadJson(filename, json) {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;

    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    URL.revokeObjectURL(url);
}
