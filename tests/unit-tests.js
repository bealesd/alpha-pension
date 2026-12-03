import { TotalPension } from "../pension-forecast/scripts/pension-forecast.js";
import { RegularPension } from "../pension-forecast/scripts/regular-pension.js";
import { AddedPension } from "../scripts/added-pension.js";
import { MemberTimeline } from "../scripts/member-timeline.js";

// Born 1 January, so the member is exactly `age` on 1 April of the current year.
function dobForAgeAtSchemeStart(age) {
    return Temporal.PlainDate.from({ year: MemberTimeline.getCurrentYear() - age, month: 1, day: 1 });
}

function createBaseMemberData() {
    return {
        dob: dobForAgeAtSchemeStart(40),
        retirementAge: 68,
        pensionStartAge: 68,
        salary: 40000,
        accrued: 0,
        cpi: 0.02,
        rows: []
    };
}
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

    describe("pension-forecast.js Unit Tests", () => {
        it("Total Pension Converts Accrued Pension To Annual", () => {
            // Arrange
            const sut = new TotalPension();

            const memberData = createBaseMemberData();
            spy(RegularPension.prototype, "convertAccruedToAnnual").and.callFake(() => 6000);
            spy(RegularPension.prototype, "calculate").and.callFake(() => 12000);
            spy(AddedPension.prototype, "calculate").and.callFake(() => 2000);
            spy(sut, "getEarlyPaymentReductionFactors").and.returnValue(0.9);

            // Act
            const result = sut.calculate(memberData);

            // Assert
            expect(RegularPension.prototype.convertAccruedToAnnual).toHaveBeenCalledWith(memberData);
            expect(result).toEqual(18000);
        });
        it("Total Pension Applies Early Payment Reduction Factor", () => {
            // Arrange
            const sut = new TotalPension();
            spy(RegularPension.prototype, "convertAccruedToAnnual").and.returnValue(0);
            spy(RegularPension.prototype, "calculate").and.returnValue(10000);
            spy(AddedPension.prototype, "calculate").and.returnValue(0);
            spy(sut, "getEarlyPaymentReductionFactors").and.returnValue(0.5);

            // Act
            const result = sut.calculate(createBaseMemberData());

            // Assert
            expect(result).toBe(5000);
        });
        it("Total Pension Rounds To Whole Pounds", () => {
            // Arrange
            const sut = new TotalPension();
            spy(RegularPension.prototype, "convertAccruedToAnnual").and.returnValue(0);
            spy(RegularPension.prototype, "calculate").and.returnValue(1001);
            spy(AddedPension.prototype, "calculate").and.returnValue(0);
            spy(sut, "getEarlyPaymentReductionFactors").and.returnValue(0.5);

            // Act
            const result = sut.calculate(createBaseMemberData());

            // Assert
            expect(result).toBe(501);
        });
        it("Total Pension Sums Accrued, Regular And Added Pension", () => {
            // Arrange
            const sut = new TotalPension();
            spy(RegularPension.prototype, "convertAccruedToAnnual").and.returnValue(1000);
            spy(RegularPension.prototype, "calculate").and.returnValue(2000);
            spy(AddedPension.prototype, "calculate").and.returnValue(3000);
            spy(sut, "getEarlyPaymentReductionFactors").and.returnValue(1);

            // Act
            const result = sut.calculate(createBaseMemberData());

            // Assert
            expect(result).toBe(6000);
        });
        it("Early Payment Reduction Factor Is 1 At State Pension Age", () => {
            // Arrange
            const sut = new TotalPension();

            // Act
            const result = sut.getEarlyPaymentReductionFactors(68);

            // Assert
            expect(result).toBe(1);
        });
        it("Early Payment Reduction Factor Is Less Than 1 Before State Pension Age", () => {
            // Arrange
            const sut = new TotalPension();

            // Act
            const result = sut.getEarlyPaymentReductionFactors(55);

            // Assert
            expect(result).toBeLessThan(1);
        });
    })

    describe("regular-pension.js Unit Tests", () => {
        it("Regular Pension Is Zero When Salary Is Zero", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.salary = 0;

            // Act
            const result = sut.calculate(memberData);

            // Assert
            expect(result).toBe(0);
        });
        it("Regular Pension Is Zero When Retiring At Scheme Start", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.retirementAge = 40;

            // Act
            const result = sut.calculate(memberData);

            // Assert
            expect(result).toBe(0);
        });
        it("Regular Pension Is One Year Contribution With No Growth", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.retirementAge = 41;
            memberData.cpi = 0;

            // Act
            const result = Math.round(sut.calculate(memberData));

            // Assert
            expect(result).toBe(928);
        });
        it("Regular Pension Sums Each Contribution Year", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.retirementAge = 42;
            memberData.cpi = 0;

            // Act
            const result = Math.round(sut.calculate(memberData));

            // Assert
            expect(result).toBe(1856);
        });
        it("Regular Pension Applies CPI Growth To Each Contribution", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.retirementAge = 41;
            memberData.cpi = 0.5;

            // Act
            const result = Math.round(sut.calculate(memberData));

            // Assert
            expect(result).toBe(1392);
        });
        it("Convert Accrued To Annual Returns Zero When No Accrued Pension", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.accrued = 0;

            // Act
            const result = sut.convertAccruedToAnnual(memberData);

            // Assert
            expect(result).toBe(0);
        });
        it("Convert Accrued To Annual Grows Accrued Pension To Retirement", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.accrued = 100;
            memberData.retirementAge = 41;
            memberData.cpi = 0.5;

            // Act
            const result = sut.convertAccruedToAnnual(memberData);

            // Assert
            expect(result).toBe(150);
        });
        it("Convert Accrued To Annual Returns Accrued Pension When Retiring At Scheme Start", () => {
            // Arrange
            const sut = new RegularPension();
            const memberData = createBaseMemberData();
            memberData.accrued = 100;
            memberData.retirementAge = 40;

            // Act
            const result = sut.convertAccruedToAnnual(memberData);

            // Assert
            expect(result).toBe(100);
        });
    });

    describe("member-timeline.js Unit Tests", () => {
        it("Member Age At Date Is Full Years Completed", () => {
            // Arrange
            const dob = Temporal.PlainDate.from("1980-06-15");

            // Act
            const result = MemberTimeline.getMemberAgeAtDate(dob, Temporal.PlainDate.from("2020-04-01"));

            // Assert
            expect(result).toBe(39);
        });
        it("Scheme Dates For Year Run From 1 April To 31 March", () => {
            // Arrange
            const schemeStartYear = 2019;

            // Act
            const result = MemberTimeline.getSchemeDatesForYear(schemeStartYear);

            // Assert
            expect(result.schemeStartDate.toString()).toBe("2019-04-01");
            expect(result.schemeEndDate.toString()).toBe("2020-03-31");
        });
        it("April Firsts Counted Up To 68th Birthday", () => {
            // Arrange
            const dob = Temporal.PlainDate.from("1980-06-15");
            const schemeEndDate = Temporal.PlainDate.from("2020-03-31");

            // Act
            const result = MemberTimeline.getAprilFirsts(dob, schemeEndDate);

            // Assert
            expect(result).toBe(29);
        });
        it("April Firsts Excludes Year Before 68th Birthday Falls Before 1 April", () => {
            // Arrange
            const dob = Temporal.PlainDate.from("1980-03-15");
            const schemeEndDate = Temporal.PlainDate.from("2020-04-02");

            // Act
            const result = MemberTimeline.getAprilFirsts(dob, schemeEndDate);

            // Assert
            expect(result).toBe(27);
        });
        it("Age At Scheme Start Is Age On 1 April Of Current Year", () => {
            // Arrange
            const dob = dobForAgeAtSchemeStart(40);

            // Act
            const result = MemberTimeline.getAgeAtSchemeStart(dob);

            // Assert
            expect(result).toBe(40);
        });
        it("Current Year Matches Today", () => {
            // Act
            const result = MemberTimeline.getCurrentYear();

            // Assert
            expect(result).toBe(Temporal.Now.plainDateISO().year);
        });
    });

    describe("added-pension.js Unit Tests", () => {
        it("Added Pension Is Zero With No Rows", () => {
            // Arrange
            const sut = new AddedPension();

            // Act
            const result = sut.calculate(createBaseMemberData());

            // Assert
            expect(result).toBe(0);
        });
        it("Added Pension Is Zero With Zero Payment", () => {
            // Arrange
            const sut = new AddedPension();
            const memberData = createBaseMemberData();
            memberData.rows = [{ type: "self", period: "month", addedPensionPayment: 0 }];

            // Act
            const result = sut.calculate(memberData);

            // Assert
            expect(result).toBe(0);
        });
        it("Added Pension Treats Monthly And Yearly Payments Equally", () => {
            // Arrange
            const sut = new AddedPension();
            const monthly = createBaseMemberData();
            monthly.rows = [{ type: "self", period: "month", addedPensionPayment: 100 }];
            const yearly = createBaseMemberData();
            yearly.rows = [{ type: "self", period: "year", addedPensionPayment: 1200 }];

            // Act
            const resultMonthly = sut.calculate(monthly);
            const resultYearly = sut.calculate(yearly);

            // Assert
            expect(resultMonthly).toBe(resultYearly);
        });
        it("Added Pension Adds Each Row Using The Same Scheme Year", () => {
            // Arrange
            const sut = new AddedPension();
            const single = createBaseMemberData();
            single.rows = [{ type: "self", period: "year", addedPensionPayment: 1000 }];
            const double = createBaseMemberData();
            double.rows = [
                { type: "self", period: "year", addedPensionPayment: 1000 },
                { type: "self", period: "year", addedPensionPayment: 1000 }
            ];

            // Act
            const resultDouble = Math.round(sut.calculate(double));

            // Assert
            expect(resultDouble).toBe(Math.round(sut.calculate(single) * 2));
        });
        it("Calculate Added Pension For Year Divides Contributions By Combined Factor", () => {
            // Arrange
            const sut = new AddedPension();
            spy(sut, "getAddedPensionByPeriodicalContributionFactors").and.returnValue(2);
            spy(sut, "getAddedPensionRevaluationFactorByYears").and.returnValue(4);

            // Act
            const result = sut.calculateAddedPensionForYearForGivenAge(1000, "self", dobForAgeAtSchemeStart(40), MemberTimeline.getCurrentYear());

            // Assert
            expect(result).toBe(125);
        });
        it("Calculate Added Pension For Year Uses Requested Actuary Version", () => {
            // Arrange
            const sut = new AddedPension();
            const factorSpy = spy(sut, "getAddedPensionByPeriodicalContributionFactors").and.callThrough();

            // Act
            sut.calculateAddedPensionForYearForGivenAge(1000, "self", dobForAgeAtSchemeStart(40), MemberTimeline.getCurrentYear(), "2019-07");

            // Assert
            expect(factorSpy).toHaveBeenCalledWith(40, "self", "2019-07");
        });
        it("Contribution Factor Differs By Actuary Version", () => {
            // Arrange
            const sut = new AddedPension();

            // Act
            const factor2025 = sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2025-02");
            const factor2019 = sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2019-07");

            // Assert
            expect(factor2025 === factor2019).toBeFalse();
        });
        it("Revaluation Factor Is Looked Up By Number Of Aprils", () => {
            // Arrange
            const sut = new AddedPension();

            // Act
            const result = sut.getAddedPensionRevaluationFactorByYears(20, "2025-02");

            // Assert
            expect(result).toBe(1.49);
        });
        it("Dependants Contribution Factor Is Higher Than Self", () => {
            // Arrange
            const sut = new AddedPension();

            // Act
            const self = sut.getAddedPensionByPeriodicalContributionFactors(40, "self", "2025-02");
            const dependants = sut.getAddedPensionByPeriodicalContributionFactors(40, "dependants", "2025-02");

            // Assert
            expect(dependants).toBeGreaterThan(self);
        });
    });

    describe("pension-forecast.js Integration Tests", () => {
        it("Total Pension Is Zero With No Salary, Accrued Or Added Pension", () => {
            // Arrange
            const sut = new TotalPension();
            const memberData = createBaseMemberData();
            memberData.salary = 0;

            // Act
            const result = sut.calculate(memberData);

            // Assert
            expect(result).toBe(0);
        });
        it("Accrued Pension Increases Result", () => {
            // Arrange
            const sut = new TotalPension();
            const withoutAccrued = createBaseMemberData();
            const withAccrued = createBaseMemberData();
            withAccrued.accrued = 1000;

            // Act
            const resultWithout = sut.calculate(withoutAccrued);
            const resultWith = sut.calculate(withAccrued);

            // Assert
            expect(resultWith).toBeGreaterThan(resultWithout);
        });
        it("Added Pension Increases Result", () => {
            // Arrange
            const sut = new TotalPension();
            const withoutAdded = createBaseMemberData();
            const withAdded = createBaseMemberData();
            withAdded.rows = [{ type: "self", period: "month", addedPensionPayment: 1000 }];

            // Act
            const resultWithout = sut.calculate(withoutAdded);
            const resultWith = sut.calculate(withAdded);

            // Assert
            expect(resultWith).toBeGreaterThan(resultWithout);
        });
        it("Dependants Added Pension Increases Result", () => {
            // Arrange
            const sut = new TotalPension();
            const withoutAdded = createBaseMemberData();
            const withAdded = createBaseMemberData();
            withAdded.rows = [{ type: "dependants", period: "year", addedPensionPayment: 1000 }];

            // Act
            const resultWithout = sut.calculate(withoutAdded);
            const resultWith = sut.calculate(withAdded);

            // Assert
            expect(resultWith).toBeGreaterThan(resultWithout);
        });
        it("Retiring Earlier Reduces Pension", () => {
            // Arrange
            const sut = new TotalPension();

            const memberData = createBaseMemberData();
            memberData.rows = [{ type: "self", period: "month", addedPensionPayment: 500 }];

            const memberDataEarlyRetirement = createBaseMemberData();
            memberDataEarlyRetirement.rows = [{ type: "self", period: "month", addedPensionPayment: 500 }];
            memberDataEarlyRetirement.retirementAge = 55;
            memberDataEarlyRetirement.pensionStartAge = 55;

            // Act
            const result = sut.calculate(memberData);
            const resultEarlyRetirement = sut.calculate(memberDataEarlyRetirement);

            // Assert
            expect(resultEarlyRetirement).toBeLessThan(result);
        });
        it("Higher Salary Increases Pension", () => {
            // Arrange
            const sut = new TotalPension();

            const memberDataLowSalary = createBaseMemberData();
            memberDataLowSalary.salary = 30000;
            const memberDataHighSalary = createBaseMemberData();
            memberDataHighSalary.salary = 60000;

            // Act
            const resultHighSalary = sut.calculate(memberDataHighSalary);
            const resultLowSalary = sut.calculate(memberDataLowSalary);

            // Assert
            expect(resultHighSalary).toBeGreaterThan(resultLowSalary);
        });
    });

}

