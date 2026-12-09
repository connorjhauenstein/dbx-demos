import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { ConfigContext } from '../data/config';
import type { PublicConfig } from '../lib/config-schema';

export const mockConfig: PublicConfig = {
  appTitle: 'Lakehouse Cost Explorer', theme: 'databricks', workspaceHost: 'https://example.cloud.databricks.com',
  servicePrincipalId: '00000000-0000-0000-0000-000000000000', workspaceIds: ['1234567890'],
  levels: [{ key: 'cost_function', aliases: [] }, { key: 'cost_service', aliases: [] }],
  splitChain: ['tag:cost_function', 'tag:cost_service', 'tag:@@dbt_model_name', 'client_application', 'executed_by'],
  priceBasis: 'list', discountPct: 0, storageUsdPerGbMonth: 0.023, defaultLookbackDays: 30, maxLookbackDays: 90, cacheTtlSeconds: 3600, prewarmIntervalMinutes: 0, prewarmAtMinute: null, authMode: 'sp',
  queryParams: { workspace_ids: '1234567890', levels_json: '[["cost_function"],["cost_service"]]', split_chain_json: '[]' },
};

export const WithApp = ({ children, config = mockConfig }: { children: ReactNode; config?: PublicConfig }) => (
  <ConfigContext.Provider value={config}><MemoryRouter>{children}</MemoryRouter></ConfigContext.Provider>
);
