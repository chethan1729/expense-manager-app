import { useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, FileText, Phone, ShieldCheck } from "lucide-react";
import type { InsurancePolicy } from "@/hooks/useInsurance";
import type { ClaimFlow, ProfileData } from "@/hooks/useProfile";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface SosButtonProps {
  profile: ProfileData;
  policies: InsurancePolicy[];
}

function getPersonName(profile: ProfileData, id: string) {
  if (id === "primary") return profile.name || "Primary insured";
  return profile.dependents.find((dependent) => dependent.id === id)?.name || "Unknown person";
}

function getFlowTitle(flow: ClaimFlow, profile: ProfileData) {
  const person = getPersonName(profile, flow.insuredPersonId);
  if (flow.eventType.toLowerCase() === "death") return `Death of ${person}`;
  if (flow.eventType.toLowerCase() === "hospitalization") return `${person} is Hospitalized`;
  return `${person}: ${flow.eventType}`;
}

export function SosButton({ profile, policies }: SosButtonProps) {
  const [open, setOpen] = useState(false);
  const [activeFlowId, setActiveFlowId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const flows = profile.claimFlows || [];
  const activeFlow = flows.find((flow) => flow.id === activeFlowId);
  const activeStep = activeFlow?.steps[stepIndex];
  const stepPolicy = policies.find((policy) => policy.id === activeStep?.insurancePolicyId);

  const closeDialog = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setActiveFlowId(null);
      setStepIndex(0);
    }
  };

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="icon"
          aria-label="Open SOS emergency insurance flows"
          className="h-10 w-10 shrink-0 rounded-full bg-red-600 text-white shadow-md hover:bg-red-700 focus-visible:ring-red-500"
        >
          <AlertTriangle className="h-5 w-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        {!activeFlow || !activeStep ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-red-600" />Emergency insurance help</DialogTitle>
              <DialogDescription>Select the situation to open its configured claim journey.</DialogDescription>
            </DialogHeader>
            {flows.length ? (
              <div className="space-y-2">
                {flows.map((flow) => (
                  <button
                    key={flow.id}
                    type="button"
                    onClick={() => { setActiveFlowId(flow.id); setStepIndex(0); }}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border p-4 text-left transition-colors hover:border-red-300 hover:bg-red-50/60 dark:hover:bg-red-950/20"
                  >
                    <span>
                      <span className="block font-medium">{getFlowTitle(flow, profile)}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{flow.steps.length} {flow.steps.length === 1 ? "insurance step" : "insurance steps"}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                No SOS journeys configured. Add one in Profile.
              </div>
            )}
          </>
        ) : (
          <>
            <DialogHeader>
              <p className="text-xs font-semibold uppercase text-red-600">{getFlowTitle(activeFlow, profile)}</p>
              <DialogTitle>{activeStep.description || stepPolicy?.name || "Claim instructions"}</DialogTitle>
              <DialogDescription>Step {stepIndex + 1} of {activeFlow.steps.length}</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />{stepPolicy?.name || "Insurance policy unavailable"}</div>
                {stepPolicy && <p className="mt-1 text-xs text-muted-foreground">{stepPolicy.type} · Sum insured ₹{Number(stepPolicy.sumInsured || 0).toLocaleString("en-IN")}</p>}
                {activeStep.benefit && <div className="mt-3 rounded-md bg-background p-3 text-sm"><span className="block text-xs font-medium text-muted-foreground">Selected benefit</span><span>{activeStep.benefit}</span></div>}
                {activeStep.benefitDescription && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{activeStep.benefitDescription}</p>}
              </div>

              {activeStep.description && <p className="whitespace-pre-line text-sm leading-relaxed">{activeStep.description}</p>}

              <div className="flex flex-wrap gap-2">
                {activeStep.linkUrl && <a className="inline-flex items-center gap-2 rounded-md bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 dark:bg-blue-950/30 dark:text-blue-300" href={activeStep.linkUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Open configured link</a>}
                {stepPolicy?.documentsUrl && <a className="inline-flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300" href={stepPolicy.documentsUrl} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" />Documents</a>}
                {stepPolicy?.appWebsiteUrl && <a className="inline-flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300" href={stepPolicy.appWebsiteUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Insurer app/site</a>}
                {stepPolicy?.phoneNumber && <a className="inline-flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300" href={`tel:${stepPolicy.phoneNumber}`}><Phone className="h-4 w-4" />Call {stepPolicy.phoneNumber}</a>}
              </div>

              <div className="flex items-center justify-between border-t pt-3">
                <Button variant="ghost" size="sm" onClick={() => stepIndex === 0 ? setActiveFlowId(null) : setStepIndex((index) => index - 1)}><ArrowLeft className="mr-1 h-4 w-4" />{stepIndex === 0 ? "All situations" : "Previous"}</Button>
                {stepIndex < activeFlow.steps.length - 1 ? (
                  <Button size="sm" onClick={() => setStepIndex((index) => index + 1)}>Next step<ArrowRight className="ml-1 h-4 w-4" /></Button>
                ) : <Button size="sm" onClick={() => closeDialog(false)}>Done</Button>}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
