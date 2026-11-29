---
title: Share and collaborate
description: Edit a drawing together in real time, with members or with guests who have no account.
---

Everyone in a drawing sees the cursors and edits of the others as they happen.
Follow mode lets you watch a collaborator's view.

## Private drawings

Open a drawing and use **Share**. A drawing has one share link. Choose who can
open it:

| Audience | Who can open the link |
|---|---|
| **Members of this instance** | Visitors must sign in first. This is the default |
| **Anyone with the link** | No account needed. Guests pick a display name |

## Edit or view

**People with the link** sets what visitors can do:

- **Can edit**: visitors edit the drawing live. This is the default.
- **Can view**: visitors watch the drawing live. They see the cursors of others
  and can use follow mode, export, and save as image. They cannot change the
  drawing or add images.

The owner of a private drawing can always edit. If you change the setting while
people have the drawing open, it applies to them at once.

## Team drawings

Members already have access to [Team drawings](/docs/team-space/). The Share
dialog copies a link for them, and it can create a guest link for people outside
the instance. A guest link needs no account. Use **People with the link** to let
guests edit or only view. Members can always edit.

Stopping or regenerating a guest link sends only the guests away. Members stay
in the drawing.

## Manage a link

- **Stop sharing** deletes the link.
- **Regenerate link** replaces the link. The old URL stops working.

A dead link looks the same in every case. It does not reveal whether the drawing
exists.

## Limits

- A live drawing has 25 seats. One seat is kept for the owner.
- An image can be up to 2 MB, and a drawing can store up to 20 MB of images.
  Other people see a placeholder for an image that is refused, and you see a
  message that says why.
- One IP address can add up to 30 images a minute to a live drawing. A
  self-hoster can change this with
  [`IMAGE_UPLOADS_PER_MINUTE`](/docs/environment/#limits).
- A live drawing holds up to 50,000 elements (deleted ones count) and 20 MB of
  drawing data, not counting images. Past that, new content does not sync or
  save. Changes that do not make the drawing larger still sync.
- A connection that stops reading is closed when its unread data passes the
  size of the drawing plus 8 MB. The app reconnects by itself and loads the
  drawing again.
- Guests do not see the [Team library](/docs/team-library/).
- In a live drawing, only the drawing elements (shapes, text, arrows, and
  images) sync and save. Changes to the canvas background color or the grid do
  not reach others and are not saved: the drawing keeps the background and grid
  it had before it went live. Team drawings are always live, so this applies to
  them all the time. A private drawing is live while it has a share link.
