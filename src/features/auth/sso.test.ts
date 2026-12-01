// @vitest-environment node
import { expect, test, vi } from "vitest"

vi.mock("@/env", () => ({ env: { PREVIEW_MODE: false, OIDC_ONLY: false } }))

const { drawClaimsFromProfile, mayJoinWithSso } = await import("./sso")

const domains = ["acme.com"]

test("an allowed domain joins through Microsoft or OIDC", () => {
  expect(mayJoinWithSso("Anna@Acme.com", "microsoft", {}, domains)).toBe(true)
  expect(mayJoinWithSso("anna@acme.com", "oidc", {}, domains)).toBe(true)
})

test("any other domain needs an invite", () => {
  expect(mayJoinWithSso("bob@gmail.com", "oidc", {}, domains)).toBe(false)
  expect(mayJoinWithSso("bob@acme.com.evil", "oidc", {}, domains)).toBe(false)
  expect(mayJoinWithSso("anna@acme.com", "oidc", {}, [])).toBe(false)
})

test("oidcOnly or wildcard allows any OIDC domain", () => {
  expect(mayJoinWithSso("friend@gmail.com", "oidc", {}, [], true)).toBe(true)
  expect(mayJoinWithSso("friend@gmail.com", "oidc", {}, ["*"], false)).toBe(
    true,
  )
  expect(mayJoinWithSso("friend@gmail.com", "google", {}, [], true)).toBe(false)
})

test("drawClaimsFromProfile maps Keycloak groups and nyxta_draw_role", () => {
  expect(
    drawClaimsFromProfile({ groups: ["/cozystack-cluster-admin"] }),
  ).toEqual({ role: "admin", canAccessTeam: true })
  expect(drawClaimsFromProfile({ nyxta_draw_role: "admin" })).toEqual({
    role: "admin",
    canAccessTeam: true,
  })
  expect(
    drawClaimsFromProfile({
      groups: ["/nyxta-draw"],
      nyxta_draw_role: "private",
    }),
  ).toEqual({ role: "user", canAccessTeam: false })
  expect(
    drawClaimsFromProfile({ groups: ["/nyxta-draw"], nyxta_draw_role: "team" }),
  ).toEqual({ role: "user", canAccessTeam: true })
  expect(drawClaimsFromProfile({ groups: ["/nyxta-draw"] })).toEqual({
    role: "user",
    canAccessTeam: true,
  })
  expect(drawClaimsFromProfile({})).toBeNull()
})

test("Google needs a Workspace account of that domain", () => {
  const workspace = { hd: "acme.com" }
  expect(mayJoinWithSso("anna@acme.com", "google", workspace, domains)).toBe(
    true,
  )
  // A personal Google account registered with a work address has no hd.
  expect(mayJoinWithSso("anna@acme.com", "google", {}, domains)).toBe(false)
  expect(
    mayJoinWithSso("anna@acme.com", "google", { hd: "other.com" }, domains),
  ).toBe(false)
})
