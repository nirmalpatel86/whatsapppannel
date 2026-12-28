# whatsapppannel

One React + Node frontend (`frontend/`) serves three panels — WhatsApp, SMS,
BulkMail — each backed by its own database. All three share `DashboardLayout`,
routing, and the page patterns below.

## Mobile-first, always

Every panel must work on a phone (down to ~360px wide), not just desktop.
This is a standing requirement for all new pages and edits, not a one-time
pass. When adding or changing a page, check it at a narrow width before
calling it done.

### How responsiveness is implemented here

Pages use inline `style={{...}}` objects (no Tailwind/CSS framework). Media
queries can't live in inline styles, so responsive behavior comes from a
small set of shared utility classes in `frontend/src/styles/responsive.css`,
applied via `className` **alongside** the existing inline `style`. Don't
replace the inline styles — add the class next to them.

Available classes:
- `rp-page` — page root wrapper; scales desktop padding down on mobile.
- `rp-header` — title + actions row; wraps instead of squeezing.
- `rp-actions` — button group (Add/Upload/etc.); wraps, buttons grow to fill.
- `rp-search` — search box; goes full-width once stacked on mobile.
- `rp-table-wrap` — put on the div wrapping a `<table>`; scrolls horizontally
  instead of letting columns clip or break the layout. Never set
  `overflow: hidden` on a table wrapper — use `auto`/`scroll`, or this class.
  Add `rp-table-wide` alongside it only for tables with many columns (6+)
  where cells would otherwise get crushed illegible on a phone — it sets a
  640px scroll floor. Small 2-3 column tables should NOT get this modifier;
  they should just shrink/wrap naturally.
- `rp-form-grid` — multi-column modal/form grids; collapses to 1 column.
- `rp-modal-overlay` / `rp-modal` — modal shell; adds mobile insets and caps
  width/height on small phones.
- `rp-grid-safe` — for stat/card grids using `minmax(Npx, 1fr)` where N is
  large enough to overflow a 360px phone; forces safe shrinking.
- `rp-auth-container` / `rp-auth-left` / `rp-auth-right` — Login/Register
  split-screen; stacks and drops the branding panel on small phones.

For any **new** `minmax(Npx, 1fr)` grid track, write it as
`minmax(min(Npx, 100%), 1fr)` directly in the inline value — this alone
prevents the single most common mobile overflow bug (a fixed-size grid track
wider than the viewport) and needs no class.

`frontend/src/hooks/useIsMobile.js` gives a `isMobile` boolean (default
768px breakpoint) for cases that need a real JS decision, not just styling —
e.g. `DashboardLayout` uses it to turn the sidebar into an off-canvas drawer
on phones instead of a fixed column. Reach for this only when CSS can't do
the job.

### Conventions for new pages

- Wrap the page root in `.rp-page`, the header row in `.rp-header`, the
  button group in `.rp-actions`, any search input's wrapper in `.rp-search`.
- Wrap every `<table>` in a div with `.rp-table-wrap`; don't hide overflow.
- Any 2-column-or-wider form grid inside a modal gets `.rp-form-grid`.
- Fixed pixel widths on containers/inputs (`width: 200`) are a smell —
  prefer `flex: 1` / `minWidth` / `width: '100%'` so the element can shrink.
- Modals already stretch to `width: '100%', maxWidth: Npx`, which is
  mobile-safe by default — just add `.rp-modal-overlay` / `.rp-modal` for
  the small-phone insets.
- Touch targets (buttons, nav items) should stay at least ~36-40px tall.
- Test at ~375px (iPhone SE/mini width) before considering a page done.

## Other standing rules

- Use IDs for all entity references, never hardcoded string names.
- The `companyId`/`Company` concept has been fully removed from all three
  portals in favor of `tenantId` — don't reintroduce it.
