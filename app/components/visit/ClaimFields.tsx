"use client";

import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { codesText } from "@/lib/claim";
import { APPEAL_LEVEL_LABELS, PLAN_TYPE_LABELS } from "@/lib/sections";
import type { AppealLevel, Claim, CodeSystem, Payer, PlanType } from "@/lib/types";

/** What staff type into the claim form. Codes are typed one per line: "M54.16 Radiculopathy, lumbar region". */
export type ClaimForm = {
  payerName: string;
  memberId: string;
  groupId: string;
  fax: string;
  planType: PlanType;
  claimNumber: string;
  dateOfService: string;
  denialDate: string;
  serviceSystem: CodeSystem;
  servicesText: string;
  diagnosesText: string;
  billedAmount: string;
  reasonCode: string;
  rarcText: string;
  appealLevel: AppealLevel;
};

export function emptyClaimForm(): ClaimForm {
  return {
    payerName: "",
    memberId: "",
    groupId: "",
    fax: "",
    planType: "commercial",
    claimNumber: "",
    dateOfService: "",
    denialDate: "",
    serviceSystem: "CPT",
    servicesText: "",
    diagnosesText: "",
    billedAmount: "",
    reasonCode: "",
    rarcText: "",
    appealLevel: "first",
  };
}

export function claimFormFrom(payer: Payer, c: Claim): ClaimForm {
  return {
    payerName: payer.name,
    memberId: payer.memberId,
    groupId: payer.groupId ?? "",
    fax: payer.fax ?? "",
    planType: c.planType,
    claimNumber: c.claimNumber,
    dateOfService: c.dateOfService,
    denialDate: c.denialDate,
    serviceSystem: c.services[0]?.system ?? "CPT",
    servicesText: codesText(c.services),
    diagnosesText: codesText(c.diagnoses),
    billedAmount: c.billedAmount ?? "",
    reasonCode: c.carc ? `${c.group}-${c.carc}` : "",
    rarcText: c.rarc.join(", "),
    appealLevel: c.appealLevel,
  };
}

/** The JSON body the API reads with parseClaimBody. */
export function claimBody(f: ClaimForm) {
  return {
    payer: { name: f.payerName, memberId: f.memberId, groupId: f.groupId, fax: f.fax },
    claim: {
      claimNumber: f.claimNumber,
      dateOfService: f.dateOfService,
      denialDate: f.denialDate,
      serviceSystem: f.serviceSystem,
      servicesText: f.servicesText,
      diagnosesText: f.diagnosesText,
      billedAmount: f.billedAmount,
      reasonCode: f.reasonCode,
      rarcText: f.rarcText,
      planType: f.planType,
      appealLevel: f.appealLevel,
    },
  };
}

export function ClaimFields({ form, setForm, idPrefix = "cl" }: { form: ClaimForm; setForm: (f: ClaimForm) => void; idPrefix?: string }) {
  const set = (k: keyof ClaimForm) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const id = (k: string) => `${idPrefix}-${k}`;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-[1.4fr_1fr_1fr]">
        <Field label="Health plan" htmlFor={id("payer")}>
          <Input id={id("payer")} value={form.payerName} onChange={set("payerName")} maxLength={120} placeholder="e.g. Prairie Health Plan" />
        </Field>
        <Field label="Plan type" htmlFor={id("plan-type")} hint="Sets the default appeal window when the letter states none.">
          <Select id={id("plan-type")} value={form.planType} onChange={set("planType")}>
            {(Object.keys(PLAN_TYPE_LABELS) as PlanType[]).map((k) => (
              <option key={k} value={k}>
                {PLAN_TYPE_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Member ID" htmlFor={id("member")}>
          <Input id={id("member")} value={form.memberId} onChange={set("memberId")} maxLength={40} />
        </Field>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <Field label="Claim number" htmlFor={id("claim")}>
          <Input id={id("claim")} value={form.claimNumber} onChange={set("claimNumber")} maxLength={40} />
        </Field>
        <Field label="Date of service" htmlFor={id("dos")}>
          <Input id={id("dos")} type="date" value={form.dateOfService} onChange={set("dateOfService")} />
        </Field>
        <Field label="Date on the denial" htmlFor={id("denial-date")} hint="The appeal clock starts here.">
          <Input id={id("denial-date")} type="date" value={form.denialDate} onChange={set("denialDate")} />
        </Field>
      </div>
      <div className="grid gap-5 md:grid-cols-[160px_1fr_160px]">
        <Field label="Code type" htmlFor={id("system")}>
          <Select id={id("system")} value={form.serviceSystem} onChange={set("serviceSystem")}>
            <option value="CPT">CPT</option>
            <option value="HCPCS">HCPCS</option>
            <option value="NDC">NDC</option>
          </Select>
        </Field>
        <Field label="Billed service codes" htmlFor={id("services")} hint="One per line: the code, then a description. Typed by staff, never generated.">
          <Textarea id={id("services")} rows={2} value={form.servicesText} onChange={set("servicesText")} placeholder="72148 MRI lumbar spine without contrast" />
        </Field>
        <Field label="Billed amount" htmlFor={id("billed")}>
          <Input id={id("billed")} value={form.billedAmount} onChange={set("billedAmount")} maxLength={20} placeholder="$1,240.00" />
        </Field>
      </div>
      <Field label="Billed diagnosis codes (ICD-10-CM)" htmlFor={id("diagnoses")} hint="One per line, as on the claim, for example: M54.16 Radiculopathy, lumbar region">
        <Textarea id={id("diagnoses")} rows={2} value={form.diagnosesText} onChange={set("diagnosesText")} placeholder="M54.16 Radiculopathy, lumbar region" />
      </Field>
      <div className="grid gap-5 md:grid-cols-4">
        <Field label="Reason code (CARC)" htmlFor={id("carc")} hint="From the remittance, e.g. CO-50.">
          <Input id={id("carc")} value={form.reasonCode} onChange={set("reasonCode")} maxLength={8} placeholder="CO-50" />
        </Field>
        <Field label="Remark codes (optional)" htmlFor={id("rarc")} hint="e.g. M127">
          <Input id={id("rarc")} value={form.rarcText} onChange={set("rarcText")} maxLength={40} />
        </Field>
        <Field label="Appeal level" htmlFor={id("level")}>
          <Select id={id("level")} value={form.appealLevel} onChange={set("appealLevel")}>
            {(Object.keys(APPEAL_LEVEL_LABELS) as AppealLevel[]).map((k) => (
              <option key={k} value={k}>
                {APPEAL_LEVEL_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Appeals fax" htmlFor={id("fax")} hint="From the denial letter.">
          <Input id={id("fax")} value={form.fax} onChange={set("fax")} maxLength={40} placeholder="(555) 201-4490" />
        </Field>
      </div>
      <Field label="Group (optional)" htmlFor={id("group")}>
        <Input id={id("group")} value={form.groupId} onChange={set("groupId")} maxLength={40} />
      </Field>
    </div>
  );
}
