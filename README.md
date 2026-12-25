# Farm Hands · Cedar Hollow

A shared browser farm for one or two operators. Use a WebGL 2 browser with hardware acceleration. The game and all models run from one local Node host. The tested local runtime is Node 24.2. A recent Node 24 LTS release is suitable for both the host and the optional Cloudflare toolchain.

## Start playing

From the project directory on macOS or Windows, run the following commands.

```sh
npm ci
npm run build
npm start
```

Open [Cedar Hollow](http://127.0.0.1:2567). Use `npm start` on subsequent runs or `npm run dev` to rebuild and start. The host serves the Vite build and WebSockets together. All art, fonts, decoders and sounds are local. Installation needs npm access. No account is required to play or save.

- **Play Solo** takes one seat. Use the keyboard, touch controls or a standard browser gamepad.
- **Couch Co-op** takes both seats on one display, with two network sessions. With one controller P1 drives on the keyboard and P2 uses the controller. With two pads the lower browser index goes to P1. Connect them to the display device and press a button on each to expose them to the browser. Android works best in landscape.
- **Two screens** can each choose Play Solo on the same host. The second operator joins the existing farm. A third operator cannot join. Each screen uses its own controls.

| Action | Keyboard | Standard controller |
| --- | --- | --- |
| Drive / reverse | W / S | RT / LT |
| Steer | A / D | Left stick |
| Lower / lift, or dump | Space | A / Cross |
| Cycle owned tools | Q | X / Square |
| Chase, high, cab | C | Y / Triangle |
| Farm menu | E | B / Circle |
| Transfer to nearest receiver | T | Right bumper |
| Pause or resume both operators | Esc | Menu / Options |

Use the D-pad and A to navigate menus. Use the keyboard or onscreen keyboard to type a sign. Touch steering and throttle buttons support simultaneous presses. The four touch actions from left to right operate the implement, cycle tools, change the camera and transfer grain. The barn icon opens the farm menu.

## Your first day

1. The new farm has $500,000, two tractors, a cultivator, drill, combine, auger wagon with its own tractor, semi and starter supplies. The tractors line up facing north on the stubble. Lower both tools and drive straight. The first leaves dark furrows, the second plants wheat. The drill starts using seed when it reaches the furrows. Wheat ripens after 60 seconds of active time. Apply spray and fertilizer to seedlings for one extra bushel each per square.
2. For a quick solo harvest, open **Farm → Shed → Harvest 660 → Drive**. Lower its header and drive into the gold half. The top bar shows lifetime harvested bushels, and the machine display shows onboard grain. An untreated 6 m by 80 m pass yields 240 bu.
3. Bring the combine within 12 m of a receiver. For a short pass, simply reverse to the start. Press **T** to transfer, or choose **Load** next to a specific wagon or semi in the shed menu. Wait for transfer to finish before switching drivers. The wagon can load a semi the same way.
4. Drive the loaded semi or wagon to **PIT** on the east side of the map, beside the silver bins. At the grate use Space to tip. After three seconds the farm earns $10 per bushel. Either vehicle can sell directly.
5. The farm menu is also available remotely. Purchase supplies, fit equipment or try a tractor outside Tractor Sales. Test vehicles cannot work the farm. End the trial in the shed or select another machine. Bought equipment is shared. **Park in shed** moves your current machine to a vacant bay. A bay must be free for delivery.
6. Buy a rock picker and lower it over stones. Cultivate meadow outside the roads and yards, drill the new furrows and place a **Field sign**. Signs appear 3 m to your right. Placing another nearby renames the existing one.

## Host and saves

One Express 5 and Colyseus 0.18 process owns the farm. The room accepts input and discrete actions, simulates at 30 Hz and sends schema changes. The clock stops when empty or paused. The host writes a temporary file beside `data/farm.json`, flushes it and renames it every 450 active ticks and on leave. Movement, seat sessions, trials and active unloading stop across restarts. Positions, tool choices, crop timers, treatments, harvest, inventory, signs, money and onboard grain persist.

Set `SAVE_PATH` to choose another private JSON file. Stop the host before copying or restoring a save. For a new farm select an unused save path. Only one process should own each save. `HOST` defaults to 127.0.0.1 and `PORT` to 2567. `/health` reports readiness and occupied seats.

### HTTPS on the LAN

Use a trusted certificate with the host's LAN IP or DNS name in its subject alternative names. With [mkcert](https://github.com/FiloSottile/mkcert) installed, substitute the computer's actual IP below. Trust the development CA on each playing device. Copy only the public CA certificate to other devices. Keep private keys on the host.

```sh
mkcert -install
mkcert -key-file lan-key.pem -cert-file lan.pem localhost 127.0.0.1 192.168.1.25
```

Put these settings in a private `.env.lan` in the project root.

```ini
HOST=0.0.0.0
TLS_KEY=lan-key.pem
TLS_CERT=lan.pem
```

Run `node --env-file=.env.lan server/index.js`. Allow the TCP port through the host firewall on the private network and visit `https://192.168.1.25:2567` using the matching host address. Trusted HTTPS enables the browser Gamepad API away from localhost.

### Cloudflare Tunnel

Run the default local HTTP host. In a separate terminal with [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) installed, run `cloudflared tunnel --url http://127.0.0.1:2567`. Open the printed HTTPS origin. For a permanent address point a named tunnel at the same local service. HTTPS and WSS share the origin. Keep Node running. Anyone with access to the URL can operate an available seat and spend farm money. Use Cloudflare Access if the farm should be private.

### Optional Worker and private R2

The Worker serves static assets and accepts authenticated GET and PUT requests at `/api/farm`. The simulation stays on Node. Use the tunnel alone for public play without the Worker.

1. Use a current Node version supported by the separate [cf CLI](https://developers.cloudflare.com/cf/) package, e.g. Node 24.22 or later in the 24 series. Create a private R2 bucket named `cedar-hollow-saves` or edit the binding in `cloud/cloudflare.config.ts`.
2. To play from the static site, set `VITE_FARM_HOST=https://your-tunnel-host.example` in the root `.env.production.local` and run `npm run build` there. This one public origin is bundled into the browser. If you only need backup, omit it and play from Node. To return to same-origin hosting, remove that setting and rebuild.
3. In `cloud/`, run `npm ci`, `npx cf login`, `npm run build`, then `npm run deploy` for an intentional deployment. Supply a long random `BACKUP_TOKEN` as the Worker secret through the deployment prompt or Cloudflare dashboard. Verify the R2 binding and keep bucket public access off. The Worker build copies the root `dist/`.
4. On the Node host, set `BACKUP_URL=https://your-worker.example/api/farm` and the matching `BACKUP_TOKEN` in private `.env.host`. Run `node --env-file=.env.host server/index.js`. Never prefix a secret with VITE_. Neither token nor R2 keys go to the browser.
5. Every successful local save queues a copy to R2 at `farm.json`. The queue coalesces pending writes and tolerates a failed upload. Local JSON is authoritative. For recovery, fetch the endpoint with an HTTP Authorization header containing `Bearer` and the token from a trusted host. Inspect the returned snapshot before using it as `SAVE_PATH` with Node stopped.

## Verification

Run `npm test` for host, storage, simulation, Worker and multiplayer tests. Run `npm run build` then `npm run test:browser` with Chrome installed. Playwright starts a separate local farm on port 2699 and writes screenshots under `artifacts/`. `npm run inspect:canvas` operates against a running localhost game and briefly joins one seat. See [QA notes](QA.md) and [asset credits](CREDITS.md).
