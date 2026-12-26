import { useState } from "react";
import { Check, ExternalLink, FolderOpen, HeartPulse, Image as ImageIcon, Phone, Plus, Shield, Trash2, UserRound, X } from "lucide-react";
import { useInsurance, INSURANCE_TYPES, type InsurancePolicy, type InsuranceType } from "@/hooks/useInsurance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProfileData } from "@/hooks/useProfile";

type InsuranceForm = Omit<InsurancePolicy, "id">;

const emptyForm = (): InsuranceForm => ({
  name: "",
  type: "Health",
  description: "",
  image: "",
  documentsUrl: "",
  appWebsiteUrl: "",
  phoneNumber: "",
  primaryInsuredId: "",
  primaryInsuredName: "",
  coveredDependentIds: [],
  coveredDependentNames: {},
  sumInsured: 0,
  monthlyPremium: 0,
  benefits: [],
});

interface InsurancePageProps extends ReturnType<typeof useInsurance> {
  benefitsPolicyId: string | null;
  onShowBenefits: (id: string) => void;
  profile: ProfileData;
}

export function InsurancePage({
  policies,
  addPolicy,
  updatePolicy,
  deletePolicy,
  benefitsPolicyId,
  onShowBenefits,
  profile,
}: InsurancePageProps) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InsuranceForm>(emptyForm);
  const [benefitDraft, setBenefitDraft] = useState("");
  const [typeFilter, setTypeFilter] = useState<InsuranceType | "all">("all");
  const [nameFilter, setNameFilter] = useState("all");
  const benefitsPolicy = policies.find((policy) => policy.id === benefitsPolicyId);
  const mainNames = [...new Set([profile.name, ...(profile.aliases || [])].map((name) => name.trim()).filter(Boolean))];
  const dependentNames = profile.dependents.flatMap((dependent) => [dependent.name, ...(dependent.aliases || [])]
    .filter(Boolean)
    .map((name) => ({ id: dependent.id, name, type: dependent.type })));
  const coveredPeople = [
    ...(profile.name ? [{ id: "primary", name: profile.name, type: "Self", aliases: profile.aliases || [] }] : []),
    ...profile.dependents,
  ];
  const filteredPolicies = policies.filter((policy) => {
    const matchesType = typeFilter === "all" || policy.type === typeFilter;
    const selectedIdentity = nameFilter.startsWith("primary:")
      ? "primary"
      : nameFilter.startsWith("dependent:") ? nameFilter.slice(10).split(":")[0] : nameFilter;
    const selectedNames = selectedIdentity === "primary"
      ? mainNames
      : coveredPeople.find((person) => person.id === selectedIdentity)
        ? [coveredPeople.find((person) => person.id === selectedIdentity)!.name, ...coveredPeople.find((person) => person.id === selectedIdentity)!.aliases]
        : [];
    const coveredIds = policy.coveredDependentIds || [];
    const coveredNames = policy.coveredDependentNames || {};
    const matchesName = nameFilter === "all"
      || policy.primaryInsuredId === selectedIdentity
      || coveredIds.includes(selectedIdentity)
      || selectedNames.includes(policy.primaryInsuredName || "")
      || selectedNames.includes(coveredNames[selectedIdentity] || "");
    return matchesType && matchesName;
  });

  const getPersonName = (id?: string) => {
    if (!id || id === "primary") return profile.name || "Primary insured";
    return profile.dependents.find((dependent) => dependent.id === id)?.name || "";
  };

  const getCoverageSummary = (policy: InsurancePolicy) => {
    const primaryId = policy.primaryInsuredId || (profile.name ? "primary" : "");
    const primaryName = policy.primaryInsuredName || getPersonName(primaryId);
    const covered = (policy.coveredDependentIds || [])
      .map((id) => coveredPeople.find((person) => person.id === id))
      .filter((person): person is (typeof coveredPeople)[number] => Boolean(person));

    if (!primaryName || primaryName === "Primary insured") return "";
    if (!covered.length) return `Insured for ${primaryName} (Primary)`;
    const dependentNames = covered.map((dependent) => `${policy.coveredDependentNames?.[dependent.id] || dependent.name} (${dependent.type})`).join(" and ");
    return `Insured for ${primaryName} (Primary) and ${dependentNames}`;
  };

  const getInsuredAsLabel = (policy: InsurancePolicy) => {
    const primaryId = policy.primaryInsuredId || (profile.name ? "primary" : "");
    const primaryName = policy.primaryInsuredName || getPersonName(primaryId);
    const covered = (policy.coveredDependentIds || [])
      .map((id) => coveredPeople.find((person) => person.id === id))
      .filter((person): person is (typeof coveredPeople)[number] => Boolean(person));
    const coveredNames = covered.map((dependent) => `${policy.coveredDependentNames?.[dependent.id] || dependent.name} (${dependent.type})`);
    return [primaryName, ...coveredNames].filter(Boolean).join(" · ");
  };

  const resetForm = () => {
    setForm({ ...emptyForm(), primaryInsuredId: profile.name ? "primary" : "" });
    setBenefitDraft("");
  };

  const addBenefit = () => {
    const benefit = benefitDraft.trim();
    if (!benefit) return;
    setForm((current) => ({ ...current, benefits: [...current.benefits, benefit] }));
    setBenefitDraft("");
  };

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setForm((current) => ({ ...current, image: reader.result as string }));
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const openEdit = (policy: InsurancePolicy) => {
    setAdding(false);
    setEditingId(policy.id);
    setForm({
      ...policy,
      image: policy.image || "",
      documentsUrl: policy.documentsUrl || "",
      appWebsiteUrl: policy.appWebsiteUrl || "",
      phoneNumber: policy.phoneNumber || "",
      primaryInsuredId: policy.primaryInsuredId || (profile.name ? "primary" : ""),
      primaryInsuredName: policy.primaryInsuredName || (policy.primaryInsuredId && policy.primaryInsuredId !== "primary"
        ? profile.dependents.find((dependent) => dependent.id === policy.primaryInsuredId)?.name || ""
        : profile.name || ""),
      coveredDependentIds: [...(policy.coveredDependentIds || [])],
      coveredDependentNames: { ...(policy.coveredDependentNames || {}) },
      benefits: [...(policy.benefits || [])],
    });
  };

  const savePolicy = (id?: string) => {
    const policy: InsuranceForm = {
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      documentsUrl: form.documentsUrl.trim() || undefined,
      appWebsiteUrl: form.appWebsiteUrl?.trim() || undefined,
      phoneNumber: form.phoneNumber?.trim() || undefined,
      primaryInsuredName: form.primaryInsuredId ? (form.primaryInsuredName?.trim() || getPersonName(form.primaryInsuredId) || undefined) : undefined,
      image: form.image || undefined,
    };
    if (!policy.name) return;
    if (id) updatePolicy(id, policy);
    else addPolicy(policy);
    setAdding(false);
    setEditingId(null);
    resetForm();
  };

  const cancelForm = () => {
    setAdding(false);
    setEditingId(null);
    resetForm();
  };

  const renderForm = (policyId?: string) => (
    <div className="rounded-lg border border-primary/30 bg-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-name">Insurance name</label>
          <Input id="insurance-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Family Health Cover" autoFocus />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-type">Insurance type</label>
          <Select value={form.type} onValueChange={(type) => setForm({ ...form, type: type as InsuranceType })}>
            <SelectTrigger id="insurance-type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {INSURANCE_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="insurance-description" className="text-xs font-medium text-muted-foreground">Description</label>
        <Textarea id="insurance-description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Add policy details" rows={2} />
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground">Policy photo</label>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="flex-1" onClick={() => document.getElementById("insurance-image-upload")?.click()}>
            <ImageIcon className="mr-2 h-4 w-4" />{form.image ? "Change photo" : "Attach photo"}
          </Button>
          <input id="insurance-image-upload" type="file" className="hidden" accept="image/*" onChange={handleImageUpload} />
          {form.image && <Button type="button" variant="ghost" size="icon" aria-label="Remove photo" onClick={() => setForm({ ...form, image: "" })}><X className="h-4 w-4" /></Button>}
        </div>
        {form.image && <img src={form.image} alt="Policy preview" className="h-36 w-full rounded-md border object-cover" />}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-sum">Total sum insured (₹)</label>
          <Input id="insurance-sum" type="number" min="0" step="0.01" value={form.sumInsured} onChange={(event) => setForm({ ...form, sumInsured: Math.max(0, Number(event.target.value) || 0) })} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-premium">Monthly premium (₹)</label>
          <Input id="insurance-premium" type="number" min="0" step="0.01" value={form.monthlyPremium} onChange={(event) => setForm({ ...form, monthlyPremium: Math.max(0, Number(event.target.value) || 0) })} placeholder="0" />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-documents">Documents link</label>
        <Input id="insurance-documents" type="url" value={form.documentsUrl || ""} onChange={(event) => setForm({ ...form, documentsUrl: event.target.value })} placeholder="https://drive.google.com/..." />
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-app-website">App or website link</label>
        <Input id="insurance-app-website" type="url" value={form.appWebsiteUrl || ""} onChange={(event) => setForm({ ...form, appWebsiteUrl: event.target.value })} placeholder="https://..." />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Primary insured</label>
          <Select
            value={form.primaryInsuredId === "primary"
              ? `main:${encodeURIComponent(form.primaryInsuredName || profile.name)}`
              : form.primaryInsuredId
                ? `dependent:${form.primaryInsuredId}:${encodeURIComponent(form.primaryInsuredName || getPersonName(form.primaryInsuredId))}`
                : "none"}
            onValueChange={(value) => {
              if (value.startsWith("main:")) {
                setForm({ ...form, primaryInsuredId: "primary", primaryInsuredName: decodeURIComponent(value.slice(5)) });
              } else if (value.startsWith("dependent:")) {
                const [dependentId, ...encodedName] = value.slice(10).split(":");
                setForm({ ...form, primaryInsuredId: dependentId, primaryInsuredName: decodeURIComponent(encodedName.join(":")) });
              } else {
                setForm({ ...form, primaryInsuredId: "", primaryInsuredName: "" });
              }
            }}
          >
            <SelectTrigger aria-label="Primary insured"><SelectValue placeholder="Select primary insured" /></SelectTrigger>
            <SelectContent>
              {!profile.name && <SelectItem value="none">Not configured</SelectItem>}
              {mainNames.map((name, index) => <SelectItem key={`${name}-${index}`} value={`main:${encodeURIComponent(name)}`}>{name} ({index === 0 ? "Primary" : "Alternate name"})</SelectItem>)}
              {dependentNames.map((dependent, index) => <SelectItem key={`${dependent.id}-${index}`} value={`dependent:${dependent.id}:${encodeURIComponent(dependent.name)}`}>{dependent.name} ({dependent.type})</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-phone">Phone number</label>
          <Input id="insurance-phone" type="tel" value={form.phoneNumber || ""} onChange={(event) => setForm({ ...form, phoneNumber: event.target.value })} placeholder="Insurance helpline or customer number" />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground">Covered people</label>
        {coveredPeople.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {coveredPeople.map((dependent) => {
              const isCovered = form.coveredDependentIds.includes(dependent.id);
              const registeredNames = [...new Set([dependent.name, ...(dependent.aliases || [])].filter(Boolean))];
              return (
                <div key={dependent.id} className="space-y-2 rounded-md border px-3 py-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={isCovered}
                      onChange={(event) => {
                        const coveredDependentNames = { ...(form.coveredDependentNames || {}) };
                        if (event.target.checked) {
                          coveredDependentNames[dependent.id] = coveredDependentNames[dependent.id] || dependent.name;
                          setForm({ ...form, coveredDependentIds: [...form.coveredDependentIds, dependent.id], coveredDependentNames });
                        } else {
                          delete coveredDependentNames[dependent.id];
                          setForm({
                            ...form,
                            coveredDependentIds: form.coveredDependentIds.filter((id) => id !== dependent.id),
                            coveredDependentNames,
                          });
                        }
                      }}
                      className="rounded border-input"
                    />
                    <span>{dependent.name} <span className="text-muted-foreground">({dependent.type === "Self" ? "You" : dependent.type})</span></span>
                  </label>
                  {isCovered && registeredNames.length > 1 && (
                    <Select
                      value={encodeURIComponent(form.coveredDependentNames?.[dependent.id] || dependent.name)}
                      onValueChange={(value) => setForm({
                        ...form,
                        coveredDependentNames: { ...form.coveredDependentNames, [dependent.id]: decodeURIComponent(value) },
                      })}
                    >
                      <SelectTrigger className="h-9 text-xs" aria-label={`Registered name for ${dependent.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {registeredNames.map((name) => <SelectItem key={name} value={encodeURIComponent(name)}>{name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">Add dependents in Profile to select coverage.</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="insurance-benefit">Benefits</label>
        <div className="flex gap-2">
          <Input
            id="insurance-benefit"
            value={benefitDraft}
            onChange={(event) => setBenefitDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addBenefit(); } }}
            placeholder="Add a benefit"
          />
          <Button type="button" size="icon" variant="outline" aria-label="Add benefit" onClick={addBenefit} disabled={!benefitDraft.trim()}><Plus className="h-4 w-4" /></Button>
        </div>
        {form.benefits.length > 0 && (
          <ul className="space-y-1.5">
            {form.benefits.map((benefit, index) => (
              <li key={`${benefit}-${index}`} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
                <span>{benefit}</span>
                <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${benefit}`} onClick={() => setForm({ ...form, benefits: form.benefits.filter((_, itemIndex) => itemIndex !== index) })}><X className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between border-t pt-3">
        {policyId ? (
          <ConfirmDeleteDialog title="Delete this insurance policy?" description="This policy and its details will be permanently removed." onConfirm={() => { deletePolicy(policyId); cancelForm(); }}>
            <Button size="sm" variant="ghost" className="text-destructive"><Trash2 className="mr-1 h-4 w-4" />Delete</Button>
          </ConfirmDeleteDialog>
        ) : <span />}
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={cancelForm}><X className="mr-1 h-4 w-4" />Cancel</Button>
          <Button size="sm" onClick={() => savePolicy(policyId)} disabled={!form.name.trim()}><Check className="mr-1 h-4 w-4" />Save policy</Button>
        </div>
      </div>
    </div>
  );

  if (benefitsPolicy) {
    return (
      <section className="space-y-4">
        <div className="flex items-start gap-3 border-b pb-4">
          <div className="rounded-md bg-rose-100 p-2 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"><HeartPulse className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase text-muted-foreground">{benefitsPolicy.type}</p>
            <h2 className="font-heading text-lg font-semibold">{benefitsPolicy.name} benefits</h2>
          </div>
        </div>
        <ul className="divide-y rounded-md border bg-card">
          {getCoverageSummary(benefitsPolicy) && (
            <li className="flex items-start gap-3 p-4 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><span>{getCoverageSummary(benefitsPolicy)}</span></li>
          )}
          {(benefitsPolicy.benefits || []).map((benefit, index) => <li key={`${benefit}-${index}`} className="flex items-start gap-3 p-4 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><span>{benefit}</span></li>)}
        </ul>
        {(benefitsPolicy.benefits || []).length === 0 && !getCoverageSummary(benefitsPolicy) && (
          <div className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">No benefits have been added to this policy yet.</div>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-heading font-semibold text-foreground">My Insurance</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{typeFilter === "all" ? policies.length : `${filteredPolicies.length} of ${policies.length}`} {policies.length === 1 ? "policy" : "policies"}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <Select value={nameFilter} onValueChange={setNameFilter}>
            <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filter by insured name"><SelectValue placeholder="All names" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All names</SelectItem>
              {mainNames.map((name, index) => <SelectItem key={`${name}-${index}`} value={`primary:${index}`}>{name}</SelectItem>)}
              {dependentNames.map((dependent, index) => <SelectItem key={`${dependent.id}-${index}`} value={`dependent:${dependent.id}:${encodeURIComponent(dependent.name)}`}>{dependent.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={(type) => setTypeFilter(type as InsuranceType | "all")}>
            <SelectTrigger className="w-full sm:w-[140px]" aria-label="Filter by insurance type"><SelectValue placeholder="All types" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {INSURANCE_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="col-span-2 w-full sm:col-span-1 sm:w-auto" onClick={() => { resetForm(); setEditingId(null); setAdding(true); }}><Plus className="mr-1 h-4 w-4" />Add policy</Button>
        </div>
      </div>

      {adding && renderForm()}

      <div className="grid gap-4 md:grid-cols-2">
        {filteredPolicies.map((policy) => editingId === policy.id ? (
          <div key={policy.id} className="md:col-span-2">{renderForm(policy.id)}</div>
        ) : (
          <article
            key={policy.id}
            className="cursor-pointer overflow-hidden rounded-xl border bg-card transition-all hover:border-primary/40 hover:shadow-md"
            onClick={() => openEdit(policy)}
          >
            <div className="relative h-36 w-full bg-muted">
              {policy.image ? <img src={policy.image} alt={policy.name} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-muted-foreground"><Shield className="h-10 w-10 opacity-25" /></div>}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <span className="absolute left-3 top-3 rounded-sm bg-background/90 px-2 py-1 text-[11px] font-semibold text-foreground">{policy.type}</span>
              <div className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-2 p-3">
                <h3 className="min-w-0 truncate font-heading text-sm font-bold text-white drop-shadow-lg">{policy.name}</h3>
                <Button variant="secondary" size="sm" onClick={(event) => { event.stopPropagation(); openEdit(policy); }}>Edit</Button>
              </div>
            </div>
            <div className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs text-muted-foreground">Sum insured</span>
                  <span className="font-heading text-sm font-semibold">₹{policy.sumInsured.toLocaleString("en-IN")}</span>
                </div>
                <div>
                  <span className="block text-xs text-muted-foreground">Monthly premium</span>
                  <span className="font-heading text-sm font-semibold">₹{policy.monthlyPremium.toLocaleString("en-IN")}</span>
                </div>
              </div>
              {(policy.primaryInsuredId || profile.name) && getInsuredAsLabel(policy) && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><UserRound className="h-3.5 w-3.5" />Insured as {getInsuredAsLabel(policy)}</p>
              )}
              {policy.description && (
                <p className="whitespace-pre-line rounded-lg border border-dotted border-border/80 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  {policy.description}
                </p>
              )}
              {policy.phoneNumber && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-foreground"><Phone className="h-3.5 w-3.5 text-primary" /><a href={`tel:${policy.phoneNumber}`} onClick={(event) => event.stopPropagation()} className="hover:underline">{policy.phoneNumber}</a></p>
              )}
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                {policy.documentsUrl && (
                  <a href={policy.documentsUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-600 transition-colors hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-400 dark:hover:bg-emerald-900/40">
                    <FolderOpen className="h-3 w-3" />Documents
                  </a>
                )}
                <Button variant="ghost" size="sm" className="h-auto rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-blue-600 hover:bg-blue-100 dark:bg-blue-950/30 dark:text-blue-400 dark:hover:bg-blue-900/40" onClick={(event) => { event.stopPropagation(); onShowBenefits(policy.id); }}>{`Benefits (${policy.benefits.length})`}</Button>
                {policy.appWebsiteUrl && <a href={policy.appWebsiteUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-600 transition-colors hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-400 dark:hover:bg-emerald-900/40"><ExternalLink className="h-3 w-3" />Open App/Website</a>}
              </div>
            </div>
          </article>
        ))}
      </div>

      {policies.length === 0 && !adding && (
        <div className="rounded-md border border-dashed py-12 text-center text-muted-foreground">
          <Shield className="mx-auto mb-3 h-10 w-10 opacity-30" />
          <p className="text-sm">No insurance policies added yet.</p>
          <Button variant="link" size="sm" onClick={() => setAdding(true)}>Add your first policy</Button>
        </div>
      )}
      {policies.length > 0 && filteredPolicies.length === 0 && (
        <div className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
          No policies match this insurance type.
        </div>
      )}
    </section>
  );
}