import { TotalPension } from "../quick-pension-forecast/scripts/pension-forecast.js";
import { RegularPension } from "../quick-pension-forecast/scripts/regular-pension.js";
import { AddedPension } from "../scripts/added-pension.js";
import { MemberTimeline } from "../scripts/member-timeline.js";
import { EmployeeContributions } from "../alpha-pension-forecaster/scripts/employee-contributions.js";
import { calculateAutoFillRows, getFirstFutureSchemeYear } from "../alpha-pension-forecaster/scripts/historic-salary-calculator.js";

/**
 * @typedef {Object} AddedPensionRow
 * @property {"self" | "dependants"} type
 * @property {"year" | "month"} period
 * @property {number} addedPensionPayment
 */

/**
 * @typedef {Object} MemberData
 * @property {Temporal.PlainDate} dob
 * @property {number} retirementAge
 * @property {number} pensionStartAge
 * @property {number} salary
 * @property {number} accrued
 * @property {number} cpi
 * @property {AddedPensionRow[]} rows
 */

/**
 * Date of birth that makes the member exactly `age` on 1 April of the current year.
 * @param {number} age
 * @returns {Temporal.PlainDate}
 */
function dobForAgeAtSchemeStart(age) {
    return Temporal.PlainDate.from({ year: MemberTimeline.getCurrentYear() - age, month: 1, day: 1 });
}

/**
 * @param {Partial<MemberData>} [overrides]
 * @returns {MemberData}
 */
function createMemberData(overrides = {}) {
    return {
        dob: dobForAgeAtSchemeStart(40),
        retirementAge: 68,
        pensionStartAge: 68,
        salary: 40000,
        accrued: 0,
        cpi: 0.02,
        rows: [],
        ...overrides
    };
}

/**
 * Replaces the three pension components and the early payment factor with fixed values,
 * so TotalPension tests only exercise the combining logic.
 * @param {(target: object, method: string) => any} spy
 * @param {TotalPension} sut
 * @param {{ accrued?: number, regular?: number, added?: number, reduction?: number }} values
 */
function stubTotalPensionParts(spy, sut, { accrued = 0, regular = 0, added = 0, reduction = 1 }) {
    spy(RegularPension.prototype, "convertAccruedToAnnual").and.returnValue(accrued);
    spy(RegularPension.prototype, "calculate").and.returnValue(regular);
    spy(AddedPension.prototype, "calculate").and.returnValue(added);
    spy(sut, "getEarlyPaymentReductionFactors").and.returnValue(reduction);
}

/**
 * @param {{ it: Function, describe: Function, expect: Function, spy: Function }} runner
 */
