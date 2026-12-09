import { Callout, Pill } from './ui/kit';
import { grantStatements } from '../data/setup';
import type { ProbeResult } from '../data/useProbes';

export function SetupPanelView({ probes, servicePrincipalId, authMode }: { probes: ProbeResult[]; servicePrincipalId: string | null; authMode: 'sp' | 'obo' }) {
  const failing = probes.filter((p) => p.status === 'failed');
  // OBO: queries run as the signed-in user, so grant the viewer (or a group of cost viewers), not the app.
  const principal = authMode === 'obo' ? '<your user or a cost-viewers group>' : servicePrincipalId ?? '<app service principal application id>';
  const grants = grantStatements(principal, failing);
  const who = authMode === 'obo' ? 'Your account' : "The app's service principal";
  return (
    <section className="panel">
      <p className="small muted">Checked as {authMode === 'obo' ? 'your account' : "the app's service principal"}.</p>
      <div className="table-wrap">
        <table className="dtable">
          <thead><tr><th>System table</th><th>Access</th></tr></thead>
          <tbody>
            {probes.map((p) => (
              <tr key={p.table}>
                <td><span className="mono">{p.table}</span></td>
                <td>{p.status === 'ok' ? <Pill tone="ok">Readable</Pill> : p.status === 'failed' ? <Pill tone="bad">Not readable</Pill> : <Pill>Checking…</Pill>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {grants.length > 0 && (
        <Callout tone="warn" title={`${who} cannot read some system tables`}>A metastore admin needs to run:<pre>{grants.join('\n')}</pre></Callout>
      )}
    </section>
  );
}
