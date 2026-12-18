# novastack brand assets

The mark is a 3×3 grid of outlined squares rotated 45°. Geometry is identical to `src/lib/components/Mark.svelte`.

| Lockup       | Use                                           |
| ------------ | --------------------------------------------- |
| `mark`       | Icon only: avatars, corner bugs, favicons     |
| `stacked`    | Mark over wordmark: title cards, intros       |
| `horizontal` | Mark beside wordmark: lower thirds, end cards |

| Variant    | Background | Accent    | "nova"    |
| ---------- | ---------- | --------- | --------- |
| `on-dark`  | dark       | `#00d7d9` | `#f4f5f9` |
| `on-light` | light      | `#007c7c` | `#08090e` |

- `svg/`: vector, text outlined to paths, so there is no font dependency.
- `png/`: transparent background, 2048px on the long edge.

The accent is the site's `--color-neon` token (`oklch(78% 0.17 195)`). `on-light` uses a darkened accent, because the neon cyan has poor contrast on white.

## Wordmark

Inter SemiBold (OFL), tracking −0.025em, with "stack" in the accent colour. This matches the site's declared `--font-sans` and the nav's `font-semibold tracking-tight`.

`src/lib/assets/og-icon.png` is not the source of truth. It was a screenshot of the site, and Inter isn't loaded as a web font, so it most likely rendered in the macOS system font. The two are visually very close but not identical.
