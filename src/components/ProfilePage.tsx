import { useState } from "react";
import { Check, Plus, Trash2, UserRound, UsersRound, X } from "lucide-react";
import { useProfile, type ClaimFlow, type ClaimFlowStep, type Dependent, type DependentType } from "@/hooks/useProfile";
import type { InsurancePolicy } from "@/hooks/useInsurance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";

const DEPENDENT_TYPES: DependentType[] = ["Wife", "Father", "Mother", "Child"];
const FLOW_EVENTS = ["Hospitalization", "Death", "Accident", "Critical illness", "Other"];
type FlowStepDraft = Omit<ClaimFlowStep, "id">;
type FlowDraft = Omit<ClaimFlow, "id" | "steps"> & { steps: FlowStepDraft[] };

export function ProfilePage({
  profile,
  updateProfile,
  addDependent,
  updateDependent,
  deleteDependent,
  addClaimFlow,
  updateClaimFlow,
  deleteClaimFlow,
  policies,
}: ReturnType<typeof useProfile> & { policies: InsurancePolicy[] }) {
  const [dependentDraft, setDependentDraft] = useState({ name: "", type: "Wife" as DependentType, aliases: [] as string[] });
  const [editingDependentId, setEditingDependentId] = useState<string | null>(null);
  const [dependentAliasDraft, setDependentAliasDraft] = useState("");
  const [aliasDraft, setAliasDraft] = useState("");
  const [flowDraft, setFlowDraft] = useState<FlowDraft | null>(null);
  const [editingFlowId, setEditingFlowId] = useState<string | null>(null);

  const people = [
    ...(profile.name ? [{ id: "primary", name: profile.name, type: "Primary" }] : []),
    ...profile.dependents.map((dependent) => ({ id: dependent.id, name: dependent.name, type: dependent.type })),
  ];

  const startNewFlow = () => {
    setEditingFlowId(null);
    setFlowDraft({
      insuredPersonId: profile.name ? "primary" : profile.dependents[0]?.id || "unselected",
      eventType: FLOW_EVENTS[0],
      steps: [{ insurancePolicyId: "", description: "" }],
    });
  };

  const editFlow = (flow: ClaimFlow) => {
    setEditingFlowId(flow.id);
    setFlowDraft({
      insuredPersonId: flow.insuredPersonId,
      eventType: flow.eventType,
      steps: flow.steps.map(({ insurancePolicyId, description, benefit, benefitDescription, linkUrl }) => ({ insurancePolicyId, description, benefit, benefitDescription, linkUrl })),
    });
  };

  const saveFlow = () => {
    if (!flowDraft || !flowDraft.insuredPersonId || !flowDraft.eventType || !flowDraft.steps.some((step) => step.insurancePolicyId)) return;
    const savedSteps = flowDraft.steps
      .filter((step) => step.insurancePolicyId)
      .map((step) => ({ ...step, id: crypto.randomUUID() }));
    if (editingFlowId) updateClaimFlow(editingFlowId, { ...flowDraft, steps: savedSteps });
    else addClaimFlow({ ...flowDraft, steps: savedSteps });
    setFlowDraft(null);
    setEditingFlowId(null);
  };

  const flowPersonName = (id: string) => people.find((person) => person.id === id)?.name || "Unknown person";
  const flowQuestion = (flow: ClaimFlow) => flow.eventType.toLowerCase() === "death"
    ? `Death of ${flowPersonName(flow.insuredPersonId)}`
    : `${flowPersonName(flow.insuredPersonId)} is ${flow.eventType === "Hospitalization" ? "Hospitalized" : `affected by ${flow.eventType}`}`;

  const saveDependent = () => {
    const name = dependentDraft.name.trim();
    if (!name) return;

    if (editingDependentId) {
      updateDependent(editingDependentId, { name, type: dependentDraft.type, aliases: dependentDraft.aliases });
      setEditingDependentId(null);
    } else {
      addDependent({ name, type: dependentDraft.type, aliases: [] });
    }
    setDependentDraft({ name: "", type: "Wife", aliases: [] });
    setDependentAliasDraft("");
    setDependentAliasDraft("");
  };

  const openEdit = (dependent: Dependent) => {
    setEditingDependentId(dependent.id);
    setDependentDraft({ name: dependent.name, type: dependent.type, aliases: [...(dependent.aliases || [])] });
  };

  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-heading text-lg font-semibold text-foreground">My Profile</h2>
        <p className="text-xs text-muted-foreground">Configure the names used across insurance policies.</p>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center"><UserRound className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">
            <label htmlFor="profile-name" className="block text-xs font-medium text-muted-foreground mb-1">My name</label>
            <Input id="profile-name" value={profile.name} onChange={(event) => updateProfile({ name: event.target.value })} placeholder="Enter your name" />
          </div>
        </div>
        <div className="space-y-2 border-t pt-3">
          <label htmlFor="profile-alias" className="block text-xs font-medium text-muted-foreground">Other registered names</label>
          <div className="flex gap-2">
            <Input id="profile-alias" value={aliasDraft} onChange={(event) => setAliasDraft(event.target.value)} placeholder="e.g. Chethan Kalmane Suresh" />
            <Button type="button" size="icon" aria-label="Add name variant" disabled={!aliasDraft.trim()} onClick={() => {
              const alias = aliasDraft.trim();
              if (!alias || [profile.name, ...(profile.aliases || [])].some((name) => name.toLowerCase() === alias.toLowerCase())) return;
              updateProfile({ aliases: [...(profile.aliases || []), alias] });
              setAliasDraft("");
            }}><Plus className="h-4 w-4" /></Button>
          </div>
          {(profile.aliases || []).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {(profile.aliases || []).map((alias) => (
                <span key={alias} className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs">
                  {alias}
                  <button type="button" onClick={() => updateProfile({ aliases: profile.aliases.filter((name) => name !== alias) })} aria-label={`Remove ${alias}`} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <UsersRound className="h-5 w-5 text-primary" />
          <h3 className="font-heading text-sm font-semibold">Dependents</h3>
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
          <Input value={dependentDraft.name} onChange={(event) => setDependentDraft({ ...dependentDraft, name: event.target.value })} placeholder="Dependent name" />
          <Select value={dependentDraft.type} onValueChange={(type) => setDependentDraft({ ...dependentDraft, type: type as DependentType })}>
            <SelectTrigger aria-label="Dependent type"><SelectValue /></SelectTrigger>
            <SelectContent>{DEPENDENT_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="icon" onClick={saveDependent} disabled={!dependentDraft.name.trim()} aria-label={editingDependentId ? "Save dependent" : "Add dependent"}>
            {editingDependentId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </Button>
        </div>

          {editingDependentId && (
            <div className="space-y-2 rounded-md bg-muted/30 p-3">
              <label htmlFor="dependent-alias" className="block text-xs font-medium text-muted-foreground">Other registered names</label>
              <div className="flex gap-2">
                <Input id="dependent-alias" value={dependentAliasDraft} onChange={(event) => setDependentAliasDraft(event.target.value)} placeholder="Alternate name for this dependent" />
                <Button type="button" size="icon" aria-label="Add dependent name variant" disabled={!dependentAliasDraft.trim()} onClick={() => {
                  const alias = dependentAliasDraft.trim();
                  if (!alias || [dependentDraft.name, ...dependentDraft.aliases].some((name) => name.toLowerCase() === alias.toLowerCase())) return;
                  setDependentDraft({ ...dependentDraft, aliases: [...dependentDraft.aliases, alias] });
                  setDependentAliasDraft("");
                }}><Plus className="h-4 w-4" /></Button>
              </div>
              {dependentDraft.aliases.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {dependentDraft.aliases.map((alias) => (
                    <span key={alias} className="inline-flex items-center gap-1 rounded-full bg-background px-3 py-1 text-xs">
                      {alias}
                      <button type="button" aria-label={`Remove ${alias}`} onClick={() => setDependentDraft({ ...dependentDraft, aliases: dependentDraft.aliases.filter((name) => name !== alias) })} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

        {editingDependentId && (
            <Button variant="ghost" size="sm" onClick={() => { setEditingDependentId(null); setDependentDraft({ name: "", type: "Wife", aliases: [] }); setDependentAliasDraft(""); }}>
            <X className="mr-1 h-4 w-4" />Cancel edit
          </Button>
        )}

        {profile.dependents.length ? (
          <div className="divide-y rounded-lg border">
            {profile.dependents.map((dependent) => (
              <div key={dependent.id} className="flex items-center justify-between gap-3 px-3 py-3">
                <button className="min-w-0 flex-1 text-left" onClick={() => openEdit(dependent)}>
                  <span className="block truncate text-sm font-medium">{dependent.name}</span>
                  <span className="text-xs text-muted-foreground">{dependent.type}</span>
                  {(dependent.aliases || []).length > 0 && <span className="mt-1 block truncate text-[11px] text-muted-foreground">Also known as {(dependent.aliases || []).join(", ")}</span>}
                </button>
                <ConfirmDeleteDialog title="Remove this dependent?" description="They will be removed from your profile and can no longer be selected for insurance coverage." onConfirm={() => deleteDependent(dependent.id)}>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${dependent.name}`} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                </ConfirmDeleteDialog>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No dependents configured yet.</div>
        )}
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-sm font-semibold">Emergency claim flows</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">Step-by-step instructions available from SOS.</p>
          </div>
          <Button size="sm" variant="outline" onClick={startNewFlow}><Plus className="mr-1 h-4 w-4" />Add flow</Button>
        </div>

        {flowDraft && (
          <div className="space-y-4 rounded-lg border border-primary/30 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-heading text-sm font-semibold">{editingFlowId ? "Edit emergency flow" : "New emergency flow"}</h4>
              <Button type="button" variant="ghost" size="sm" onClick={() => { setFlowDraft(null); setEditingFlowId(null); }}><X className="mr-1 h-4 w-4" />Cancel</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Who is this for?</label>
                <Select value={flowDraft.insuredPersonId || "unselected"} onValueChange={(id) => setFlowDraft({ ...flowDraft, insuredPersonId: id === "unselected" ? "" : id })}>
                  <SelectTrigger aria-label="Flow insured person"><SelectValue placeholder="Select person" /></SelectTrigger>
                  <SelectContent>
                    {!people.length && <SelectItem value="unselected">Configure a name in Profile first</SelectItem>}
                    {people.map((person) => <SelectItem key={person.id} value={person.id}>{person.name} ({person.type})</SelectItem>)}
                  </SelectContent>
                </Select>
                {!people.length && <p className="text-xs text-amber-700 dark:text-amber-300">Add your name or a dependent above before saving an emergency flow.</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">What is the flow for?</label>
                <Select value={flowDraft.eventType} onValueChange={(eventType) => setFlowDraft({ ...flowDraft, eventType })}>
                  <SelectTrigger aria-label="Flow event"><SelectValue /></SelectTrigger>
                  <SelectContent>{FLOW_EVENTS.map((event) => <SelectItem key={event} value={event}>{event}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>

            {flowDraft.steps.map((step, index) => {
              const policy = policies.find((item) => item.id === step.insurancePolicyId);
              return (
                <div key={index} className="space-y-3 rounded-md border bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium">Step {index + 1}</h4>
                    {flowDraft.steps.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label={`Remove step ${index + 1}`} onClick={() => setFlowDraft({ ...flowDraft, steps: flowDraft.steps.filter((_, stepIndex) => stepIndex !== index) })}><X className="h-4 w-4" /></Button>}
                  </div>
                  <Select value={step.insurancePolicyId || "none"} onValueChange={(insurancePolicyId) => setFlowDraft({ ...flowDraft, steps: flowDraft.steps.map((item, stepIndex) => stepIndex === index ? { ...item, insurancePolicyId: insurancePolicyId === "none" ? "" : insurancePolicyId, benefit: "" } : item) })}>
                    <SelectTrigger aria-label={`Insurance policy for step ${index + 1}`}><SelectValue placeholder="Select insurance" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Select insurance</SelectItem>
                      {policies.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} ({item.type})</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Textarea value={step.description} onChange={(event) => setFlowDraft({ ...flowDraft, steps: flowDraft.steps.map((item, stepIndex) => stepIndex === index ? { ...item, description: event.target.value } : item) })} placeholder="What should the family do for this policy?" rows={2} />
                  {policy && (
                    <>
                      <Select value={step.benefit || "none"} onValueChange={(benefit) => setFlowDraft({ ...flowDraft, steps: flowDraft.steps.map((item, stepIndex) => stepIndex === index ? { ...item, benefit: benefit === "none" ? "" : benefit } : item) })}>
                        <SelectTrigger aria-label={`Covered benefit for step ${index + 1}`}><SelectValue placeholder="Select a policy benefit (optional)" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No specific benefit</SelectItem>
                          {policy.benefits.map((benefit) => <SelectItem key={benefit} value={benefit}>{benefit}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {step.benefit && <Textarea value={step.benefitDescription || ""} onChange={(event) => setFlowDraft({ ...flowDraft, steps: flowDraft.steps.map((item, stepIndex) => stepIndex === index ? { ...item, benefitDescription: event.target.value } : item) })} placeholder="Notes about this benefit" rows={2} />}
                      <Input type="url" value={step.linkUrl || ""} onChange={(event) => setFlowDraft({ ...flowDraft, steps: flowDraft.steps.map((item, stepIndex) => stepIndex === index ? { ...item, linkUrl: event.target.value } : item) })} placeholder="Optional claim or hospital link (https://...)" />
                    </>
                  )}
                </div>
              );
            })}

            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setFlowDraft({ ...flowDraft, steps: [...flowDraft.steps, { insurancePolicyId: "", description: "" }] })}><Plus className="mr-1 h-4 w-4" />Add insurance step</Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => { setFlowDraft(null); setEditingFlowId(null); }}>Cancel</Button>
                <Button type="button" size="sm" onClick={saveFlow} disabled={!flowDraft.insuredPersonId || !flowDraft.steps.some((step) => step.insurancePolicyId)}><Check className="mr-1 h-4 w-4" />Save flow</Button>
              </div>
            </div>
          </div>
        )}

        {profile.claimFlows.length ? (
          <div className="space-y-2">
            {profile.claimFlows.map((flow) => (
              <div key={flow.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{flowQuestion(flow)}</p>
                  <p className="text-xs text-muted-foreground">{flow.steps.length} insurance {flow.steps.length === 1 ? "step" : "steps"}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" onClick={() => editFlow(flow)}>Edit</Button>
                  <ConfirmDeleteDialog title="Delete this emergency flow?" description="This step-by-step claim guide will be removed from SOS." onConfirm={() => deleteClaimFlow(flow.id)}>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${flowQuestion(flow)}`} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                  </ConfirmDeleteDialog>
                </div>
              </div>
            ))}
          </div>
        ) : !flowDraft && <div className="rounded-lg border border-dashed py-7 text-center text-sm text-muted-foreground">No emergency flows configured yet.</div>}
      </div>
    </section>
  );
}
