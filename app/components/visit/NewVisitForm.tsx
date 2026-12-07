"use client";

import { FlaskConical, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { asAppError, postJson } from "@/lib/client";
import type { ServiceOption } from "@/lib/criteria";
import { PLAN_TYPE_LABELS } from "@/lib/sections";
import type { SampleVisit } from "@/lib/samples";
import type { AppError } from "@/lib/types";
import { claimBody, ClaimFields, emptyClaimForm, type ClaimForm } from "./ClaimFields";

const MAX_TEXT_CHARS = 20_000;
const MAX_POLICY_CHARS = 8_000;

export function NewVisitForm({ samples, services }: { samples: SampleVisit[]; services: ServiceOption[] }) {
  const label = (key: string) => services.find((x) => x.key === key)?.label ?? key;
  const router = useRouter();
  const [patientName, setPatientName] = useState("");
  const [dob, setDob] = useState("");
  const [sex, setSex] = useState("");
  const [visitDate, setVisitDate] = useState(new Date().toISOString().slice(0, 10));
  const [setting, setSetting] = useState("Clinic visit");
  const [service, setService] = useState(services[0]?.key ?? "");
  const [form, setForm] = useState<ClaimForm>(emptyClaimForm());
  const [denialText, setDenialText] = useState("");
  const [note, setNote] = useState("");
  const [policyText, setPolicyText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  async function create(body: unknown, key: string) {
    setBusy(key);
    setError(null);
    try {
      const { id } = await postJson<{ id: string }>("/api/visits", body);
      router.push(`/visits/${id}`);
    } catch (err) {
      setError(asAppError(err));
      setBusy(null);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void create({ patientName, dob, sex, visitDate, setting, service, denialText, note, policyText, ...claimBody(form) }, "form");
  }

  return (
    <div className="flex flex-col gap-10">
      {samples.length ? (
        <section className="flex flex-col gap-4" aria-labelledby="samples-heading">
          <div className="flex items-center gap-2">
            <FlaskConical aria-hidden className="h-5 w-5" strokeWidth={1.5} />
            <h2 id="samples-heading" className="text-[24px] font-medium tracking-[-0.02em]">
              Start with a sample denial
            </h2>
          </div>
          <p className="text-[14px] text-graphite">Synthetic denial letters, notes and claims written for this kit. Each one hides something an appeal could get wrong.</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {samples.map((s) => (
              <li key={s.slug} className="flex flex-col gap-3 rounded-[16px] border border-fog bg-paper p-5">
                <div className="flex flex-col gap-1">
                  <span className="text-[16px] font-medium">{s.title}</span>
                  <span className="text-[14px] text-graphite">
                    {s.patient.name} · {s.payer.name}
                  </span>
                </div>
                <p className="text-[14px]">{s.blurb}</p>
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  <Badge tone="outline">
                    {s.claim.group}-{s.claim.carc}
                  </Badge>
                  <Badge tone="outline">{label(s.service)}</Badge>
                  {s.claim.planType !== "commercial" ? <Badge tone="outline">{PLAN_TYPE_LABELS[s.claim.planType]}</Badge> : null}
                  <Button size="sm" className="ml-auto" disabled={busy !== null} onClick={() => create({ sample: s.slug }, s.slug)}>
                    {busy === s.slug ? "Loading..." : "Load denial"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {error ? <ErrorNotice error={error} /> : null}

      <form onSubmit={submit} className="flex flex-col gap-6" aria-labelledby="own-heading">
        <h2 id="own-heading" className="text-[24px] font-medium tracking-[-0.02em]">
          Or load your own denial
        </h2>
        <div className="flex flex-col gap-5 rounded-[16px] bg-paper p-6 md:p-8">
          <div className="grid gap-5 md:grid-cols-[1.5fr_1fr_1fr]">
            <Field label="Patient name" htmlFor="patient-name">
              <Input id="patient-name" value={patientName} onChange={(e) => setPatientName(e.target.value)} maxLength={120} required />
            </Field>
            <Field label="Date of birth (optional)" htmlFor="dob">
              <Input id="dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </Field>
            <Field label="Sex (optional)" htmlFor="sex">
              <Select id="sex" value={sex} onChange={(e) => setSex(e.target.value)}>
                <option value="">Not given</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-5 md:grid-cols-[1fr_1fr_1.4fr]">
            <Field label="Date of the visit note" htmlFor="visit-date">
              <Input id="visit-date" type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} required />
            </Field>
            <Field label="Where" htmlFor="setting">
              <Select id="setting" value={setting} onChange={(e) => setSetting(e.target.value)}>
                <option>Clinic visit</option>
                <option>Telehealth visit</option>
                <option>Urgent care visit</option>
                <option>Consultation</option>
                <option>Hospital discharge</option>
              </Select>
            </Field>
            <Field label="Denied service" htmlFor="service" hint="Picks the policy the note is checked against (config/payer-criteria.json).">
              <Select id="service" value={service} onChange={(e) => setService(e.target.value)}>
                {services.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="flex flex-col gap-2 border-t border-fog pt-5">
            <h3 className="text-[16px] font-medium">Claim form</h3>
            <p className="text-[12px] text-graphite">Typed by staff from the remittance or the denial notice. The model never writes or suggests a code. Blanks are flagged before signing.</p>
          </div>
          <ClaimFields form={form} setForm={setForm} idPrefix="new" />

          <div className="flex flex-col gap-2 border-t border-fog pt-5">
            <h3 className="text-[16px] font-medium">Documents</h3>
            <p className="text-[12px] text-graphite">Use de-identified or synthetic documents until you have a BAA in place. Paste text, or load a .txt or .md file. One Text to JSON request reads all three.</p>
          </div>
          <TextBox id="denial" label="Denial letter or EOB" rows={10} value={denialText} setValue={setDenialText} max={MAX_TEXT_CHARS} required setError={setError} placeholder="Paste the whole denial letter: the reason, the policy it cites, what it says is missing, and how to appeal." />
          <TextBox id="note" label="Visit note" rows={12} value={note} setValue={setNote} max={MAX_TEXT_CHARS} required setError={setError} placeholder="Paste the whole note: history, what was tried and for how long, exam, results, assessment and plan." />
          <TextBox id="policy" label="Payer policy text (optional)" rows={6} value={policyText} setValue={setPolicyText} max={MAX_POLICY_CHARS} setError={setError} placeholder="If you have it, paste the criteria section of the policy the denial cites. The letter may quote the policy only from this text." />
        </div>
        <Button type="submit" disabled={busy !== null}>
          {busy === "form" ? "Saving..." : "Save and continue"}
        </Button>
      </form>
    </div>
  );
}

function TextBox({
  id,
  label,
  rows,
  value,
  setValue,
  max,
  required,
  placeholder,
  setError,
}: {
  id: string;
  label: string;
  rows: number;
  value: string;
  setValue: (v: string) => void;
  max: number;
  required?: boolean;
  placeholder: string;
  setError: (e: AppError | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) return setError({ title: "Text files only", message: "Load a .txt or .md file, or paste the text. For a PDF, copy the text out of it first." });
    if (file.size > max * 2) return setError({ title: "File too large", message: `This box takes up to ${max.toLocaleString()} characters.` });
    setValue((await file.text()).slice(0, max));
  }
  return (
    <div className="flex flex-col gap-2">
      <Field label={label} htmlFor={id} hint={`Up to ${max.toLocaleString()} characters.`}>
        <Textarea id={id} rows={rows} value={value} onChange={(e) => setValue(e.target.value)} maxLength={max} placeholder={placeholder} required={required} />
      </Field>
      <div>
        <input ref={fileRef} type="file" accept=".txt,.md,text/plain,text/markdown" className="hidden" onChange={onFile} aria-label={`Load a file for ${label}`} />
        <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          Load a .txt or .md file
        </Button>
      </div>
    </div>
  );
}
