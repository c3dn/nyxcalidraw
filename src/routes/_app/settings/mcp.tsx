import { createFileRoute, useLoaderData } from "@tanstack/react-router"
import { Separator } from "@/components/ui/separator"
import { useDocumentTitle } from "@/lib/document-title"
import { m } from "@/paraglide/messages"
import { AccessTokensSection, CopyBox } from "./-components/AccessTokensSection"
import { ConnectedAppsSection } from "./-components/ConnectedAppsSection"

// Open to every member: each one connects their own AI client.
export const Route = createFileRoute("/_app/settings/mcp")({
  component: McpPage,
})

function McpPage() {
  useDocumentTitle("MCP", { chrome: true })
  const { origin } = useLoaderData({ from: "__root__" })
  const endpoint = `${origin}/mcp`

  return (
    <div className="flex flex-col gap-8">
      <section className="grid gap-3">
        <div>
          <h2 className="text-sm font-medium text-foreground">
            {m.settings_mcp_endpoint_title()}
          </h2>
          <p className="text-xs text-muted-foreground">
            {m.settings_mcp_endpoint_description()}
          </p>
        </div>
        <CopyBox label={m.settings_mcp_endpoint_url_label()} value={endpoint} />
      </section>
      <Separator />
      <AccessTokensSection />
      <Separator />
      <ConnectedAppsSection />
    </div>
  )
}
