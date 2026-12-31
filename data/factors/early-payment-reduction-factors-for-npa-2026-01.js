export const provenance = Object.freeze({
    publisher: "Government Actuary's Department",
    publication: 'Civil Service Pension Schemes - Consolidated Factor Spreadsheet',
    reference: 'Early payment reduction factors, table 0-405 (P2ER68, NPA/EPA 68)',
    vintage: '2026-01',
    sourceUrl: 'https://gadfactorguidancehub.co.uk/media/consolidated_factors/CSPS_GB/CS_GB_Consolidated_Factors_2026-01.xlsx'
});

const earlyPaymentReductionFactorsForNpa = {
    68: {
        54: 0.516,
        55: 0.536,
        56: 0.558,
        57: 0.581,
        58: 0.606,
        59: 0.633,
        60: 0.661,
        61: 0.692,
        62: 0.727,
        63: 0.763,
        64: 0.803,
        65: 0.846,
        66: 0.893,
        67: 0.945,
        68: 1.000
    }
};

export default earlyPaymentReductionFactorsForNpa;
