# app/

The Lakehouse Cost Explorer app: Node server (`server/`), React client (`client/`), the cost model as SQL
(`config/queries-src/`), and the bundle (`databricks.yml`, with deployment configs in `customers/`).

- To deploy, see [../README.md](../README.md) (`./deploy.sh` from the folder above).
- To develop: `npm ci`, then `npm run dev`, `npm run test:unit`, `npm run typecheck`. More in [../docs/ADOPTING.md](../docs/ADOPTING.md).
