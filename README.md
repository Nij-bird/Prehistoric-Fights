# Prehistoric Fights Online

Two-player private rooms, username/password accounts, all three fighters, plus offline CPU mode. WASD move; Space attacks; hold J to dash; L ability. Each player may choose any fighter, including mirror matches.

## Run locally

Install Node.js 24 or newer. In this folder run `npm start`, then open http://localhost:3000 in your browser. No third-party packages are required. Test two players in separate browser profiles (for example Chrome and Firefox). Two tabs in the same browser share one account cookie.

## Deploy on Render

1. Create a GitHub repository and upload the contents of this folder so package.json, server.js, public, game.js, and render.yaml are at its root. Do not upload the data folder.
2. In https://dashboard.render.com select New > Blueprint and connect that repository.
3. Review the web service and persistent disk cost before creating it. The blueprint requests a paid Starter service plus a 1 GB disk. Durable SQLite accounts require that disk; free service files are erased on redeploy.
4. Deploy. Open the HTTPS URL Render provides. Create your account, select a fighter, and click Create room. Share the URL and the six-character room code with a friend. They create their own account and join.

This package is ready to deploy, but no live Render service or GitHub repository has been created for you. It does not need API keys. Do not paste passwords into chat; enter them on the deployed game. There is no email collection or password recovery in this version.

## How it works

Node's built-in HTTP server, SQLite, crypto.scrypt password hashes with random salts, hashed session tokens and HttpOnly/SameSite cookies. HTTPS production cookies use Secure. Same-origin JSON requests, login throttling and payload limits are enforced. Neither plaintext passwords nor session tokens are stored in the database. Usernames are lowercase and publicly visible to an opponent.

The server owns fighter stats, movement, ability duration, energy, collision and damage at 20 ticks/sec. Clients send only bounded movement/attack/ability intent and receive live updates via Server-Sent Events. Room codes are invitations, not public matchmaking. Each account plays one room at a time. A disconnected client stops moving after 0.5 seconds; the room closes after 30 seconds without input. Rooms expire after 30 minutes and do not survive a server restart. Accounts and sessions do survive when DATA_DIR is on the persistent disk.

This is an initial multiplayer implementation: it uses HTTP input and SSE rather than prediction/rollback, so internet latency will be noticeable. Only one server instance is supported. There is no chat, ranking, account deletion UI, or password reset yet. Card images use the existing saved-image URLs; use Replace card art if those images are unavailable.

## Validation

Local smoke checks passed for server startup, game-page delivery, account creation, password login, room creation and joining. Full browser-to-browser play has not yet been verified.
