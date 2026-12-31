/**
 * Validation for imported or loaded historic salary state.
 * @import { ValidationResult } from './types.js'
 */
import {
    ADDED_PENSION_PERIOD,
    ADDED_PENSION_TYPE,
    STATE_VERSION,
    VALID_ADDED_PENSION_PERIODS,
    VALID_ADDED_PENSION_TYPES
} from './constants.js';

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isValidYear(value) {
    return Number.isInteger(value) && value >= 1900 && value <= 2200;
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isNonNegativeNumber(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * @param {unknown} value
 * @returns {boolean} True when the value is a string that parses as a Temporal.PlainDate.
 */
function isValidDob(value) {
    if (typeof value !== 'string') return false;

    try {
        Temporal.PlainDate.from(value);
        return true;
    } catch {
        return false;
    }
}

/**
 * @param {unknown} row
 * @param {number} index
 * @returns {string[]}
 */
function validateSalaryRow(row, index) {
    if (!isPlainObject(row)) {
        return [`salaryRows[${index}] must be an object.`];
    }

    const errors = [];
    if (!isValidYear(row.year)) {
        errors.push(`salaryRows[${index}].year must be a valid year.`);
    }
    if (!isNonNegativeNumber(row.salary)) {
        errors.push(`salaryRows[${index}].salary must be a non-negative number.`);
    }
    return errors;
}

/**
 * @param {unknown} row
 * @param {number} index
 * @returns {string[]}
 */
function validateAddedRow(row, index) {
    if (!isPlainObject(row)) {
        return [`addedRows[${index}] must be an object.`];
    }

    const errors = [];
    if (!isValidYear(row.year)) {
        errors.push(`addedRows[${index}].year must be a valid year.`);
    }
    if (typeof row.actuaryVersion !== 'string' || row.actuaryVersion.trim() === '') {
        errors.push(`addedRows[${index}].actuaryVersion must be a non-empty string.`);
    }
    if (!VALID_ADDED_PENSION_TYPES.includes(/** @type {string} */ (row.type))) {
        errors.push(`addedRows[${index}].type must be "${ADDED_PENSION_TYPE.SELF}" or "${ADDED_PENSION_TYPE.DEPENDANTS}".`);
    }
    if (!VALID_ADDED_PENSION_PERIODS.includes(/** @type {string} */ (row.period))) {
        errors.push(`addedRows[${index}].period must be "${ADDED_PENSION_PERIOD.YEAR}", "${ADDED_PENSION_PERIOD.MONTH}", or "${ADDED_PENSION_PERIOD.LUMP}".`);
    }
    if (!isNonNegativeNumber(row.added)) {
        errors.push(`addedRows[${index}].added must be a non-negative number.`);
    }
    return errors;
}

/**
 * Checks an imported state object before it is applied to the page.
 * @param {unknown} state
 * @returns {ValidationResult}
 */
export function validateHistoricSalaryState(state) {
    if (!isPlainObject(state)) {
        return { valid: false, errors: ['State must be an object.'] };
    }

    /** @type {string[]} */
    const errors = [];

    if (state.version !== undefined && state.version !== STATE_VERSION) {
        errors.push(`Unsupported state version "${state.version}".`);
    }

    if (state.autoSelectActuaryVersion !== undefined && typeof state.autoSelectActuaryVersion !== 'boolean') {
        errors.push('autoSelectActuaryVersion must be a boolean.');
    }

    if (!Array.isArray(state.salaryRows)) {
        errors.push('salaryRows must be an array.');
    } else {
        state.salaryRows.forEach((row, index) => {
            errors.push(...validateSalaryRow(row, index));
        });
    }

    if (!Array.isArray(state.addedRows)) {
        errors.push('addedRows must be an array.');
    } else {
        state.addedRows.forEach((row, index) => {
            errors.push(...validateAddedRow(row, index));
        });
    }

    if (!isPlainObject(state.settings)) {
        errors.push('settings must be an object.');
    } else if (!isValidDob(state.settings.dob)) {
        errors.push('settings.dob must be a valid ISO date string.');
    } else if (state.settings.cpi !== undefined && !isNonNegativeNumber(state.settings.cpi)) {
        errors.push('settings.cpi must be a non negative number.');
    }

    return { valid: errors.length === 0, errors };
}

/**
 * Formats validation errors as a bulleted list for display in an alert.
 * @param {string[]} errors
 * @returns {string}
 */
export function formatValidationErrors(errors) {
    return errors.map(error => `• ${error}`).join('\n');
}
