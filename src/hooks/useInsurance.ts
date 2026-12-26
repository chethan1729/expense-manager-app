import { useEffect, useState } from "react";
import { Preferences } from "@capacitor/preferences";

export const INSURANCE_TYPES = [
  "Health",
  "Term",
  "Corporate Health",
  "Life",
  "Vehicle",
  "Travel",
  "Other",
] as const;

export type InsuranceType = (typeof INSURANCE_TYPES)[number];

export interface InsurancePolicy {
  id: string;
  name: string;
  type: InsuranceType;
  description: string;
  image?: string;
  documentsUrl?: string;
  appWebsiteUrl?: string;
  phoneNumber?: string;
  primaryInsuredId?: string;
  primaryInsuredName?: string;
  coveredDependentIds: string[];
  coveredDependentNames?: Record<string, string>;
  sumInsured: number;
  monthlyPremium: number;
  benefits: string[];
}

const STORAGE_KEY = "expense-manager-insurance";

export function useInsurance() {
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadPolicies() {
      try {
        const { value } = await Preferences.get({ key: STORAGE_KEY });
        if (value) {
          setPolicies(JSON.parse(value));
        } else {
          const local = localStorage.getItem(STORAGE_KEY);
          if (local) {
            setPolicies(JSON.parse(local));
            await Preferences.set({ key: STORAGE_KEY, value: local });
            localStorage.removeItem(STORAGE_KEY);
          }
        }
      } catch (error) {
        console.error("Error loading insurance policies:", error);
      } finally {
        setLoading(false);
      }
    }

    loadPolicies();
  }, []);

  useEffect(() => {
    if (!loading) {
      Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(policies) });
    }
  }, [policies, loading]);

  const addPolicy = (policy: Omit<InsurancePolicy, "id">) => {
    setPolicies((current) => [...current, { ...policy, id: crypto.randomUUID() }]);
  };

  const updatePolicy = (id: string, updates: Partial<Omit<InsurancePolicy, "id">>) => {
    setPolicies((current) => current.map((policy) => (policy.id === id ? { ...policy, ...updates } : policy)));
  };

  const deletePolicy = (id: string) => {
    setPolicies((current) => current.filter((policy) => policy.id !== id));
  };

  return { policies, addPolicy, updatePolicy, deletePolicy, loading };
}