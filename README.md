# Mineflare Highway Builder

A headless Minecraft Java client with a desktop control panel, designed to bring highway-paving and highway-digging workflows into a standalone application.

## Current capabilities

Mineflare now has a bounded, one-section-at-a-time builder:

- **Digging and paving:** uses normal Mineflayer block interactions, rechecks each target before changing it, and verifies the resulting world state.
- **Carried shulker restocking:** places a carried shulker in a supported nearby space, opens it, withdraws only requested supplies, closes it, mines the shulker back, and verifies that the box returned to inventory. Inventory space is reserved so the shulker is not intentionally consumed by a full inventory.
- **KitBot restocking:** can request the THM KitBot kits named `Echest`, `Pickaxe`, and `Gapples`. It accepts KitBot's teleport request, retries acceptance a limited number of times, waits for the configured number of delivered shulker boxes, and then searches those boxes for the requested items.
- **Ender-chest bank:** optional nearby ender-chest lookup is available when `searchEnderChest` is enabled and the source order is set to **Ender chest first**.
- **Obsidian from ender chests:** obsidian is the default paving material. When loose obsidian runs out, Mineflare can place and normally mine one carried ender chest at a time, using a pickaxe without Silk Touch, and only consumes chests above the configured reserve. Each conversion must yield eight confirmed obsidian before continuing.
- **Food and tools:** configured food can be retrieved from carried shulkers; pickaxes can be retrieved from shulkers or requested from KitBot.

The builder deliberately does not autonomously travel down the highway yet. It works only in the currently scanned, loaded section and pauses on missing supplies, unknown blocks, unsafe blocks, failed block verification, player movement, death, or disconnect. Dry-run is enabled by default and must be turned off explicitly before any world changes.

**Not yet implemented:** full highway pathfinding/travel, complete THM hotbar and trash management, the addon's full restock blockade/recovery state machine, and tested resume-after-reconnect checkpoints. A successful CI build verifies TypeScript and packaging, not behaviour on a live Minecraft server. Test first on a server/world where you have permission to use automation.

## Authentication

Mineflare distinguishes two credentials:

- **Minecraft account authentication**: Microsoft Device Code sign-in when using a Microsoft account. No Microsoft password is collected by Mineflare.
- **Server `/login` authentication**: for servers that use an offline-account login prompt. Mineflare waits for a matching server prompt and then sends the configured `/login` command once per connection.

The server password is kept out of normal settings, source control, exports, and logs. On supported systems it is encrypted using Electron's OS-backed secure storage. If a secure keychain backend is unavailable, Mineflare keeps it in memory only and asks for it again next time.

## Compatibility

The current target is Minecraft Java **26.3**. The official PrismarineJS Mineflayer project currently lists support through 26.1, so this project pins a separate MIT-licensed Mineflayer fork that advertises 26.3 support. Treat that as a compatibility adapter and verify it against the exact server before enabling any builder actions.

## Development

Requirements: Node.js 22.12+ and npm.

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

## Design principles

- The renderer never receives Minecraft session tokens or the saved server password.
- The Minecraft client runs in Electron's main process, without opening a Minecraft game window.
- Settings and profiles are local to the machine.
- Disconnects, authentication failures, and missing supplies must stop the builder safely.
- No anti-cheat bypasses or packet-rate exploits are part of this project. Use automation only where the server permits it.

## Behavioural reference

The uploaded THM-Addons source and its public HighwayBuilder settings/restock documentation were inspected as behavioural references. Mineflare is being implemented as a separate application; THM Java source files are not copied into this repository. The reference project is GPL-3.0 and asks downstream users to keep their repository public.
