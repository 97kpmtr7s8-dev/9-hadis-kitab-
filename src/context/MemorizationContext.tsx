import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  loadMemorizationRecords,
  persistMemorizationRecords,
  type MemorizationCompletionRecord,
} from '../utils/memorization.ts';

interface MemorizationContextValue {
  globalMemorizationMode: boolean;
  setGlobalMemorizationMode: React.Dispatch<React.SetStateAction<boolean>>;
  toggleGlobalMemorizationMode: () => void;
  completedRecords: Record<string, MemorizationCompletionRecord>;
  totalCompletedHadiths: number;
  recordCompletion: (
    hadithId: string,
    durationMs: number,
  ) => { record: MemorizationCompletionRecord; isNewBest: boolean };
}

const MemorizationContext = createContext<MemorizationContextValue | null>(null);

export const MemorizationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [globalMemorizationMode, setGlobalMemorizationMode] = useState(false);
  const [completedRecords, setCompletedRecords] = useState<
    Record<string, MemorizationCompletionRecord>
  >(() => loadMemorizationRecords());

  const toggleGlobalMemorizationMode = useCallback(() => {
    setGlobalMemorizationMode((prev) => !prev);
  }, []);

  const recordCompletion = useCallback((hadithId: string, durationMs: number) => {
    const safeDuration = Math.max(1000, Math.round(durationMs));
    let createdRecord: MemorizationCompletionRecord = {
      hadithId,
      completionCount: 1,
      lastDurationMs: safeDuration,
      bestDurationMs: safeDuration,
      lastCompletedAt: new Date().toISOString(),
    };
    let isNewBest = true;

    setCompletedRecords((prev) => {
      const existing = prev[hadithId];
      if (existing) {
        isNewBest = safeDuration < existing.bestDurationMs;
        createdRecord = {
          hadithId,
          completionCount: existing.completionCount + 1,
          lastDurationMs: safeDuration,
          bestDurationMs: Math.min(existing.bestDurationMs, safeDuration),
          lastCompletedAt: new Date().toISOString(),
        };
      }
      const next = { ...prev, [hadithId]: createdRecord };
      persistMemorizationRecords(next);
      return next;
    });

    return { record: createdRecord, isNewBest };
  }, []);

  const totalCompletedHadiths = useMemo(
    () => Object.keys(completedRecords).length,
    [completedRecords],
  );

  const value = useMemo<MemorizationContextValue>(
    () => ({
      globalMemorizationMode,
      setGlobalMemorizationMode,
      toggleGlobalMemorizationMode,
      completedRecords,
      totalCompletedHadiths,
      recordCompletion,
    }),
    [
      globalMemorizationMode,
      toggleGlobalMemorizationMode,
      completedRecords,
      totalCompletedHadiths,
      recordCompletion,
    ],
  );

  return (
    <MemorizationContext.Provider value={value}>{children}</MemorizationContext.Provider>
  );
};

export function useMemorization(): MemorizationContextValue {
  const ctx = useContext(MemorizationContext);
  if (!ctx) {
    throw new Error('useMemorization must be used within a MemorizationProvider');
  }
  return ctx;
}
