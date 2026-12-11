'use client';

import React, { createContext, useContext, useState, ReactNode, useEffect, useCallback } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { fetchConsortiaByRole, Consortium } from '@/lib/api/services/consortia';

const STORAGE_KEY = 'selectedConsortiumIds';
const LEGACY_STORAGE_KEY = 'selectedConsortium';

interface ConsortiumContextType {
  // Every consortium the current user's role can see (including Closed ones)
  allConsortia: Consortium[];
  // The ids the user has explicitly checked in the header filter. Empty = no filter.
  selectedConsortiumIds: string[];
  setSelectedConsortiumIds: (ids: string[]) => void;
  // selectedConsortiumIds if non-empty, otherwise every id the role can see --
  // this is what callers should actually filter data with.
  effectiveConsortiumIds: string[];
  isFilterActive: boolean;
  // False once allConsortia has resolved at least once -- callers that fall
  // back to "show everything" while consortia are still loading can key off
  // this instead of treating an empty allConsortia as "the user has none."
  consortiaLoading: boolean;
  refreshConsortia: () => void;
}

const ConsortiumContext = createContext<ConsortiumContextType | undefined>(undefined);

export const ConsortiumProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [allConsortia, setAllConsortia] = useState<Consortium[]>([]);
  const [consortiaLoading, setConsortiaLoading] = useState(true);
  const [selectedConsortiumIds, setSelectedConsortiumIdsState] = useState<string[]>([]);

  // Load the saved filter selection on mount, migrating the old single-select key once.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setSelectedConsortiumIdsState(JSON.parse(saved));
        return;
      }
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        setSelectedConsortiumIdsState([legacy]);
      }
    } catch {
      // Malformed/unavailable localStorage -- fall back to no filter.
    }
  }, []);

  const loadConsortia = useCallback(async () => {
    if (!user) {
      setAllConsortia([]);
      setConsortiaLoading(false);
      return;
    }
    setConsortiaLoading(true);
    try {
      const consortia = await fetchConsortiaByRole(user);
      setAllConsortia(consortia);
    } catch {
      setAllConsortia([]);
    } finally {
      setConsortiaLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadConsortia();
  }, [loadConsortia]);

  const setSelectedConsortiumIds = useCallback((ids: string[]) => {
    setSelectedConsortiumIdsState(ids);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    }
  }, []);

  // Every page that reads effectiveConsortiumIds puts it in a useEffect/
  // useMemo dependency array, so a *new array reference* on every render --
  // even one with identical contents -- re-triggers all of their fetches.
  // ConsortiumProvider wraps the whole app, so it re-renders on basically
  // any state change anywhere (e.g. AuthContext's unmemoized value object),
  // which without this memoization meant those fetches were restarting far
  // more often than the user's filter selection actually changed, and could
  // show whichever one happened to resolve last.
  const allIds = React.useMemo(() => allConsortia.map((c) => c._id), [allConsortia]);
  // Drop any previously-selected id that's no longer in the role's visible set
  // (e.g. user switched roles) so effectiveConsortiumIds never references a
  // consortium the current role can't see.
  const validSelectedIds = React.useMemo(
    () => selectedConsortiumIds.filter((id) => allIds.includes(id)),
    [selectedConsortiumIds, allIds]
  );
  const effectiveConsortiumIds = React.useMemo(
    () => (validSelectedIds.length ? validSelectedIds : allIds),
    [validSelectedIds, allIds]
  );

  const value = React.useMemo<ConsortiumContextType>(() => ({
    allConsortia,
    selectedConsortiumIds: validSelectedIds,
    setSelectedConsortiumIds,
    effectiveConsortiumIds,
    isFilterActive: validSelectedIds.length > 0,
    consortiaLoading,
    refreshConsortia: loadConsortia,
  }), [allConsortia, validSelectedIds, setSelectedConsortiumIds, effectiveConsortiumIds, consortiaLoading, loadConsortia]);

  return (
    <ConsortiumContext.Provider value={value}>
      {children}
    </ConsortiumContext.Provider>
  );
};

export const useConsortium = () => {
  const context = useContext(ConsortiumContext);
  if (context === undefined) {
    throw new Error('useConsortium must be used within a ConsortiumProvider');
  }
  return context;
};
