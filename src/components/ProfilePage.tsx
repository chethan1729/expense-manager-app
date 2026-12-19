import { useState } from "react";
import { Check, Plus, Trash2, UserRound, UsersRound, X } from "lucide-react";
import { useProfile, type Dependent, type DependentType } from "@/hooks/useProfile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";

const DEPENDENT_TYPES: DependentType[] = ["Wife", "Father", "Mother", "Child"];

export function ProfilePage(props: ReturnType<typeof useProfile>) {
  const { profile, updateProfile, addDependent, updateDependent, deleteDependent } = props;
  const [dependentDraft, setDependentDraft] = useState({ name: "", type: "Wife" as DependentType });
  const [editingDependentId, setEditingDependentId] = useState<string | null>(null);

  const saveDependent = () => {
    const name = dependentDraft.name.trim();
    if (!name) return;

    if (editingDependentId) {
      updateDependent(editingDependentId, { name, type: dependentDraft.type });
      setEditingDependentId(null);
    } else {
      addDependent({ name, type: dependentDraft.type });
    }
    setDependentDraft({ name: "", type: "Wife" });
  };

  const openEdit = (dependent: Dependent) => {
    setEditingDependentId(dependent.id);
    setDependentDraft({ name: dependent.name, type: dependent.type });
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
          <Button variant="ghost" size="sm" onClick={() => { setEditingDependentId(null); setDependentDraft({ name: "", type: "Wife" }); }}>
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
    </section>
  );
}
