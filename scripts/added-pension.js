import { alphaAddedPensionByPeriodicalContributionFactorsForNpa20230915 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2023-09-15.js";
import { alphaAddedPensionRevaluationFactorByYears20230915 } from "../data/factors/alpha-added-pension-revaluation-factors-by-years-2023-09-15.js";

import { alphaAddedPensionByPeriodicalContributionFactorsForNpa20190401 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2019-04-01.js";
import { alphaAddedPensionRevaluationFactorByYears20190401 } from "../data/factors/alpha-added-pension-revaluation-factors-by-years-2019-04-01.js";

import { alphaAddedPensionByPeriodicalContributionFactorsForNpa20160316 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2016-03-16.js";
import { alphaAddedPensionRevaluationFactorByYears20150401 } from "../data/factors/alpha-added-pension-revaluation-factors-by-years-2015-04-01.js";
import { alphaAddedPensionByPeriodicalContributionFactorsForNpa20150401 } from "../data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2015-04-01.js";
import { alphaAddedPensionByLumpSumContributionFactorsForNpa20150401 } from "../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2015-04-01.js";
import { alphaAddedPensionByLumpSumContributionFactorsForNpa20160316 } from "../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2016-03-16.js";
import { alphaAddedPensionByLumpSumContributionFactorsForNpa20190401 } from "../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2019-04-01.js";
import { alphaAddedPensionByLumpSumContributionFactorsForNpa20230915 } from "../data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2023-09-15.js";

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
            factor = alphaAddedPensionRevaluationFactorByYears20230915[numberOfAprils].factor;
        else if (actuaryVersion == '2016-04' || actuaryVersion == '2015-06')
            factor = alphaAddedPensionRevaluationFactorByYears20150401[numberOfAprils].factor;
        else
            factor = alphaAddedPensionRevaluationFactorByYears20190401[numberOfAprils].factor;

        return factor
    };

    getAddedPensionByPeriodicalContributionFactors = (age, type, actuaryVersion) => {
        let factor;
        if (actuaryVersion == '2025-02')
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa20230915[ALPHA_NORMAL_PENSION_AGE][age][type];
        else if (actuaryVersion == '2015-06')
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa20150401[ALPHA_NORMAL_PENSION_AGE][age][type];
        else if (actuaryVersion == '2016-04')
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa20160316[ALPHA_NORMAL_PENSION_AGE][age][type];
        else
            factor = alphaAddedPensionByPeriodicalContributionFactorsForNpa20190401[ALPHA_NORMAL_PENSION_AGE][age][type];

        return factor;
    };

    getAddedPensionByLumpSumContributionFactors = (age, type, actuaryVersion) => {
        if (actuaryVersion === '2025-02')
            return alphaAddedPensionByLumpSumContributionFactorsForNpa20230915[ALPHA_NORMAL_PENSION_AGE][age][type];
        if (actuaryVersion === '2015-06')
            return alphaAddedPensionByLumpSumContributionFactorsForNpa20150401[ALPHA_NORMAL_PENSION_AGE][age][type];
        if (actuaryVersion === '2016-04')
            return alphaAddedPensionByLumpSumContributionFactorsForNpa20160316[ALPHA_NORMAL_PENSION_AGE][age][type];
        return alphaAddedPensionByLumpSumContributionFactorsForNpa20190401[ALPHA_NORMAL_PENSION_AGE][age][type];
    };


    calculateAddedPensionForYearForGivenAge = (totalContributionsForPeriod, type, dob, schemaStartYear, actuaryVersion = '2025-02', period = 'year') => {
        const schemeDates = MemberTimeline .getSchemeDatesForYear(schemaStartYear);

        const currentAge = MemberTimeline .getMemberAgeAtDate(dob, schemeDates.schemeStartDate);
        const contributionFactor = period === 'lump'
            ? this.getAddedPensionByLumpSumContributionFactors(currentAge, type, actuaryVersion)
            : this.getAddedPensionByPeriodicalContributionFactors(currentAge, type, actuaryVersion);

        const numberOfAprils = MemberTimeline .getAprilFirsts(dob, schemeDates.schemeEndDate);
        const revaluationFactor = this.getAddedPensionRevaluationFactorByYears(numberOfAprils, actuaryVersion);

        return Math.round(totalContributionsForPeriod / (contributionFactor * revaluationFactor));
    };
}
