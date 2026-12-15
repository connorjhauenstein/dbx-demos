import { z } from 'zod';

export const PublicConfigSchema = z.object({
  appTitle: z.string(),
  theme: z.string(),
  workspaceHost: z.string(),
  servicePrincipalId: z.string().nullable(),
  workspaceIds: z.array(z.string()),
  levels: z.array(z.object({ key: z.string(), aliases: z.array(z.string()) })),
  splitChain: z.array(z.string()),
  discountPct: z.number(),
  tableOwnerTag: z.string(),
  defaultLookbackDays: z.number(),
  maxLookbackDays: z.number(),
  cacheTtlSeconds: z.number(),
  prewarmIntervalMinutes: z.number(),
  prewarmAtMinute: z.number().nullable(),
  authMode: z.enum(['sp', 'obo']),
  queryParams: z.object({ workspace_ids: z.string(), levels_json: z.string(), split_chain_json: z.string() }),
});
export type PublicConfig = z.infer<typeof PublicConfigSchema>;
