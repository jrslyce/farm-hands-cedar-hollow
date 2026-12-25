# Cedar Hollow machinery credits

All six downloaded machinery models carry the [CC0 1.0 Universal dedication](https://creativecommons.org/publicdomain/zero/1.0/). This permits modification and redistribution in the game. The linked source pages identify the original creators and licenses. The GLB files are bundled in `public/vehicles/` and remain unmodified on disk. Runtime adaptations live in `src/vehicles.js`.

| Model and author | Local files | Adaptations |
| --- | --- | --- |
| [Farm Tractor](https://tevy.dev/models/farm-tractor) by tevy | tractor.glb, tractor-far.glb (v1, LOD0 and LOD2) | Repainted body, replacement steering wheel and instruments, animated axles, lights, hitch and steps. The Atlas adds a weight block and a second beacon. The Ridge has dual rear wheels. |
| [Combine Harvester](https://tevy.dev/models/combine-harvester) by tevy | combine.glb, combine-far.glb (v1, LOD0 and LOD2) | Yellow paint, six-metre cutting width, moving reel, feeder, lift, rear steering, unloading pipe and revised cab. |
| [Semi Truck and Trailer](https://tevy.dev/models/semi-truck) by tevy | semi.glb, semi-far.glb (v1, LOD1 and LOD2) | Repainted tractor unit with replacement steering wheel and dash, animated wheels, box trailer replaced with the tipping grain trailer below. |
| [Tipping Grain Trailer](https://tevy.dev/models/grain-trailer) by tevy | trailer.glb, trailer-far.glb (v1, LOD1 and LOD2) | Retracted support, animated running gear, tipping bed, hydraulic ram and gate. Added grain load, stream and an unloading auger on the wagon. |
| [Field cultivator](https://kernelcad.com/catalog/farm-machinery/field-cultivator/) by kernelCAD | cultivator.glb (Default) | Resized toolbar, shanks and sweeps, custom drawbar, frame, springs, wheels and rear rolling cage. Recolored and batched with the original additions. |
| [Seed drill](https://kernelcad.com/catalog/farm-machinery/seed-drill/) by kernelCAD | drill.glb (Default) | Resized and recolored planter, hoppers, row units and seed tubes. Replaced the hitch and wheels and added railings, lid, hoses and animated press wheels. |

The sprayer, fertilizer spreader, stone picker, seated operator and additional cab, hitch and implement components are original geometry built for Cedar Hollow. Tools pivot at the tractor hitch. The cab windows use alpha blending. The tevy models use their authored lower detail levels beyond 32 metres. The local WebP catalog illustrations are transparent orthographic renders of the corresponding vehicles and tools made with the game renderer. The game works without loading any assets from these sites.

The local Basis Universal transcoder in `public/vehicles/basis/` is by [Binomial LLC and contributors](https://github.com/BinomialLLC/basis_universal), distributed by Three.js under the [Apache 2.0 license](public/vehicles/basis/LICENSE). It decodes the embedded KTX2 textures in the browser.
