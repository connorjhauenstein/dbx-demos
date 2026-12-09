import type { ReactNode } from 'react';
import { Callout, Skeleton } from './ui/kit';
import { ConfigContext, useConfigLoader } from '../data/config';

export function ConfigGate({ children }: { children: ReactNode }) {
  const s = useConfigLoader();
  if (s.status === 'loading') return <div className="main"><Skeleton lines={2} /></div>;
  if (s.status === 'error') {
    return <div className="main"><Callout title="The app configuration is invalid">{s.message}. Fix the bundle variables (see docs/ADOPTING.md) and redeploy.</Callout></div>;
  }
  return <ConfigContext.Provider value={s.config}>{children}</ConfigContext.Provider>;
}
