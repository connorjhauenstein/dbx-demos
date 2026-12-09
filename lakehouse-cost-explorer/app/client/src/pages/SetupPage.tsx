import { SetupPanelView } from '../components/SetupPanel';
import { useAppConfig } from '../data/config';
import { useProbes } from '../data/useProbes';

export function SetupPage() {
  const cfg = useAppConfig();
  return <SetupPanelView probes={useProbes()} servicePrincipalId={cfg.servicePrincipalId} authMode={cfg.authMode} />;
}
