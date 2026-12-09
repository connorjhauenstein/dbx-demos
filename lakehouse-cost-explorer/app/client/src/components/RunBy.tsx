import { idTail } from '../data/labels';
import { isPrincipalId, usePrincipalNames } from '../data/usePrincipals';
import { Tip } from './ui/kit';

/** Who ran a query. A user is their email; a service principal is its name (from the app list or the workspace), with the
 *  name and full application id on hover. */
export function RunBy({ id, appName }: { id: string; appName?: string | null }) {
  const names = usePrincipalNames([id]);
  if (!isPrincipalId(id)) {
    return <Tip onlyIfTruncated text={id}><span className="ellipsis">{id}</span></Tip>;
  }
  const name = appName ?? names.get(id.toLowerCase()) ?? null;
  return (
    <Tip text={<><b>{name ?? 'Service principal'}</b><br /><span className="mono">{id}</span>{!name && <><br />Name not found in this workspace</>}</>}>
      <span className="ellipsis">{name ?? 'Service principal'}<span className="muted"> · {idTail(id)}</span></span>
    </Tip>
  );
}
