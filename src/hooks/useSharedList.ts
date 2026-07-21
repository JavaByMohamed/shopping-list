import AsyncStorage from "@react-native-async-storage/async-storage";
import { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { supabase, supabaseConfigError } from "../lib/supabase";
import type { GroceryItem, Unit } from "../types";

const STORAGE_KEY = "shared-grocery:session";
const CATALOG_STORAGE_KEY = "shared-grocery:catalog";

type Session = {
  householdId: string;
  householdCode: string;
  householdName: string;
  memberName: string;
};

export type HouseholdCatalogEntry = {
  householdId: string;
  householdCode: string;
  householdName: string;
  lastMemberName: string;
  lastJoinedAt: string;
};

function normalizeJoinCode(value: string) {
  return value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

function generateJoinCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function getErrorMessage(error: unknown, fallback: string) {
  if (typeof error === "object" && error !== null && "message" in error) {
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === "string" && maybeMessage.trim().length > 0) {
      return maybeMessage;
    }
  }
  return fallback;
}

export function useSharedList() {
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [householdCode, setHouseholdCode] = useState<string | null>(null);
  const [householdName, setHouseholdName] = useState<string | null>(null);
  const [memberName, setMemberName] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<HouseholdCatalogEntry[]>([]);
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(supabaseConfigError);

  const saveSession = useCallback(async (session: Session) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }, []);

  const saveCatalog = useCallback(async (entries: HouseholdCatalogEntry[]) => {
    await AsyncStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(entries));
  }, []);

  const upsertCatalogEntry = useCallback(
    async (entry: Omit<HouseholdCatalogEntry, "lastJoinedAt">) => {
      setCatalog((current) => {
        const next: HouseholdCatalogEntry[] = [
          {
            ...entry,
            lastJoinedAt: new Date().toISOString()
          },
          ...current.filter((item) => item.householdCode !== entry.householdCode)
        ];
        void saveCatalog(next);
        return next;
      });
    },
    [saveCatalog]
  );

  const loadItems = useCallback(async (nextHouseholdId: string) => {
    if (!supabase) {
      throw new Error(
        "Missing Supabase environment variables. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
      );
    }

    const { data, error } = await supabase
      .from("grocery_items")
      .select("*")
      .eq("household_id", nextHouseholdId)
      .order("created_at", { ascending: true });

    if (error) {
      throw error;
    }

    setItems((data ?? []) as GroceryItem[]);
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadSession() {
      try {
        const [savedSession, savedCatalog] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          AsyncStorage.getItem(CATALOG_STORAGE_KEY)
        ]);

        if (savedCatalog && mounted) {
          const parsedCatalog = JSON.parse(savedCatalog) as HouseholdCatalogEntry[];
          setCatalog(
            parsedCatalog.map((entry) => ({
              ...entry,
              householdName: entry.householdName ?? entry.householdCode
            }))
          );
        }

        if (!savedSession || !mounted) {
          return;
        }

        const parsed = JSON.parse(savedSession) as Session;
        setHouseholdId(parsed.householdId);
        setHouseholdCode(parsed.householdCode ?? parsed.householdId);
        setHouseholdName(parsed.householdName ?? parsed.householdCode ?? parsed.householdId);
        setMemberName(parsed.memberName);
        await loadItems(parsed.householdId);
      } catch (error) {
        if (mounted) {
          setStartupError(getErrorMessage(error, "Failed to load saved household data."));
        }
      } finally {
        if (mounted) {
          setReady(true);
        }
      }
    }

    if (supabaseConfigError) {
      setReady(true);
      return () => {
        mounted = false;
      };
    }

    void loadSession();
    return () => {
      mounted = false;
    };
  }, [loadItems]);

  useEffect(() => {
    if (!householdId || !supabase) {
      return;
    }

    const client = supabase;
    const channel: RealtimeChannel = client
      .channel(`grocery_items:${householdId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "grocery_items",
          filter: `household_id=eq.${householdId}`
        },
        () => {
          void loadItems(householdId).catch((error: unknown) => {
            setStartupError(getErrorMessage(error, "Failed to refresh shared list."));
          });
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [householdId, loadItems]);

  const createHousehold = useCallback(
    async (newMemberName: string, newHouseholdName: string, requestedJoinCode?: string) => {
      if (!supabase) {
        throw new Error(
          "Missing Supabase environment variables. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
        );
      }

      setLoading(true);
      try {
        const normalizedCustomCode = requestedJoinCode ? normalizeJoinCode(requestedJoinCode) : "";
        const joinCode = normalizedCustomCode || generateJoinCode();
        const normalizedHouseholdName = newHouseholdName.trim();
        if (joinCode.length < 4 || joinCode.length > 20) {
          throw new Error("Household code must be 4-20 characters.");
        }
        if (normalizedHouseholdName.length < 2) {
          throw new Error("Household name must be at least 2 characters.");
        }

        const { data, error } = await supabase
          .from("households")
          .insert({ join_code: joinCode, household_name: normalizedHouseholdName })
          .select("id, join_code, household_name")
          .single();

        if (error) {
          if (error.code === "23505") {
            throw new Error("Household code already exists. Choose another one.");
          }
          throw error;
        }

        const nextHouseholdId = data.id as string;
        const nextHouseholdCode = data.join_code as string;
        const nextHouseholdName = data.household_name as string;

        const { error: memberError } = await supabase.from("household_members").insert({
          household_id: nextHouseholdId,
          member_name: newMemberName
        });

        if (memberError) {
          throw memberError;
        }

        const session: Session = {
          householdId: nextHouseholdId,
          householdCode: nextHouseholdCode,
          householdName: nextHouseholdName,
          memberName: newMemberName
        };
        setHouseholdId(nextHouseholdId);
        setHouseholdCode(nextHouseholdCode);
        setHouseholdName(nextHouseholdName);
        setMemberName(newMemberName);
        await saveSession(session);
        await upsertCatalogEntry({
          householdId: nextHouseholdId,
          householdCode: nextHouseholdCode,
          householdName: nextHouseholdName,
          lastMemberName: newMemberName
        });
        await loadItems(nextHouseholdId);
        return nextHouseholdCode;
      } finally {
        setLoading(false);
      }
    },
    [loadItems, saveSession, upsertCatalogEntry]
  );

  const joinHousehold = useCallback(
    async (providedCode: string, newMemberName: string) => {
      if (!supabase) {
        throw new Error(
          "Missing Supabase environment variables. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
        );
      }

      setLoading(true);
      try {
        const nextHouseholdCode = normalizeJoinCode(providedCode);
        if (nextHouseholdCode.length < 4 || nextHouseholdCode.length > 20) {
          throw new Error("Invalid household code.");
        }

        const { data, error } = await supabase
          .from("households")
          .select("id, join_code, household_name")
          .eq("join_code", nextHouseholdCode)
          .single();

        if (error || !data) {
          throw error ?? new Error("Household not found");
        }

        const nextHouseholdId = data.id as string;
        const normalizedMemberName = newMemberName.trim();
        if (normalizedMemberName.length < 2) {
          throw new Error("Name must be at least 2 characters.");
        }

        const { data: existingMember, error: existingMemberError } = await supabase
          .from("household_members")
          .select("id")
          .eq("household_id", nextHouseholdId)
          .eq("member_name", normalizedMemberName)
          .maybeSingle();

        if (existingMemberError) {
          throw existingMemberError;
        }

        if (!existingMember) {
          const { error: memberError } = await supabase.from("household_members").insert({
            household_id: nextHouseholdId,
            member_name: normalizedMemberName
          });

          if (memberError) {
            throw memberError;
          }
        }

        const session: Session = {
          householdId: nextHouseholdId,
          householdCode: data.join_code as string,
          householdName: (data.household_name as string) ?? (data.join_code as string),
          memberName: normalizedMemberName
        };
        setHouseholdId(nextHouseholdId);
        setHouseholdCode(data.join_code as string);
        setHouseholdName((data.household_name as string) ?? (data.join_code as string));
        setMemberName(normalizedMemberName);
        await saveSession(session);
        await upsertCatalogEntry({
          householdId: nextHouseholdId,
          householdCode: data.join_code as string,
          householdName: (data.household_name as string) ?? (data.join_code as string),
          lastMemberName: normalizedMemberName
        });
        await loadItems(nextHouseholdId);
      } finally {
        setLoading(false);
      }
    },
    [loadItems, saveSession, upsertCatalogEntry]
  );

  const addItem = useCallback(
    async (name: string, amount: number, unit: Unit) => {
      if (!supabase) {
        throw new Error(
          "Missing Supabase environment variables. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
        );
      }

      if (!householdId || !memberName) {
        throw new Error("You need to join a household first.");
      }

      const { error } = await supabase.from("grocery_items").insert({
        household_id: householdId,
        name,
        amount,
        unit,
        added_by: memberName
      });

      if (error) {
        throw error;
      }
    },
    [householdId, memberName]
  );

  const removeItem = useCallback(async (id: string) => {
    if (!supabase) {
      throw new Error(
        "Missing Supabase environment variables. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
      );
    }

    const { error } = await supabase.from("grocery_items").delete().eq("id", id);
    if (error) {
      throw error;
    }

    setItems((current) => current.filter((item) => item.id !== id));
    if (householdId) {
      await loadItems(householdId);
    }
  }, [householdId, loadItems]);

  const renameHousehold = useCallback(
    async (nextName: string) => {
      if (!supabase) {
        throw new Error(
          "Missing Supabase environment variables. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY."
        );
      }
      if (!householdId || !householdCode || !memberName) {
        throw new Error("You need to join a household first.");
      }

      const normalizedName = nextName.trim();
      if (normalizedName.length < 2) {
        throw new Error("Household name must be at least 2 characters.");
      }

      const { error } = await supabase
        .from("households")
        .update({ household_name: normalizedName })
        .eq("id", householdId);

      if (error) {
        throw error;
      }

      setHouseholdName(normalizedName);
      const session: Session = {
        householdId,
        householdCode,
        householdName: normalizedName,
        memberName
      };
      await saveSession(session);
      await upsertCatalogEntry({
        householdId,
        householdCode,
        householdName: normalizedName,
        lastMemberName: memberName
      });
    },
    [householdId, householdCode, memberName, saveSession, upsertCatalogEntry]
  );

  const leaveHousehold = useCallback(async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    setHouseholdId(null);
    setHouseholdCode(null);
    setHouseholdName(null);
    setMemberName(null);
    setItems([]);
  }, []);

  const rejoinCatalogHousehold = useCallback(
    async (entry: HouseholdCatalogEntry, overrideMemberName?: string) => {
      const candidateName = (overrideMemberName ?? entry.lastMemberName).trim();
      if (candidateName.length < 2) {
        throw new Error("Name must be at least 2 characters.");
      }
      await joinHousehold(entry.householdCode, candidateName);
    },
    [joinHousehold]
  );

  const removeCatalogHousehold = useCallback(
    async (code: string) => {
      const normalized = normalizeJoinCode(code);
      setCatalog((current) => {
        const next = current.filter((entry) => entry.householdCode !== normalized);
        void saveCatalog(next);
        return next;
      });
    },
    [saveCatalog]
  );

  const state = useMemo(
    () => ({
      ready,
      loading,
      householdId,
      householdCode,
      householdName,
      memberName,
      catalog,
      startupError,
      items
    }),
    [ready, loading, householdId, householdCode, householdName, memberName, catalog, startupError, items]
  );

  return {
    ...state,
    createHousehold,
    joinHousehold,
    rejoinCatalogHousehold,
    removeCatalogHousehold,
    renameHousehold,
    addItem,
    removeItem,
    leaveHousehold
  };
}
