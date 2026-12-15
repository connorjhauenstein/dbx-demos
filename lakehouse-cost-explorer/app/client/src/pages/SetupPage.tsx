import { ProductLevelView } from '../components/ProductLevel';
import { SetupPanelView } from '../components/SetupPanel';
import { useAppConfig } from '../data/config';
import { useProbes } from '../data/useProbes';
import { useProductLevel } from '../data/useProductLevel';
import { useFilters } from '../data/url-state';

export function SetupPage() {
  const cfg = useAppConfig();
  const [filters] = useFilters();
  return (
    <>
      <SetupPanelView probes={useProbes()} servicePrincipalId={cfg.servicePrincipalId} authMode={cfg.authMode} />
      <ProductLevelView {...useProductLevel(filters)} />
    </>
  );
}
