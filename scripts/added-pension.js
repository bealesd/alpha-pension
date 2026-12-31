import { alphaAddedPensionByPeriodicalContributionFactorsForNpa202502 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2026-01.js";
import { alphaAddedPensionRevaluationFactorByYears202502 } from "../data/factors/alpha-added-pension-revaluation-factors-by-years-2026-01.js";

import { alphaAddedPensionByPeriodicalContributionFactorsForNpa201907 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2019-07.js";
import { alphaAddedPensionRevaluationFactorByYears201907 } from "../data/factors/alpha-added-pension-revaluation-factors-by-years-2019-07.js";

import { alphaAddedPensionByPeriodicalContributionFactorsForNpa201604 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2016-04.js";
import { alphaAddedPensionRevaluationFactorByYears201506 } from "../data/factors/alpha-added-pension-revaluation-factors-by-years-2015-06.js";
import { alphaAddedPensionByPeriodicalContributionFactorsForNpa201604 as alphaAddedPensionByPeriodicalContributionFactorsForNpa201506 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2015-06.js";

import { ALPHA_NORMAL_PENSION_AGE, MemberTimeline } from "./member-timeline.js";

export class AddedPension {
    calculate(memberData) {
        let totalAdded = 0;
        const stopAge = memberData.retirementAge;

        const ageAtSchemeStart = MemberTimeline .getAgeAtSchemeStart(memberData.dob);

        // get the first scheme start year
        // this will then be incremented each year for pension calculations
        let currentSchemaStartYear = MemberTimeline .getCurrentYear();

        for (let currentAge = ageAtSchemeStart; currentAge < memberData.retirementAge; currentAge++) {
            if (currentAge >= stopAge) continue;

            const schemeStartYear = currentSchemaStartYear++;
            memberData.rows.forEach(row => {
                const addedPensionPaymentYearly = row.period === "month" ? row.addedPensionPayment * 12 : row.addedPensionPayment;
                const purchasedUnits = this.calculateAddedPensionForYearForGivenAge(addedPensionPaymentYearly, row.type, memberData.dob, schemeStartYear, '2025-02');
                const growthFactor = Math.pow(1 + memberData.cpi, memberData.retirementAge - currentAge);
                totalAdded += purchasedUnits * growthFactor;
            });
        }
        return totalAdded;
    }

    getAddedPensionRevaluationFactorByYears = (numberOfAprils, actuaryVersion) => {
        // number of 1st Aprils
        let factor;
        if (actuaryVersion == '2025-02')
            factor = alphaAddedPensionRevaluationFactorByYears202502[numberOfAprils].factor;
        else if (actuaryVersion == '2016-04' || actuaryVersion == '2015-06')
            factor = alphaAddedPensionRevaluationFactorByYears201506[numberOfAprils].factor;
        else
            factor = alphaAddedPensionRevaluationFactorByYears201907[numberOfAprils].factor;

        return factor
    };

    getAddedPensionByPeriodicalContributionFactors = (age, type, actuaryVersion) => {
        let factor;
        if (actuaryVersion == '2025-02')
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa202502[ALPHA_NORMAL_PENSION_AGE][age][type];
        else if (actuaryVersion == '2015-06')
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa201506[ALPHA_NORMAL_PENSION_AGE][age][type];
        else if (actuaryVersion == '2016-04')
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa201604[ALPHA_NORMAL_PENSION_AGE][age][type];
        else
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa201907[ALPHA_NORMAL_PENSION_AGE][age][type];

        return factor;
    };


    calculateAddedPensionForYearForGivenAge = (totalContributionsForPeriod, type, dob, schemaStartYear, actuaryVersion = '2025-02') => {
        const schemeDates = MemberTimeline .getSchemeDatesForYear(schemaStartYear);

        const currentAge = MemberTimeline .getMemberAgeAtDate(dob, schemeDates.schemeStartDate);
        const regularContributionFactor = this.getAddedPensionByPeriodicalContributionFactors(currentAge, type, actuaryVersion);

        const numberOfAprils = MemberTimeline .getAprilFirsts(dob, schemeDates.schemeEndDate);
        const revaluationFactor = this.getAddedPensionRevaluationFactorByYears(numberOfAprils, actuaryVersion);

        return Math.round(totalContributionsForPeriod / (regularContributionFactor * revaluationFactor));
    };
}
