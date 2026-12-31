import { RegularPension } from "./regular-pension.js";
import { AddedPension } from "../../scripts/added-pension.js";
import { ALPHA_NORMAL_PENSION_AGE } from "../../scripts/member-timeline.js";
import earlyPaymentReductionFactorsForNpa from "../../data/factors/early-payment-reduction-factors-for-npa-2026-01.js";

export class TotalPension {
    calculate(memberData) {
        const accruedAsAnnual = (new RegularPension).convertAccruedToAnnual(memberData);
        const earlyPaymentReductionFactorNpa = this.getEarlyPaymentReductionFactors(memberData.pensionStartAge);

        const totalPension = accruedAsAnnual + (new RegularPension).calculate(memberData) + (new AddedPension).calculate(memberData);

        return Math.round(earlyPaymentReductionFactorNpa * totalPension);
    }
    /**
     * @param {Number} earlyRetirementAge
     */
    getEarlyPaymentReductionFactors = (earlyRetirementAge) => {
        // EPA is effective pension age which can be up to NPA -3
        // Currently EPA is not part of this calculator
        return earlyPaymentReductionFactorsForNpa[ALPHA_NORMAL_PENSION_AGE][earlyRetirementAge];
    };
}