export function registerTests(runner) {
    const { it, describe, expect, spy } = runner;

    describe("Auto-fill growth", () => {
        it("Finds the last scheme year with age 75 on 1 April", () => {
            expect(MemberTimeline.getLastSchemeYearAtAge({ year: 1980, month: 4, day: 1 }, 75)).toBe(2055);
            expect(MemberTimeline.getLastSchemeYearAtAge({ year: 1980, month: 4, day: 2 }, 75)).toBe(2056);
            expect(MemberTimeline.getLastSchemeYearAtAge({ year: 1980, month: 2, day: 29 }, 75)).toBe(2055);
        });
        it("Starts with the next future April, including before the scheme year begins", () => {
            expect(getFirstFutureSchemeYear(2026, 3)).toBe(2026);
            expect(getFirstFutureSchemeYear(2026, 4)).toBe(2027);
        });
        it("Compounds growth through skipped years without rounding intermediate values", () => {
            const rows = calculateAutoFillRows({ startYear: 2027, endYear: 2029, amount: 1000, growth: 5, growthMode: 'percent', existingYears: [2028] });
            expect(rows).toEqual([{ year: 2027, amount: 1000 }, { year: 2029, amount: 1103 }]);
        });

        it("Applies a fixed increase once per year", () => {
            const rows = calculateAutoFillRows({ startYear: 2027, endYear: 2029, amount: 1000, growth: 100, growthMode: 'amount', existingYears: [] });
            expect(rows).toEqual([{ year: 2027, amount: 1000 }, { year: 2028, amount: 1100 }, { year: 2029, amount: 1200 }]);
        });
    });

    describe("EmployeeContributions.calculateCost", () => {
        it("Warns once per unsupported year while using fallback rates", () => {
            const originalWarn = console.warn;
            const warnings = [];
            console.warn = message => warnings.push(message);

            try {
                EmployeeContributions.calculateCost(2015, 1000);
                EmployeeContributions.calculateCost(2020, 2000);
                EmployeeContributions.calculateCost(2015, 1000);
            } finally {
                console.warn = originalWarn;
            }

            expect(warnings.length).toBe(2);
            expect(warnings[0].includes('No rates available for 2015')).toBeTrue();
            expect(warnings[1].includes('No rates available for 2020')).toBeTrue();
        });
    });

    describe("pension-forecast.js Unit Tests", () => {
        describe("TotalPension.calculate", () => {
            it("Converts accrued pension to annual before combining", () => {
                const sut = new TotalPension();
                const memberData = createMemberData();
                stubTotalPensionParts(spy, sut, { accrued: 6000, regular: 12000, added: 2000, reduction: 0.9 });

                const result = sut.calculate(memberData);

                expect(RegularPension.prototype.convertAccruedToAnnual).toHaveBeenCalledWith(memberData);
                expect(result).toEqual(18000);
            });

            it("Applies the early payment reduction factor to the combined pension", () => {
                const sut = new TotalPension();
                stubTotalPensionParts(spy, sut, { regular: 10000, reduction: 0.5 });

                const result = sut.calculate(createMemberData());

                expect(result).toBe(5000);
            });

            it("Rounds the result to whole pounds", () => {
                const sut = new TotalPension();
                stubTotalPensionParts(spy, sut, { regular: 1001, reduction: 0.5 });

                const result = sut.calculate(createMemberData());

                expect(result).toBe(501);
            });

            it("Sums accrued, regular and added pension", () => {
                const sut = new TotalPension();
                stubTotalPensionParts(spy, sut, { accrued: 1000, regular: 2000, added: 3000, reduction: 1 });

                const result = sut.calculate(createMemberData());

                expect(result).toBe(6000);
            });
        });

        describe("TotalPension.getEarlyPaymentReductionFactors", () => {
            it("Is 1 at state pension age", () => {
                const sut = new TotalPension();

                expect(sut.getEarlyPaymentReductionFactors(68)).toBe(1);
            });

            it("Is less than 1 before state pension age", () => {
                const sut = new TotalPension();

                expect(sut.getEarlyPaymentReductionFactors(55)).toBeLessThan(1);
            });
        });
    });

    describe("regular-pension.js Unit Tests", () => {
        describe("RegularPension.calculate", () => {
            it("Is zero when salary is zero", () => {
                const sut = new RegularPension();

                expect(sut.calculate(createMemberData({ salary: 0 }))).toBe(0);
            });

            it("Is zero when retiring at scheme start", () => {
                const sut = new RegularPension();

                expect(sut.calculate(createMemberData({ retirementAge: 40 }))).toBe(0);
            });

            it("Is one year of contribution with no growth", () => {
                const sut = new RegularPension();

                const result = Math.round(sut.calculate(createMemberData({ retirementAge: 41, cpi: 0 })));

                expect(result).toBe(928);
            });

            it("Sums each contribution year", () => {
                const sut = new RegularPension();

                const result = Math.round(sut.calculate(createMemberData({ retirementAge: 42, cpi: 0 })));

                expect(result).toBe(1856);
            });

            it("Applies CPI growth to each contribution", () => {
                const sut = new RegularPension();

                const result = Math.round(sut.calculate(createMemberData({ retirementAge: 41, cpi: 0.5 })));

                expect(result).toBe(1392);
            });
        });

        describe("RegularPension.convertAccruedToAnnual", () => {
            it("Returns zero when there is no accrued pension", () => {
                const sut = new RegularPension();

                expect(sut.convertAccruedToAnnual(createMemberData({ accrued: 0 }))).toBe(0);
            });

            it("Grows accrued pension to retirement", () => {
                const sut = new RegularPension();

                const result = sut.convertAccruedToAnnual(createMemberData({ accrued: 100, retirementAge: 41, cpi: 0.5 }));

                expect(result).toBe(150);
            });

            it("Returns accrued pension unchanged when retiring at scheme start", () => {
                const sut = new RegularPension();

                const result = sut.convertAccruedToAnnual(createMemberData({ accrued: 100, retirementAge: 40 }));

                expect(result).toBe(100);
            });
        });
    });

    describe("member-timeline.js Unit Tests", () => {
        describe("MemberTimeline", () => {
            it("Member age at date is full years completed", () => {
                const dob = Temporal.PlainDate.from("1980-06-15");

                expect(MemberTimeline.getMemberAgeAtDate(dob, Temporal.PlainDate.from("2020-04-01"))).toBe(39);
            });

            it("Scheme dates for a year run from 1 April to 31 March", () => {
                const { schemeStartDate, schemeEndDate } = MemberTimeline.getSchemeDatesForYear(2019);

                expect(schemeStartDate.toString()).toBe("2019-04-01");
                expect(schemeEndDate.toString()).toBe("2020-03-31");
            });

            it("Counts April firsts up to 68th birthday", () => {
                const dob = Temporal.PlainDate.from("1980-06-15");
                const schemeEndDate = Temporal.PlainDate.from("2020-03-31");

                expect(MemberTimeline.getAprilFirsts(dob, schemeEndDate)).toBe(29);
            });

            it("Excludes a year when the 68th birthday falls before 1 April", () => {
                const dob = Temporal.PlainDate.from("1980-03-15");
                const schemeEndDate = Temporal.PlainDate.from("2020-04-02");

                expect(MemberTimeline.getAprilFirsts(dob, schemeEndDate)).toBe(27);
            });

            it("Age at scheme start is age on 1 April of the current year", () => {
                expect(MemberTimeline.getAgeAtSchemeStart(dobForAgeAtSchemeStart(40))).toBe(40);
            });

            it("Current year matches today", () => {
                expect(MemberTimeline.getCurrentYear()).toBe(Temporal.Now.plainDateISO().year);
            });
        });
    });

    describe("added-pension.js Unit Tests", () => {
        describe("AddedPension.calculate", () => {
            it("Is zero with no rows", () => {
                const sut = new AddedPension();

                expect(sut.calculate(createMemberData())).toBe(0);
            });

            it("Is zero with a zero payment", () => {
                const sut = new AddedPension();
                const memberData = createMemberData({
                    rows: [{ type: "self", period: "month", addedPensionPayment: 0 }]
                });

                expect(sut.calculate(memberData)).toBe(0);
            });

            it("Treats a monthly payment and the equivalent yearly payment the same", () => {
                const sut = new AddedPension();
                const monthly = createMemberData({
                    rows: [{ type: "self", period: "month", addedPensionPayment: 100 }]
                });
                const yearly = createMemberData({
                    rows: [{ type: "self", period: "year", addedPensionPayment: 1200 }]
                });

                expect(sut.calculate(monthly)).toBe(sut.calculate(yearly));
            });

            it("Adds each row using the same scheme year", () => {
                const sut = new AddedPension();
                const single = createMemberData({
                    rows: [{ type: "self", period: "year", addedPensionPayment: 1000 }]
                });
                const double = createMemberData({
                    rows: [
                        { type: "self", period: "year", addedPensionPayment: 1000 },
                        { type: "self", period: "year", addedPensionPayment: 1000 }
                    ]
                });

                expect(Math.round(sut.calculate(double))).toBe(Math.round(sut.calculate(single) * 2));
            });
        });

        describe("AddedPension.calculateAddedPensionForYearForGivenAge", () => {
            it("Divides contributions by the combined factor", () => {
                const sut = new AddedPension();
                spy(sut, "getAddedPensionByPeriodicalContributionFactors").and.returnValue(2);
                spy(sut, "getAddedPensionRevaluationFactorByYears").and.returnValue(4);

                const result = sut.calculateAddedPensionForYearForGivenAge(
                    1000, "self", dobForAgeAtSchemeStart(40), MemberTimeline.getCurrentYear()
                );

                expect(result).toBe(125);
            });

            it("Uses the requested actuary version", () => {
                const sut = new AddedPension();
                const factorSpy = spy(sut, "getAddedPensionByPeriodicalContributionFactors").and.callThrough();

                sut.calculateAddedPensionForYearForGivenAge(
                    1000, "self", dobForAgeAtSchemeStart(40), MemberTimeline.getCurrentYear(), "2019-07"
                );

                expect(factorSpy).toHaveBeenCalledWith(40, "self", "2019-07");
            });
        });

        describe("AddedPension factors", () => {
            it("Selects the lump-sum factors for each saved actuary version", () => {
                const sut = new AddedPension();
                expect(sut.getAddedPensionByLumpSumContributionFactors(40, 'self', '2015-06')).toBe(4.13);
                expect(sut.getAddedPensionByLumpSumContributionFactors(40, 'self', '2016-04')).toBe(4.39);
                expect(sut.getAddedPensionByLumpSumContributionFactors(40, 'self', '2019-07')).toBe(5.27);
                expect(sut.getAddedPensionByLumpSumContributionFactors(40, 'self', '2025-02')).toBe(6.57);
                expect(sut.getAddedPensionByLumpSumContributionFactors(40, 'dependants', '2019-07')).toBe(5.74);
            });

            it("Uses lump-sum factors and revaluation for a lump purchase", () => {
                const sut = new AddedPension();
                spy(sut, 'getAddedPensionByLumpSumContributionFactors').and.returnValue(2);
                spy(sut, 'getAddedPensionRevaluationFactorByYears').and.returnValue(4);
                const result = sut.calculateAddedPensionForYearForGivenAge(1000, 'self', dobForAgeAtSchemeStart(40), MemberTimeline.getCurrentYear(), '2019-07', 'lump');
                expect(result).toBe(125);
            });

            it("Calculates a 2019 lump sum using the 1 April age and revaluation factor", () => {
                const sut = new AddedPension();
                const dob = Temporal.PlainDate.from('1980-01-01');
                expect(sut.calculateAddedPensionForYearForGivenAge(1000, 'self', dob, 2019, '2019-07', 'lump')).toBe(113);
                expect(sut.calculateAddedPensionForYearForGivenAge(1000, 'self', dob, 2019, '2019-07', 'year')).toBe(111);
            });

            it("Looks up the 2015 purchase and revaluation factors", () => {
                const sut = new AddedPension();
                expect(sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2015-06")).toBe(4.24);
                expect(sut.getAddedPensionRevaluationFactorByYears(20, "2015-06")).toBe(1.49);
            });

            it("Contribution factor differs by actuary version", () => {
                const sut = new AddedPension();

                const factor2025 = sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2025-02");
                const factor2019 = sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2019-07");

                expect(factor2025 === factor2019).toBeFalse();
            });

            it("Revaluation factor is looked up by number of Aprils", () => {
                const sut = new AddedPension();

                expect(sut.getAddedPensionRevaluationFactorByYears(20, "2025-02")).toBe(1.49);
            });

            it("Dependants contribution factor is higher than self", () => {
                const sut = new AddedPension();

                const self = sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2025-02");
                const dependants = sut.getAddedPensionByPeriodicalContributionFactors(40, "dependants", "2025-02");

                expect(dependants).toBeGreaterThan(self);
            });
        });
    });

    describe("pension-forecast.js Integration Tests", () => {
        describe("TotalPension.calculate with real components", () => {
            it("Is zero with no salary, accrued or added pension", () => {
                const sut = new TotalPension();

                expect(sut.calculate(createMemberData({ salary: 0 }))).toBe(0);
            });

            it("Increases with accrued pension", () => {
                const sut = new TotalPension();

                const without = sut.calculate(createMemberData());
                const withAccrued = sut.calculate(createMemberData({ accrued: 1000 }));

                expect(withAccrued).toBeGreaterThan(without);
            });

            it("Increases with self added pension", () => {
                const sut = new TotalPension();
                const withAdded = createMemberData({
                    rows: [{ type: "self", period: "month", addedPensionPayment: 1000 }]
                });

                expect(sut.calculate(withAdded)).toBeGreaterThan(sut.calculate(createMemberData()));
            });

            it("Increases with dependants added pension", () => {
                const sut = new TotalPension();
                const withAdded = createMemberData({
                    rows: [{ type: "dependants", period: "year", addedPensionPayment: 1000 }]
                });

                expect(sut.calculate(withAdded)).toBeGreaterThan(sut.calculate(createMemberData()));
            });

            it("Retiring earlier reduces the pension", () => {
                const sut = new TotalPension();
                const rows = [{ type: "self", period: "month", addedPensionPayment: 500 }];

                const atStatePensionAge = sut.calculate(createMemberData({ rows }));
                const early = sut.calculate(createMemberData({ rows, retirementAge: 55, pensionStartAge: 55 }));

                expect(early).toBeLessThan(atStatePensionAge);
            });

            it("A higher salary increases the pension", () => {
                const sut = new TotalPension();

                const high = sut.calculate(createMemberData({ salary: 60000 }));
                const low = sut.calculate(createMemberData({ salary: 30000 }));

                expect(high).toBeGreaterThan(low);
            });
        });
    });
}
