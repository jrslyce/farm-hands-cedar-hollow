# Farm Hands · Cedar Hollow

All external scene models and surface images use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See the [machinery list](VEHICLES.md) and [landscape list](WORLD.md) for each author, source URL, license and changes.

| Asset | Author and source | Local adaptation |
| --- | --- | --- |
| Wheat | tevy · [Wheat Field Patch](https://tevy.dev/models/wheat-patch) · CC0 1.0 | Original v1 LOD1 and LOD2 GLBs in public/wheat.glb and public/wheat-far.glb. Instanced at half horizontal scale to fit 2 m plots, retaining the original plant height. |
| Soil | Rob Tuytel and Rico Cilliers · [Dry Mud Field 001](https://polyhaven.com/a/dry_mud_field_001) · CC0 1.0 | Diffuse and OpenGL normal textures resized to 512 × 512 and encoded as mipmapped KTX2 (public/soil.ktx2 and public/soil-normal.ktx2). The diffuse is also the base for a hand-built straw overlay baked into public/stubble.ktx2. |

The title illustration was generated for this game with OpenAI ImageGen and exported as JPEG. The barn emblem, crop stages other than ripe wheat, rocks, sign boards, interface and synthesized engine and button sounds were created for Cedar Hollow. Equipment thumbnails are local transparent WebP renders of the adapted models.

The browser bundles [Three.js](https://threejs.org/), [Colyseus](https://colyseus.io/), [Lucide](https://lucide.dev/) and the OFL typefaces [Anton](https://fontsource.org/fonts/anton), [Barlow Condensed](https://fontsource.org/fonts/barlow-condensed), [Yellowtail](https://fontsource.org/fonts/yellowtail) and [Inter](https://fontsource.org/fonts/inter). See public/credits.txt for the assembled source lists and license notices.
