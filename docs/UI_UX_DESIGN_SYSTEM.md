# UI/UX Design System & HCI Specification

**Last Updated**: 2026-12-13  
**Framework**: Next.js 15 App Router + Tailwind CSS (`darkMode: 'class'`) + Lucide React (`apps/web`), React Native + Expo (`apps/mobile`)

---

## 1. Visual Identity & Colour Tokens

Defined in [globals.css](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/app/globals.css) and mapped in [tailwind.config.ts](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/tailwind.config.ts).

### Light Theme Tokens
| Role | Hex Token | CSS Variable |
| --- | --- | --- |
| Primary / Info | `#1F5FBF` (hover `#194FA1`, soft `#EAF2FF`) | `--color-primary` |
| Emergency / SOS / Destructive | `#B3261E` (hover `#921F18`, soft `#FDECEA`) | `--color-emergency` |
| Success / Available | `#1B7F3B` (soft `#EAF6ED`) | `--color-success` |
| Warning / Pending / Stale | `#8A5A00` (soft `#FFF4D6`) | `--color-warning` |
| Healthcare Accent | `#0F766E` (soft `#E6F5F2`) | `--color-healthcare` |
| Text Hierarchy | `#0B2545`, `#475569`, `#64748B` | `--text-primary`, `--text-secondary`, `--text-muted` |
| Surfaces & Borders | `#F4F7FB` (app), `#FFFFFF` (card), `#DCE4EE` (border), `#0B2545` (sidebar) | `--bg-app`, `--bg-card`, `--border-subtle`, `--bg-sidebar` |

### Dark Theme Tokens
| Role | Hex Token | CSS Variable |
| --- | --- | --- |
| Background / Card / Elevated | `#0B1220` / `#111C2E` / `#172438` | `--bg-app`, `--bg-card`, `--bg-elevated` |
| Border | `#263449` | `--border-subtle` |
| Text Hierarchy | `#F1F5F9`, `#CBD5E1`, `#94A3B8` | `--text-primary`, `--text-secondary`, `--text-muted` |
| Primary Accent / Button | `#60A5FA` / `#2563EB` | `--color-primary` |
| Critical / Success / Warning / Healthcare | `#F87171` / `#4ADE80` / `#FBBF24` / `#2DD4BF` | Semantic vars (`Button` emergency CTA retains `#B3261E` fill with white text for >= 5.8:1 contrast) |

---

## 2. Typography & Multilingual Support

- **Font Stack**: `'Inter', 'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', ui-sans-serif, system-ui, sans-serif` (offline-safe Devanagari + Latin rendering without external build-time font downloads).
- **Scale**: Body `16px` base, secondary labels `14px`, headings `24–32px`, critical SOS trigger `18–20px` bold CTA with `min-h-[56px]`.
- **Supported Languages**: English (`en`), Hindi (`hi`), Marathi (`mr`) via [i18n.ts](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/lib/i18n.ts) (persisted in `localStorage` `sa_lang` + `<html lang>`), and [apps/mobile/src/i18n.ts](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/mobile/src/i18n.ts) (persisted in `Expo SecureStore`).

---

## 3. Shared Component Primitives

All primitives live in `apps/web/src/components/ui/`:
- [button.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/button.tsx): `Button` (`primary | emergency | secondary | healthcare | success | ghost | danger`, touch `min-h-[48px]`), `IconButton`
- [form-controls.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/form-controls.tsx): `Input`, `Select`, `Textarea`, `CapacityStepper`, `EmptyState`, `ErrorState`, `LoadingSkeleton`
- [modal.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/modal.tsx): `Modal` (`Esc` dismiss, focus management, backdrop close), `ConfirmationDialog`
- [status-indicators.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/status-indicators.tsx): `StatusBadge` (never colour-alone; always paired with Lucide icons), `EmergencyTypeChip`, `AlertBanner`, `ConnectionIndicator`, `LocationStatus`, `DataFreshnessBadge`
- [emergency-widgets.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/emergency-widgets.tsx): `CountdownRing` (`aria-live="assertive"`), `StatusStepper`, `EmergencyCard`
- [toast.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/toast.tsx): `ToastProvider`, `useToast`
- [data-table.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/data-table.tsx): `ResponsiveTable`
- [app-shell.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/ui/app-shell.tsx): `LanguageSwitcher`, `ThemeToggle`, `PageHeader`, `Sidebar`, `BottomNavigation`
- [operational-map.tsx](file:///c:/Users/HP/Downloads/COMPUTER/MIT/BTech/SD_Project/apps/web/src/components/operational-map.tsx): `MapContainer` (interactive click pin + colour/shape/popup markers)

---

## 4. HCI & Accessibility Alignment (WCAG 2.2 AA Goals)

- **Skip-to-content link** and visible `2px` `:focus-visible` outlines across all interactive controls.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` suppresses animations/transitions cleanly.
- **Error Prevention & Reversal**: 5-second accidental-trigger SOS countdown (`CountdownRing` + `Cancel` + haptic pulse); cancellation confirmation modal respecting post-acceptance dispatcher review.
- **Role-Optimized Layouts**: Caller Home/Track/Profile mobile-first bottom nav; Crew single next-valid-action map flow + 30s synced offer timer; Dispatcher multi-panel command centre with priority KPIs + audit keyboard shortcuts (`/` search focus); Hospital pinned urgent alerts with optional Web Audio chime + capacity steppers; Login-free Family minimal progress card.
