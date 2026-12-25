# Cedar Hollow landscape credits

The game serves these files from `public/world/`. Every downloaded landscape asset below is [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/), permitting redistribution and modifications. The source pages identify the artists or publishing teams. No runtime fetches go to those sites.

| Local file | Creator and source | Version and changes |
| --- | --- | --- |
| `barn.glb` | Quaternius · [Big Barn on Poly Pizza](https://poly.pizza/m/q1N3xn2SpC) · [original farm set](https://quaternius.itch.io/lowpoly-farm-buildings) | Original GLB. Merged the colored panels at runtime, scaled for the northern homestead and rotated toward the field. |
| `windmill.glb` | tevy · [Tower Windmill](https://tevy.dev/models/windmill) | v2 LOD1. Scaled to 1.1 and rotated, with the sail assembly animated during play. |
| `hay-barn.glb` | tevy · [Old Hay Barn](https://tevy.dev/models/hay-barn) | v2 LOD1. Rotated and scaled to 1.25 for the western pasture. |
| `silos.glb` | tevy · [Grain Silo Set](https://tevy.dev/models/grain-silos) | v2 LOD1. Rotated 90 degrees and scaled to 1.2. Added separate receiving sign, unloading pad and steel grate. |
| `sugar-maple.ktx2` | tevy · [Sugar Maple](https://tevy.dev/models/sugar-maple) | v1 LOD0, summer leaves. Orthographic daylight render with alpha, resized to 512 × 512 and encoded as mipmapped KTX2. |
| `norway-spruce.ktx2` | tevy · [Norway Spruce](https://tevy.dev/models/norway-spruce) | v1 LOD0. Orthographic daylight render with alpha, resized to 512 × 512 and encoded as mipmapped KTX2. |
| `european-beech.ktx2` | tevy · [European Beech](https://tevy.dev/models/european-beech) | v1 LOD0. Orthographic daylight render with alpha, resized to 512 × 512 and encoded as mipmapped KTX2. |
| `sky.webp` | Greg Zaal and Jarod Guest · [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Original 2K Radiance HDR panorama tone mapped with Three.js ACES, compressed as WebP, and rotated to match daylight. |
| `grass.ktx2` | Amal Kumar · [Sparse Grass](https://polyhaven.com/a/sparse_grass) | Diffuse map resized to 512 × 512 and encoded as mipmapped KTX2. Tiled with a meadow color gradient. |
| `road.ktx2` | Amal Kumar · [Gravel Road](https://polyhaven.com/a/gravel_road) | Diffuse map resized to 512 × 512 and encoded as mipmapped KTX2. Tiled with local tint, ruts and irregular edges. |

[Poly Haven license](https://polyhaven.com/license) · [tevy usage and licensing](https://tevy.dev/docs)

The trees outside the fence use instanced images rendered locally from the three detailed tree models. The shader turns each tree toward the current camera independently for split screen. The shed, dealership, supply shop, signs, fencing, roads, hills and receiving pit are custom geometry built in `src/world.js`. The game cuts away a building for an individual camera when that building blocks its view of the vehicle.
