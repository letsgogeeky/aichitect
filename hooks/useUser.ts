"use client";

import { useState, useEffect } from "react";
import { useSession, signIn as authSignIn, signOut as authSignOut } from "next-auth/react";
import type { SavedStack } from "@/lib/types";

export interface SessionUser {
  /** profiles.id */
  id: string;
  githubUsername: string;
  avatarUrl: string | null;
}

export interface UseUserResult {
  user: SessionUser | null;
  loading: boolean;
  savedStacks: SavedStack[];
  savedStacksLoading: boolean;
  refreshSavedStacks: () => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

export function useUser(): UseUserResult {
  const { data: session, status } = useSession();
  const user: SessionUser | null = session?.user?.id
    ? {
        id: session.user.id,
        githubUsername: session.user.githubUsername,
        avatarUrl: session.user.avatarUrl,
      }
    : null;
  const userId = user?.id ?? null;

  const [savedStacks, setSavedStacks] = useState<SavedStack[]>([]);
  const [savedStacksLoading, setSavedStacksLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // Derived — cleared whenever user is null so no setState in effect body needed
  const resolvedStacks = userId ? savedStacks : [];

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      setSavedStacksLoading(true);
      try {
        const r = await fetch("/api/stacks");
        const data: SavedStack[] = r.ok ? await r.json() : [];
        if (!cancelled) setSavedStacks(data ?? []);
      } catch {
        // leave stacks as-is on error
      } finally {
        if (!cancelled) setSavedStacksLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  return {
    user,
    loading: status === "loading",
    savedStacks: resolvedStacks,
    savedStacksLoading,
    refreshSavedStacks: () => setRefreshKey((k) => k + 1),
    signIn: async () => {
      await authSignIn("github", { redirectTo: window.location.pathname + window.location.search });
    },
    signOut: async () => {
      await authSignOut({ redirectTo: window.location.pathname });
    },
  };
}
