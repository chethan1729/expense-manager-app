import { useEffect, useState } from "react";
import { Preferences } from "@capacitor/preferences";

export type DependentType = "Wife" | "Father" | "Mother" | "Child";

export interface Dependent {
  id: string;
  name: string;
  type: DependentType;
}

export interface ProfileData {
  name: string;
  dependents: Dependent[];
}

const STORAGE_KEY = "expense-manager-profile";

export function useProfile() {
  const [profile, setProfile] = useState<ProfileData>({ name: "", dependents: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProfile() {
      try {
        const { value } = await Preferences.get({ key: STORAGE_KEY });
        if (value) {
          setProfile(JSON.parse(value));
        } else {
          const local = localStorage.getItem(STORAGE_KEY);
          if (local) {
            setProfile(JSON.parse(local));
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

  return { profile, updateProfile, addDependent, updateDependent, deleteDependent, loading };
}
