import { createContext, useContext, useEffect, useState } from 'react';
import { PublicConfigSchema, type PublicConfig } from '../lib/config-schema';

export const ConfigContext = createContext<PublicConfig | null>(null);

export function useAppConfig(): PublicConfig {
  const cfg = useContext(ConfigContext);
  if (!cfg) throw new Error('useAppConfig must be used inside <ConfigGate>');
  return cfg;
}

export type ConfigLoad = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; config: PublicConfig };

/** One bootstrap fetch; everything else is query hooks. */
export function useConfigLoader(): ConfigLoad {
  const [state, setState] = useState<ConfigLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    fetch('/api/config')
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${await r.text()}`))))
      .then((j) => { if (live) setState({ status: 'ready', config: PublicConfigSchema.parse(j) }); })
      .catch((e: unknown) => { if (live) setState({ status: 'error', message: e instanceof Error ? e.message : String(e) }); });
    return () => { live = false; };
  }, []);
  return state;
}
