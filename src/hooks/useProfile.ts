import { useEffect, useState } from "react";
import { Preferences } from "@capacitor/preferences";

export type DependentType = "Wife" | "Father" | "Mother" | "Child";

export interface Dependent {
  id: string;
  name: string;
  type: DependentType;
  aliases: string[];
}

export interface ClaimFlowStep {
  id: string;
  insurancePolicyId: string;
  description: string;
  benefit?: string;
  benefitDescription?: string;
  linkUrl?: string;
}

export interface ClaimFlow {
  id: string;
  insuredPersonId: string;
  eventType: string;
  steps: ClaimFlowStep[];
}

export interface ProfileData {
  name: string;
  aliases: string[];
  dependents: Dependent[];
  claimFlows: ClaimFlow[];
}

const STORAGE_KEY = "expense-manager-profile";

export function useProfile() {
  const [profile, setProfile] = useState<ProfileData>({ name: "", aliases: [], dependents: [], claimFlows: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProfile() {
      try {
        const { value } = await Preferences.get({ key: STORAGE_KEY });
        if (value) {
          const data = JSON.parse(value);
          setProfile({
            name: data.name || "",
            aliases: Array.isArray(data.aliases) ? data.aliases : [],
            dependents: Array.isArray(data.dependents) ? data.dependents.map((dependent: Dependent) => ({
              ...dependent,
              aliases: Array.isArray(dependent.aliases) ? dependent.aliases : [],
            })) : [],
            claimFlows: Array.isArray(data.claimFlows) ? data.claimFlows : [],
          });
        } else {
          const local = localStorage.getItem(STORAGE_KEY);
          if (local) {
            const data = JSON.parse(local);
            setProfile({
              name: data.name || "",
              aliases: Array.isArray(data.aliases) ? data.aliases : [],
              dependents: Array.isArray(data.dependents) ? data.dependents.map((dependent: Dependent) => ({
                ...dependent,
                aliases: Array.isArray(dependent.aliases) ? dependent.aliases : [],
              })) : [],
              claimFlows: Array.isArray(data.claimFlows) ? data.claimFlows : [],
            });
            await Preferences.set({ key: STORAGE_KEY, value: local });
            localStorage.removeItem(STORAGE_KEY);
          }
        }
      } catch (error) {
        console.error("Error loading profile:", error);
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, []);

  useEffect(() => {
    if (!loading) {
      Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(profile) });
    }
  }, [profile, loading]);

  const updateProfile = (updates: Partial<ProfileData>) => {
    setProfile((current) => ({ ...current, ...updates }));
  };

  const addDependent = (dependent: Omit<Dependent, "id">) => {
    setProfile((current) => ({
      ...current,
      dependents: [...current.dependents, { ...dependent, id: crypto.randomUUID() }],
    }));
  };

  const updateDependent = (id: string, updates: Partial<Omit<Dependent, "id">>) => {
    setProfile((current) => ({
      ...current,
      dependents: current.dependents.map((dependent) => dependent.id === id ? { ...dependent, ...updates } : dependent),
    }));
  };

  const deleteDependent = (id: string) => {
    setProfile((current) => ({
      ...current,
      dependents: current.dependents.filter((dependent) => dependent.id !== id),
    }));
  };

    const addClaimFlow = (flow: Omit<ClaimFlow, "id">) => {
      setProfile((current) => ({
        ...current,
        claimFlows: [...current.claimFlows, { ...flow, id: crypto.randomUUID() }],
      }));
    };

    const updateClaimFlow = (id: string, updates: Partial<Omit<ClaimFlow, "id">>) => {
      setProfile((current) => ({
        ...current,
        claimFlows: current.claimFlows.map((flow) => flow.id === id ? { ...flow, ...updates } : flow),
      }));
    };

    const deleteClaimFlow = (id: string) => {
      setProfile((current) => ({
        ...current,
        claimFlows: current.claimFlows.filter((flow) => flow.id !== id),
      }));
    };

  return {
    profile,
    updateProfile,
    addDependent,
    updateDependent,
    deleteDependent,
    addClaimFlow,
    updateClaimFlow,
    deleteClaimFlow,
    loading,
  };
}
