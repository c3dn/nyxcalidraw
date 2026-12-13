# AGENTS.md — nyxcalidraw

Nyxta fork of [`excaliself`](https://github.com/excaliself/excaliself), serving the self-hosted collaborative whiteboard at `https://draw.nyxta.dev` (`ghcr.io/c3dn/nyxcalidraw`).

Upstream `excaliself` agent conventions live in `CLAUDE.md` and remain intentionally untouched below the `@AGENTS.md` pointer so upstream merges stay clean. Put Nyxta-specific instructions here.

## Nyxta Fork Conventions

- **Auth & access:** Runs with OIDC-only login (`OIDC_ONLY`), team role mapping (`nyxta_draw_role`), and live member revocation via `POST /api/internal/sync-user`.
- **Internal blog integration:** Exposes `/api/internal/blog/*` (listing, creation, and server-side SVG snapshot export) and the chromeless `/embed/draw/$id` route — see `docs/adr/0004-internal-blog-integration.md`.
- **MCP server:** Ships the built-in MCP server for collaborative drawing tools.
- **Upstream merge hygiene:** Keep diffs against upstream `CLAUDE.md`, `landing/`, and core upstream modules minimal and well-isolated.
- **Verification before PR:** Run `pnpm typecheck`, `pnpm i18n:check`, `pnpm lint`, and `pnpm test`.

## CMDB & Documentation Policy

- **CMDB manifest:** Any PR that adds, changes, or removes a public endpoint, integration, or deployable service metadata MUST update `.nyxta/cmdb.yaml` in the same PR. Private infrastructure, cluster, and auth bindings live exclusively in private `c3dn/nyxta-cloud` (`services.yaml`).
- **Keep docs current:** Operational or user-facing changes MUST update the relevant repository docs (`docs/adr/`, `README.md`, or upstream docs where applicable) and—when applicable—internal operator/user documentation in private `c3dn/nyxta-cloud` in the same change set.
- **Public-repo guardrail:** This repository is **public**. NEVER commit private IP addresses, internal or home-network hostnames, internal-only URLs, personal email addresses, or identity-provider realm internals in `AGENTS.md`, `.nyxta/cmdb.yaml`, or documentation.
