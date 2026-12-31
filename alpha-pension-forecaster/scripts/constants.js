/** Version of the saved settings JSON. Bump it when the shape changes. */
export const STATE_VERSION = 1;

export const DEFAULT_STORAGE_KEY = 'historic-salary-state';
export const THEME_KEY = 'pensionCalculatorTheme';
export const BREAKDOWN_COLUMN_VISIBILITY_KEY = 'historicSalaryBreakdownColumnVisibility';

export const DEFAULT_DOB = '1980-01-01';
export const DEFAULT_ACTUARY_VERSION = '2025-02';
export const DEFAULT_SALARY = 40000;
export const DEFAULT_ADDED = 4000;

/** Pension earned each scheme year as a share of pensionable salary. */
export const SALARY_PENSION_ACCRUAL_RATE = 0.0232;

export const ADDED_PENSION_TYPE = Object.freeze({
    SELF: 'self',
    DEPENDANTS: 'dependants'
});

export const ADDED_PENSION_PERIOD = Object.freeze({
    YEAR: 'year',
    MONTH: 'month',
    LUMP: 'lump'
});

export const ADDED_PENSION_GROUP = Object.freeze({
    TOTAL: 'total',
    SELF: 'self',
    DEPENDANTS: 'dependants'
});

export const VALID_ADDED_PENSION_TYPES = Object.freeze(Object.values(ADDED_PENSION_TYPE));
export const VALID_ADDED_PENSION_PERIODS = Object.freeze(Object.values(ADDED_PENSION_PERIOD));
export const ADDED_PENSION_GROUPS = Object.freeze(Object.values(ADDED_PENSION_GROUP));
