# Halli Santhe — Pool Detail Screen Design Handoff

## Preview Route
- **Pool Detail Prototype**: `/pool` (also accessible via `#/pool` or `?view=pool`)
- **3D Kolar Village Landing Page**: `/` (completely preserved)

## Design System & Tokens
- Canonical tokens: [`design/tokens.json`](../tokens.json)
- Palette: Warm Ivory (`#F5F0E5`), Elevated Ivory (`#FCF9F3`), Deep Forest Green (`#24563C`), Terracotta (`#B96D48`), Muted Gold (`#C9A45C`), Dark Olive Ink (`#302F22`), Hairline Borders (`#DED6C5`).
- Typography: `Plus Jakarta Sans` + `Noto Sans Kannada` for everyday clarity, `IBM Plex Mono` with `tabular-nums` for prices and quantities.

## Component Architecture (`web/src/components/pool/`)

| Component | Responsibility |
|---|---|
| `PoolHeader` | Compact top bar with Back navigation, Halli Santhe branding, village chip, `Open` status badge, and `EN / ಕನ್ನಡ` toggle. |
| `PoolProductInfo` | Product image, category, unit, description, and prominent **Community price vs. Local shop price & savings** comparison. |
| `CommunityPot` | Terracotta Matka SVG vessel + 60fps clipped Canvas material physics (`cooking_oil`, `shampoo`, `rice`, `wheat`, `milk`). |
| `PoolPriceProgress` | Clean, scannable price-tier table (`Total demand`, `Community price`, `Status`) showing unlocked, current, and upcoming tiers. |
| `PoolActivity` | Compact secondary activity list showing recent household joins, additions, and unlocked price milestones. |

## API Contract Compatibility (`web/src/types/pool.ts`)
`PoolContract` preserves all agreed fields for Full-stack A:
```ts
{
  id,
  product_id,
  cluster_id,
  state,
  opens_at,
  closes_at,
  total_qty,
  households,
  shop_price,
  current_unit_price,
  next_tier_qty,
  next_tier_price
}
```

## Responsive Layout Specifications
- **Mobile (`360px` – `879px`)**: Single-column hierarchy prioritizing immediate comprehension:
  1. Product Info + Community Price & Savings (above the fold)
  2. Integrated Community Pot + Plain-Language Demand & Milestone Progress
  3. Primary `Join Community Pool` CTA
  4. Price Progression Table
  5. Recent Village Activity
- **Desktop (`>= 880px`)**: Two-column layout (`0.92fr 1.08fr`) with sticky Community Pot & Progress on the left, and Product Info, Price & Savings, Primary CTA, Price Progression Table, and Recent Activity on the right.
