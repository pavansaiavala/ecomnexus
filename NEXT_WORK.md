# EcomNexus Frontend — Next Work (P3 Design System & Accessibility)

**Status:** P0 (app-breaking) and P1 (feature-breaking) bugs are fully resolved.  
**This file tracks the remaining P3 polish, design system cleanup, and accessibility work.**

---

## What Was Fixed So Far

### P0 — Critical Fixes (all done)
- `api.integrations` alias added → 5 integration views now work
- Duplicate `OrderStatus` + `UserRole` type declarations removed
- `showToast` crash in `Warranty.tsx` fixed
- `toast.confirm` crash in `FastCommerce.tsx` fixed
- Rules of Hooks violation in `AppShell.tsx` fixed
- Priority select `ReferenceError` in `OrderDetailPanel.tsx` fixed
- Finance `SettlementFilesTab` infinite render loop fixed
- Dashboard navigation broken (`path` vs `view` event key) fixed

### P1 — Feature Fixes (all done)
- `CreateShipmentModal` + `CreateOrderModal` toast hook destructuring fixed
- SEO tab added to `ProductFormModal` type union (was unreachable)
- `orders.export` URL now uses `API_BASE_URL` env var
- Duplicate `getDashboardStats` in api.ts removed
- Settings "New Rule" button wired → navigates to Workflows page
- Finance bulk download button wired
- Vendors PO "Cancel" button wired to `api.vendors.cancelPO`
- Marketplace SKU mapping save fallback fixed (no more invalid `'new'` ID)
- 5 missing modules added to Sidebar: **POS, Promotions, Warranty, FastCommerce, ERP**
- `OnboardingWizard` completion check added (localStorage + server-side, step persistence)
- POS: cash sufficiency validation, stock ceiling on quantity, GST rate via state
- `CreateOrderModal`: GST uses configurable state variable
- `rbac.ts`: 7 modules added to `MODULE_PERMISSIONS` (flows, workflows, promotions, pos, warranty, erp, fastCommerce)

---

## P3 — Remaining Work

### 1. Design Token Cleanup — `var(--orange)` sweep

**What:** 80+ usages of `var(--orange)` across 30+ files. Currently `--orange` is aliased to `--purple` in `theme.css` so it renders correctly, but the alias could be removed in future and everything would break.

**Files with most violations:**
- `src/components/engagement/CampaignBuilder.tsx` — 15 usages
- `src/pages/engagement/Engagement.tsx` — 14 usages
- `src/pages/workflows/Workflows.tsx` — 11 usages
- `src/components/flow/FlowAssignmentPanel.tsx` — 7 usages
- `src/components/flow/VersionPinIndicator.tsx` — 7 usages
- `src/components/orders/TransitionBar.tsx` — 5 usages
- `src/components/zeron/ZeronDrawer.tsx` — 3 usages
- `src/integrations/*.tsx` — 12 usages across 4 files
- `src/components/design-system/Button.tsx`, `Input.tsx`, `Badge.tsx` — design system layer

**Fix:** Replace `var(--orange)` → `var(--purple)` globally.

---

### 2. Raw Orange Hardcodes — `rgba(255,107,53,...)` sweep

**What:** 40+ occurrences of the raw orange value bypassing the token system entirely.

**Files:**
- `src/pages/settings/Settings.tsx` — 3 usages (line 209, 778, 809)
- `src/pages/workflows/Workflows.tsx` — 5 usages (lines 299, 348, 388, 397, 439)
- `src/pages/tickets/Tickets.tsx` — 4 usages (lines 43, 50, 559, 749)
- `src/pages/engagement/Engagement.tsx` — 3 usages (lines 221, 616, 816)
- `src/pages/orders/OrderDetailPanel.tsx` — 2 usages (lines 22, 32)
- `src/pages/users/Users.tsx` — 2 usages (lines 193, 280)
- `src/pages/vendors/Vendors.tsx` — 1 usage (line 591)
- `src/pages/b2b/B2B.tsx` — 1 usage (line 1350)
- `src/pages/warehouse/Warehouse.tsx` — 1 usage (line 521)
- `src/components/flow/VersionPinIndicator.tsx` — 3 usages
- `src/components/flow/FlowAssignmentPanel.tsx` — 3 usages
- `src/components/flow/FlowTestModal.tsx` — 1 usage
- `src/components/engagement/CampaignBuilder.tsx` — 4 usages
- `src/components/ui/FormInput.tsx` — 3 usages
- `src/components/ui/EmptyState.tsx` — 1 usage
- `src/components/ui/SLABadge.tsx` — 1 usage
- `src/components/ui/AIBadge.tsx` — 2 usages
- `src/components/zeron/ZeronDrawer.tsx` — 2 usages
- `src/components/logistics/NDRRecommendation.tsx` — 2 usages
- `src/components/reports/ReportBuilderModal.tsx` — 1 usage
- `src/components/reports/ReportScheduleModal.tsx` — 2 usages
- `src/pages/settings/WorkflowsTab.tsx` — 1 usage

**Fix:** Replace all `rgba(255,107,53,N)` with the equivalent purple: `rgba(124,58,237,N)` (same alpha).

---

### 3. Undefined CSS Variables

**What:** ~60 usages of CSS variable names that don't exist in `theme.css` — they silently render as nothing.

