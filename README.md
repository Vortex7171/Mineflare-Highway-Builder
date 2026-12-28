# Mineflare Highway Builder

A headless Minecraft Java client with a desktop control panel, designed to bring highway-paving and highway-digging workflows into a standalone application.

## Current milestone

This first milestone establishes the desktop shell, local settings, secure server-password storage, and a headless Minecraft connection. It does **not** yet run the highway-building loop. The build controls stay in preview mode until movement, world inspection, inventory handling, and recovery have independent tests.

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
