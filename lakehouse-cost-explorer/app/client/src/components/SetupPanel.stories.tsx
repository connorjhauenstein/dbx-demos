import type { Meta, StoryObj } from '@storybook/react';
import { SetupPanelView } from './SetupPanel';
import { PROBES } from '../data/setup';

const meta = { title: 'Cost/SetupPanel', component: SetupPanelView } satisfies Meta<typeof SetupPanelView>;
export default meta;
type S = StoryObj<typeof meta>;
export const AllGood: S = { args: { authMode: 'sp', servicePrincipalId: 'abc-123', probes: PROBES.map((p) => ({ table: p.table, schema: p.schema, status: 'ok' as const })) } };
export const MissingGrants: S = { args: { authMode: 'sp', servicePrincipalId: 'abc-123', probes: PROBES.map((p, i) => ({ table: p.table, schema: p.schema, status: i < 3 ? 'failed' as const : 'ok' as const })) } };
export const MissingGrantsObo: S = { args: { authMode: 'obo', servicePrincipalId: null, probes: PROBES.map((p, i) => ({ table: p.table, schema: p.schema, status: i < 2 ? 'failed' as const : 'ok' as const })) } };