| Variable Used | Correct Variable | Files |
|---|---|---|
| `var(--bg-primary)` | `var(--bg)` | `Warranty.tsx`, `POSTerminal.tsx`, `ERP.tsx` |
| `var(--cream-2)` | `var(--cream2)` | `Settings.tsx`, `Returns.tsx`, `Workflows.tsx`, `WorkflowsTab.tsx` |
| `var(--cream-3)` | `var(--cream3)` | same files |
| `var(--cream)` (bare) | `var(--cream1)` | `Settings.tsx` |

**Fix:** Global search-and-replace for each undefined variable name.

---

### 4. Accessibility — Modal `role="dialog"`

**What:** 25+ modals across the app are plain `<div style={{ position: 'fixed' }}>` with no `role="dialog"`, `aria-modal`, `aria-labelledby`, or focus trapping. WCAG 4.1.2 failure.

**Files with modals needing fixes:**
`Warehouse.tsx` (3), `Finance.tsx`, `B2BQuotes.tsx`, `B2BAccounts.tsx`, `B2B.tsx`,
`ManifestsTab.tsx`, `RateCardsTab.tsx`, `RoutingRulesTab.tsx`, `Returns.tsx` (2),
`Engagement.tsx`, `Vendors.tsx`, `Users.tsx` (3), `Products.tsx` (2), `Tickets.tsx`,
`POS.tsx` (3), `POSTerminal.tsx`, `Marketplace.tsx`, `Inventory.tsx` (3),
`ERP.tsx` (2), `Settings.tsx` (Generate Key + Webhook), `Workflows.tsx`, `Warranty.tsx`

**Fix per modal:** Add `role="dialog" aria-modal="true" aria-labelledby="modal-title-id"` to the outermost modal div.

---

### 5. Accessibility — Icon Buttons Missing `aria-label`

| File | Button | Fix |
|---|---|---|
| `AiRail.tsx:149,155,162` | Sparkles, Zap, MessageCircle collapsed buttons | Add `aria-label` |
| `AiRail.tsx:205,304` | Collapse + Send buttons | Add `aria-label` |
| `Settings.tsx:597,656` | Delete API key, Delete webhook | Add `aria-label="Delete API key"` etc. |
| `Sidebar.tsx:387–399` | Logout footer chevron | Add `aria-label` |

---

### 6. `window.confirm` → Custom Confirm Modal

5 locations use the browser's blocking `window.confirm` for destructive actions:

| File | Action |
|---|---|
| `Products.tsx:91` | Delete product |
| `Marketplace.tsx:756` | Delete SKU mapping |
| `CustomerDetailPanel.tsx:282` | Block customer |
| `Settings.tsx:366` | Delete API key |
| `Settings.tsx:374` | Delete webhook |

**Fix:** Replace with a small inline `ConfirmDialog` component (already partially done for order cancel — reuse that pattern).

---

### 7. Hardcoded `#fff` in Modal Boxes

16+ modal overlay inner boxes use `background: '#fff'` instead of `var(--bg)`. This breaks dark mode if it's ever added.

**Files:** `Finance.tsx:94`, `Warehouse.tsx:43,98,186`, `RateCardsTab.tsx:201`, `B2BQuotes.tsx:51`, `B2BAccounts.tsx:38`, `B2B.tsx:84`, `Engagement.tsx:85`, `Vendors.tsx:78`, `Settings.tsx:408`

**Fix:** Replace `background: '#fff'` → `background: 'var(--bg)'`.

---

### 8. Date Locale Inconsistency

~8 files use browser-ambient locale (`toLocaleDateString()` with no locale arg) which shows M/D/Y format on non-Indian machines. The rest use `'en-IN'`.

**Files to fix:** `Dashboard.tsx:92`, `Reports.tsx:738,803`, `AIDecisionsTab.tsx:575`, `SecurityTab.tsx:124`, `FastCommerce.tsx:866`

**Fix:** Add `'en-IN'` locale arg to all `toLocaleDateString()`/`toLocaleString()` calls.

---

### 9. Logistics Currency Bug

`src/pages/logistics/Logistics.tsx:18` — the currency formatter does NOT divide by 100:
```ts
fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`
```
If the API returns paise, amounts display 100× too large.

**Fix:** Change to `₹${(Number(n || 0) / 100).toLocaleString('en-IN')}` (or verify the API returns rupees here — check the response schema).

---

### 10. Mobile Polish

- Settings tab bar: add `overflowX: 'auto'` wrapper so 11 tabs scroll on mobile
- Modal boxes in `Warehouse.tsx`, `Finance.tsx`, `Settings.tsx` (Generate Key, Webhook): add `maxWidth: '95vw'` so they don't overflow 375px screens

---

## Priority Order for P3 Work

| Priority | Task | Effort |
|----------|------|--------|
| 1 | Orange token sweep (`var(--orange)` → `var(--purple)`) | Small — global replace |
| 2 | Raw orange rgba sweep | Small — global replace |
| 3 | Undefined CSS vars fix (`--bg-primary`, `--cream-2`, etc.) | Small — global replace |
| 4 | Logistics currency bug (verify + fix) | Tiny |
| 5 | Date locale fix | Small |
| 6 | Hardcoded `#fff` in modals | Small |
| 7 | Mobile modal `maxWidth` | Small |
| 8 | `aria-label` on icon buttons | Small |
| 9 | `role="dialog"` on all modals | Medium — 25+ modals |
| 10 | `window.confirm` → custom ConfirmDialog | Medium |
