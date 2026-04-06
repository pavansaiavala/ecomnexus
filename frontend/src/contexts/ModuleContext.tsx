import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

const DEFAULT_MODULES = [
  'dashboard',
  'orders',
  'products',
  'inventory',
  'customers',
  'logistics',
  'finance',
  'returns',
  'tickets',
  'settings',
  'reports',
] as const;

type ModuleName = string;

const STORAGE_KEY = 'nexus_enabled_modules';

function loadModules(): Set<ModuleName> {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return new Set(JSON.parse(stored) as string[]);
    }
  } catch {
    // ignore parse errors
  }
  return new Set<ModuleName>(DEFAULT_MODULES);
}

function saveModules(modules: Set<ModuleName>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...modules]));
}

interface ModuleContextValue {
  enabledModules: Set<ModuleName>;
  hasModule: (name: ModuleName) => boolean;
  toggleModule: (name: ModuleName) => void;
  allModules: readonly string[];
}

const ModuleContext = createContext<ModuleContextValue | undefined>(undefined);

export function ModuleProvider({ children }: { children: ReactNode }) {
  const [enabledModules, setEnabledModules] = useState<Set<ModuleName>>(loadModules);

  const hasModule = useCallback(
    (name: ModuleName) => enabledModules.has(name),
    [enabledModules]
  );

  const toggleModule = useCallback((name: ModuleName) => {
    setEnabledModules((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      saveModules(next);
      return next;
    });
  }, []);

  return (
    <ModuleContext.Provider
      value={{
        enabledModules,
        hasModule,
        toggleModule,
        allModules: DEFAULT_MODULES,
      }}
    >
      {children}
    </ModuleContext.Provider>
  );
}

export function useModules(): ModuleContextValue {
  const ctx = useContext(ModuleContext);
  if (!ctx) throw new Error('useModules must be used within ModuleProvider');
  return ctx;
}
