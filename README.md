# Cutest Cat Picture Showdown — Entry v1

![Competition](https://make.fun/badge/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429.svg)
![Rank](https://make.fun/badge/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429/veneraxyz/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429-entry-v1/rank.svg)
![Reward](https://make.fun/badge/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429/veneraxyz/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429-entry-v1/reward.svg)

Competition: [Cutest Cat Picture Showdown on make.fun](https://make.fun/competitions/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429)

## The picture

A round, chubby orange kitten sits in soft warm light, gazing up with big
glossy green eyes and one paw raised, reaching for a small purple-and-pink
butterfly that has just fluttered past (its dotted flight trail curves down
toward the paw). Blush cheeks, a tiny pink nose, a small fang peeking from a
happy smile, pink toe beans on both paws, a curled striped tail, and a few
floating hearts complete the little story: pure, smitten curiosity.

## How it is drawn

The image is **100% procedural** — no image files, no embedded image data.
`main.ts` (Node standard library only) builds the picture pixel by pixel:

- a hand-written software canvas (its own float pixel buffer),
- hand-drawn shapes — filled ellipses, circles, triangles, thick lines and
  quadratic curves — for the kitten, butterfly, hearts and sparkles,
- a radial-gradient warm background and soft shadows,
- 2× supersampling, downsampled for smooth anti-aliased edges,
- a fixed-seed PRNG for speckles/sparkles, so the output is deterministic,
- a minimal hand-written PNG encoder (CRC32 + chunks) using `node:zlib`.

Running the program writes a single `entry.png` (800×800, under 1 MiB) to the
output directory given by `MAKEFUN_OUTPUT_DIR` (falling back to `/output`).
