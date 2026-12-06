---
status: accepted
---

# Internal Blog Integration API and Chromeless Embed

`nyxcalidraw` exposes a small internal HTTP surface under `/api/internal/blog/*` (listing, creating, and server-side SVG export of Drawings) guarded by a dedicated shared bearer secret (`NYXTA_BLOG_SECRET`) and cluster NetworkPolicy, plus a chromeless `/embed/draw/$id` route guarded by `Content-Security-Policy: frame-ancestors` (`BLOG_EMBED_ORIGINS`).

Every internal API request identifies the acting blog editor by email; `nyxcalidraw` resolves the member in `users` and enforces the exact same `accessibleTo` / `hasTeamAccess` Space rules as the browser and MCP. The embed route never mints sessions from the blog secret — it uses the browser's own same-site `draw.nyxta.dev` session (showing a popup/tab sign-in card if unauthenticated so IdP framing restrictions never trigger) and answers an origin-checked `postMessage` flush before the blog takes an SVG snapshot.

## Considered Options

- **Reuse MCP OAuth / personal access tokens from the blog CMS**: Requires every blog editor to manually connect OAuth or copy tokens even though both services run in the same cluster behind the same Keycloak realm.
- **Public Share links for blog rendering**: Would expose private drawings to unauthenticated visitors and couple published blog articles to live Nyxcalidraw uptime.

## Consequences

- `draw.nyxta.dev` stays strictly private to signed-in members; public blog readers only ever receive frozen SVG snapshots served by `nyxta-blog`.
- If `NYXTA_BLOG_SECRET` is unset, `/api/internal/blog/*` returns 404. If `BLOG_EMBED_ORIGINS` is unset, `/embed/*` sends `frame-ancestors 'self'` and refuses cross-origin framing.
- Snapshot exports read live Room elements when a Room is active, so edits made in the embed or by teammates are never stale after the `postMessage` flush completes.
