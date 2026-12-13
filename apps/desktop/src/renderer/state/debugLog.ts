import { create } from 'zustand';

export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';
export type LogSource = 'renderer' | 'main';

export interface LogEntry {
  id: number;
  ts: number;
  level: LogLevel;
  source: LogSource;
  message: string;
}

interface DebugLogState {
  entries: LogEntry[];
  errorCount: number;
  add: (level: LogLevel, source: LogSource, message: string) => void;
  clear: () => void;
}

const MAX_ENTRIES = 1000;
let nextId = 1;

export const useDebugLog = create<DebugLogState>((set) => ({
  entries: [],
  errorCount: 0,
  add: (level, source, message) =>
    set((state) => {
      const entry: LogEntry = { id: nextId++, ts: Date.now(), level, source, message };
      const entries = [...state.entries, entry];
      if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
      return { entries, errorCount: state.errorCount + (level === 'error' ? 1 : 0) };
    }),
  clear: () => set({ entries: [], errorCount: 0 }),
}));

/** Push a log entry from anywhere (non-component code). */
export function pushLog(level: LogLevel, source: LogSource, message: string): void {
  useDebugLog.getState().add(level, source, message);
}
