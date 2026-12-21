# Design System: Phodni Diaries

## 1. Visual Theme & Atmosphere
Modern Indian Culinary Monograph — the quiet confidence of Kinfolk and Dishoom paired with the functional clarity of a precision kitchen tool. Density: **Balanced Airy (4/10)**. Variance: **Asymmetric Editorial (7/10)**. Motion: **Fluid Tactile (6/10)**. Warm cotton paper grounds, crisp 1px architectural hairlines, honest studio dish photography with generous breathing room, and zero synthetic clutter.

## 2. Color Palette & Roles
- **Cotton Paper** (`#FAF6F0`) — Primary page ground with subtle fixed 2%-opacity grain texture
- **Uncoated White** (`#FFFFFF`) — Elevated surface panels, recipe cards, drawers
- **Roasted Tamarind Ink** (`#1F1712`) — Primary typography and dark controls (never pure `#000000`)
- **Muted Clay** (`#6A5C52`) — Secondary metadata, helper captions, inactive states
- **Warm Stone Hairline** (`#E7DDD1`) — Crisp 1px structural dividers, borders
- **Kashmiri Chilli Terracotta** (`#B53B27`) — **Single primary accent** for CTAs, active nav underlines, Cook Mode progression
- **Chilli Wash** (`#F7E4DF`) — Subtle tinted active/safety surfaces
- **Soft Saffron** (`#FAF0D7`) / **Turmeric** (`#D69316`) — Strictly reserved for AI-guess highlights, mise-en-place callouts, and sponsored framing
- **Semantic FSSAI Diet Indicators** — Veg Leaf (`#2F6E39` / wash `#E6F0E6`), Egg Ochre (`#C48318`), Non-Veg Crimson (`#9E2A22`)

No purple/blue neon accents, no oversaturated gradients, no warm/cool gray oscillation.

## 3. Typography Rules
- **Display (English)**: `Fraunces` (optical-size editorial serif, weight 400/600, tight tracking `-0.025em`)
- **Display (Hindi / Devanagari)**: `Rozha One` (weight 400, generous line height)
- **Body (English & Hindi)**: `Mukta` (17px base, `line-height: 1.55` EN / `1.68` HI, max `65ch` measure for instructions)
- **Numeric / Tabular**: `JetBrains Mono` (`tabular-nums`) for calories, macros, servings, timers, step numbers (`01`, `02`), and whistle counters
- **Banned**: `Inter`, generic system serifs (`Georgia`, `Times New Roman`), decorative gradient text

## 4. Component Stylings
- **Buttons**: Tactile, flat, zero outer neon glow. Crisp `active:translate-y-[1px]` press feedback. Pill or softly rounded (`rounded-full` for primary actions, `rounded-xl` for controls). Minimum `44px` tap target on mobile.
- **Cards**: Pure white framed in `1px` `#E7DDD1` hairlines with subtle warm-tinted elevation only on hover. Zero text overlaid on photographs — photo and caption always occupy clean separate spatial zones.
- **Inputs**: Clear label above, crisp hairline border, terracotta focus ring. No floating labels.
- **Ad & Sponsored Units**: Calm magazine-grade framed boxes with clear `AD` or `SPONSORED BY` micro-labels. Never in Cook Mode. Never above nutrition/servings.
- **Loaders**: Layout-matched skeletal shimmer blocks (`.skeleton-shimmer`). No circular spinners.

## 5. Layout Principles
- **Desktop (`>= 1024px`)**: Wide responsive editorial canvas (`max-w-[1400px]`, generous `px-10` gutters). Sticky hairline top navigation bar with centered links and right CTA. Bottom mobile nav completely hidden.
  - Home: Asymmetric 7/5 hero split with inline image typography, interactive Pantry Studio band, 7/5 zig-zag feature spread (no generic 3-equal-card rows), horizontal gallery row, 2-column ledger index.
  - Recipe Page: 5/7 masthead + sticky left rail (servings, SVG macro ring, ingredients ledger, utensils) paired with scrollable right culinary column (prep checklist, numbered editorial steps, community).
  - Cook Mode: 3/9 theater split with sticky chapter rail on left and keyboard-navigable stage (`←`/`→`/`Space`) on right.
- **Mobile (`< 1024px`)**: Strict single-column collapse, zero horizontal overflow, thumb-zone 5-tab bottom navigation, fixed "Start cooking" CTA on recipe pages, bottom-sheet filters in search.
- Full-height views use `min-h-dvh`, never `h-screen`.

## 6. Motion & Interaction
- Unified editorial easing: `cubic-bezier(0.22, 1, 0.36, 1)`.
- Staggered fade-up reveals (`.reveal`, `.reveal-delay-1/2/3`) on primary sections.
- Hardware-accelerated `transform` & `opacity` only (image hover `scale(1.03)`, button press `translateY(1px)`).
- Full `prefers-reduced-motion` support disabling all transitions and animations.

## 7. Anti-Patterns (Banned)
- No emojis anywhere in UI chrome
- No `Inter`, no pure `#000000`, no purple/blue AI glows or neon gradients
- No overlapping text on dish photographs
- No centered SaaS heroes or generic 3-column equal card grids
- No fake stats, invented metrics, or `LABEL // YEAR` clichés
- No filler text ("Scroll to explore", bouncing arrows)
- No AI copywriting clichés ("Elevate", "Seamless", "Unleash", "Next-Gen")
