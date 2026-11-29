import { useQuery } from "@tanstack/react-query"
import { Check, Copy, Link2, RefreshCw, Users } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ShareAudience, SharePermission } from "@/features/shares/access"
import {
  useCreateShare,
  useRegenerateShare,
  useSetShareAudience,
  useSetSharePermission,
  useStopSharing,
} from "@/features/shares/mutations"
import { drawingShareQueryOptions } from "@/features/shares/queries"
import { useCopy } from "@/hooks/use-copy"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages"

// Message functions, called at render so they follow the locale.
const AUDIENCE_COPY: Record<
  ShareAudience,
  { label: () => string; hint: () => string }
> = {
  members: {
    label: m.share_audience_members_label,
    hint: m.share_audience_members_hint,
  },
  anyone: {
    label: m.share_audience_anyone_label,
    hint: m.share_audience_anyone_hint,
  },
}

/** What link visitors may do; the drawing's own members always edit. */
function PermissionSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: SharePermission
  onChange: (permission: SharePermission) => void
  disabled?: boolean
}) {
  // Message functions, called at render so they follow the locale.
  const labels: Record<SharePermission, string> = {
    edit: m.share_permission_edit(),
    view: m.share_permission_view(),
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-foreground">
        {m.share_permission_label()}
      </span>
      <Select
        value={value}
        // Base UI's Value renders the raw value unless items provides labels
        items={labels}
        disabled={disabled}
        onValueChange={(next) => next && onChange(next)}
      >
        <SelectTrigger
          size="sm"
          aria-label={m.share_permission_label()}
          className="w-32"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(["edit", "view"] as const).map((permission) => (
            <SelectItem key={permission} value={permission}>
              {labels[permission]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function LinkRow({ url }: { url: string }) {
  const { copied, copy } = useCopy()
  return (
    <div className="flex items-center gap-1.5 rounded-lg bg-muted p-1 pl-3">
      <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground/80">
        {url.replace(/^https?:\/\//, "")}
      </span>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => copy(url)}
        className="h-7 shrink-0 gap-1.5 px-2 text-xs"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        {copied ? m.share_copied() : m.share_copy()}
      </Button>
    </div>
  )
}

/** Team drawings only: every member already has access, so this just copies. */
function MemberLinkRow({ url }: { url: string }) {
  const { copied, copy } = useCopy()
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 p-3">
      <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13px] font-medium text-foreground">
          {m.share_members_have_access()}
        </span>
        <span className="text-xs text-muted-foreground">
          {m.share_members_find_in_team()}
        </span>
      </span>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => copy(url)}
        className="h-7 shrink-0 gap-1.5 px-2 text-xs"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        {copied ? m.share_copied() : m.share_copy_member_link()}
      </Button>
    </div>
  )
}

function AudienceCards({
  value,
  onChange,
  disabled = false,
}: {
  value: ShareAudience
  onChange: (audience: ShareAudience) => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-2">
      {(["members", "anyone"] as const).map((audience) => (
        <label
          key={audience}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
            value === audience
              ? "border-iris bg-iris-muted/50"
              : "border-border/60 hover:border-border",
            disabled && "cursor-default opacity-70",
          )}
        >
          <input
            type="radio"
            name="share-audience"
            checked={value === audience}
            disabled={disabled}
            onChange={() => onChange(audience)}
            className="sr-only"
          />
          <span
            aria-hidden
            className={cn(
              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
              value === audience ? "border-iris" : "border-muted-foreground/40",
            )}
          >
            {value === audience && (
              <span className="h-2 w-2 rounded-full bg-iris" />
            )}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-[13px] font-medium text-foreground">
              {AUDIENCE_COPY[audience].label()}
            </span>
            <span className="text-xs text-muted-foreground">
              {AUDIENCE_COPY[audience].hint()}
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}

type Props = {
  drawingId: string
  /** A Team drawing takes only a guest link: members already have access. */
  isTeam: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Flushes autosave; once shared, the server refuses classic writes. */
  onBeforeCreate?: () => Promise<void>
}

export function ShareDialog({
  drawingId,
  isTeam,
  open,
  onOpenChange,
  onBeforeCreate,
}: Props) {
  const { data: share } = useQuery(drawingShareQueryOptions(drawingId))
  const createMutation = useCreateShare(drawingId, {
    beforeCreate: onBeforeCreate,
  })
  const stopMutation = useStopSharing(drawingId, { isTeam })
  const regenerateMutation = useRegenerateShare(drawingId)
  const audienceMutation = useSetShareAudience(drawingId)
  const permissionMutation = useSetSharePermission(drawingId)

  // One flag for all controls: the mutations race on the same cache entry.
  const busy =
    createMutation.isPending ||
    stopMutation.isPending ||
    regenerateMutation.isPending ||
    audienceMutation.isPending ||
    permissionMutation.isPending

  // Seeds the create call; reset on each open.
  const [draftAudience, setDraftAudience] = useState<ShareAudience>("members")
  const [draftPermission, setDraftPermission] =
    useState<SharePermission>("edit")
  const handleOpenChange = (next: boolean) => {
    if (next) {
      setDraftAudience("members")
      setDraftPermission("edit")
    }
    onOpenChange(next)
  }

  // Still loading: don't flash the unshared layout.
  if (share === undefined) return null

  const shared = share !== null
  const url = shared ? `${window.location.origin}/share/${share.token}` : null
  const viewOnly = (shared ? share.permission : draftPermission) === "view"
  const description = isTeam
    ? shared
      ? viewOnly
        ? m.share_description_team_shared_view()
        : m.share_description_team_shared()
      : viewOnly
        ? m.share_description_team_view()
        : m.share_description_team()
    : shared
      ? viewOnly
        ? m.share_description_shared_view()
        : m.share_description_shared()
      : viewOnly
        ? m.share_description_view()
        : m.share_description()

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-md">
        {/* min-w-0 on every section: DialogContent is a grid, so the long
            URL would otherwise widen the panel instead of truncating. */}
        <div className="min-w-0 px-5 pt-5 pb-1">
          <DialogTitle>{m.share_title()}</DialogTitle>
          <DialogDescription className="mt-1">{description}</DialogDescription>
        </div>
        <div className="min-w-0 space-y-4 px-5 py-4">
          {shared && url && <LinkRow key={share.token} url={url} />}
          {!isTeam && (
            <AudienceCards
              value={shared ? share.audience : draftAudience}
              disabled={shared && busy}
              onChange={(audience) =>
                shared
                  ? audienceMutation.mutate(audience)
                  : setDraftAudience(audience)
              }
            />
          )}
          <PermissionSelect
            value={shared ? share.permission : draftPermission}
            disabled={shared && busy}
            onChange={(permission) =>
              shared
                ? permissionMutation.mutate(permission)
                : setDraftPermission(permission)
            }
          />
          {!shared && (
            <Button
              onClick={() =>
                createMutation.mutate({
                  audience: isTeam ? "anyone" : draftAudience,
                  permission: draftPermission,
                })
              }
              disabled={busy}
              className="w-full gap-1.5"
            >
              <Link2 className="h-4 w-4" />
              {createMutation.isPending
                ? m.share_creating()
                : isTeam
                  ? m.share_create_guest_link()
                  : m.share_create_link()}
            </Button>
          )}
          {isTeam && (
            <MemberLinkRow
              url={`${window.location.origin}/draw/${drawingId}`}
            />
          )}
        </div>
        {shared && (
          <div className="flex min-w-0 items-center justify-between border-t border-border/60 bg-muted/40 px-5 py-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => stopMutation.mutate()}
              disabled={busy}
              className="text-destructive hover:text-destructive"
            >
              {stopMutation.isPending ? m.share_stopping() : m.share_stop()}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => regenerateMutation.mutate()}
              disabled={busy}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {regenerateMutation.isPending
                ? m.share_regenerating()
                : m.share_regenerate()}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
