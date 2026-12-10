# Prehistoric Fights Online — Free Render + Supabase

Live 1v1 rooms, username/password accounts, four fighters, unranked CPU practice and saved ratings. WASD moves, J dashes in the movement direction (forward when idle), hold/release Space bites, and L uses the ability. Combat uses cooldowns only. Bites have a fixed 0.5-second ideal release; timing error is measured from the center toward the edge of the current hit window. The inner 10% deals 100% Max Attack and shows PERFECT; damage then falls linearly to 50% at the edge. At least 75% damage shows GOOD; lower successful hits show OK; outside the window is MISS. The perfect strip is brighter green A miss or release starts 6/sqrt(effective speed) bite reload. Dash travels 5.25 units with a 1-second cooldown. Abilities start 20-second cooldowns for Seddy/Silan or 30-second cooldowns for Sahul/Saan on activation. Both fighters show head-anchored health, attack timing/reload, dash and ability bars, mirrored in side panels. Out of range is dark red, cooldowns grey/blue, ready dash green, and active abilities pink with a subtle pulse. Fighter previews show Health, Max Attack, Reload and Speed cards plus a separate ability section with cooldown, duration and effects.


## Set up

1. Create a Supabase project on the Free plan. Save its database password privately. Data API and GitHub integration are not needed.
2. Upload this folder's contents to the root of your existing GitHub repository, replacing the previous files. Keep `public/index.html` inside `public`. Include the new storage.js, package.json and package-lock.json, server.js and render.yaml.
3. Once Supabase is ready, click Connect. Select Session pooler and URI format. Copy the Postgres connection string. Replace its password placeholder with your database password; special characters in the password must be percent-encoded. The database password is separate from players' game passwords.
4. In Render create a Blueprint using this repo and main branch. Confirm Free is selected with no disk. When it asks for DATABASE_URL, paste the complete Postgres connection string into that secret environment variable. For an existing Render service use Environment > Add environment variable. Never put the connection string in GitHub, client HTML, screenshots or chat.
5. Deploy. The server creates its tables automatically in a private schema (pf_private). No SQL editor commands are needed. Data stays in Supabase when Render sleeps or restarts.
6. Open the Render URL. Create two game accounts in separate browser profiles, choose fighters, create/join the same room, and finish a match. Open Play online to see your profile stats. Restart Render and check that accounts/stats remain.

If the database reports a certificate trust error, download its CA certificate from Supabase database settings and set DATABASE_CA_CERT in Render to its complete PEM text. Certificate verification is always enabled. Do not disable TLS verification. Use the Session pooler (IPv4 compatible), not the direct IPv6-only database host.

Supabase initialization and its first database connection have not been verified against your project because its credentials have not been configured here. A successful Render startup verifies the schema and connection. This archive does not deploy or create any billable resource. Free-tier service limits and pausing still apply. You may need to restore a paused Supabase project from its dashboard.

## Local run

Node 24 or newer: `npm ci` then `npm start`. Open http://localhost:3000. With no DATABASE_URL the development server uses local SQLite. NODE_ENV=production requires DATABASE_URL and refuses to silently fall back to temporary local accounts. Existing accounts in your earlier SQLite file are not automatically migrated into Supabase.

`npm test` checks local persistence, result deduplication, ratings, and browser script syntax. Additional local HTTP smoke tests passed for registration, login/logout, profile stats and room creation/join. Full internet play still needs testing after deployment.

## Persistence and security

Passwords use salted scrypt hashes; session tokens are stored as hashes. Production cookies are Secure, HttpOnly, SameSite=Strict. Database credentials exist only on the server. Same-origin request checks, payload limits, login throttles and server-authoritative movement/cooldowns/damage are retained. No email or personal profile details are required. No password-reset flow is included.

Only the server records completed online results. Each result has a unique ID; one database transaction updates both players, and duplicate writes are ignored. Offline CPU matches do not change online stats. Disconnects and unfinished matches currently do not change stats. Pending writes are retried up to four times; failures are shown in the result screen. An abrupt crash before a result is committed can lose that result. Match rooms are in memory and don't survive server restarts. One Render instance is supported.

Do not deploy node_modules, data, .env, SQLite databases or database credentials. The ZIP excludes these files.

Saan Yex: 1500 health, 70 attack, 20 speed. Top 1 Fortress reduces incoming damage by 75% for 7 seconds with a 30-second cooldown. Arena movement radius is 22 units. Misses show in red. The CPU uses delayed decisions, imperfect timing and recovery pauses.

Fighter selection can be changed before a match with Choose a New Fighter. Choices persist without resetting account stats; changes are blocked during online matches and update waiting-room slots. CPU battle uses the same room window with an opponent selector, Add CPU slot action, Remove CPU and explicit Start CPU battle. CPU practice stays unranked.

V 1.0: Tune in lists live online games and championship matches with room codes and Watch live buttons. Logged-in spectators receive read-only snapshots, do not occupy player slots, and do not affect match ratings. Hosts can associate a room with an active championship before starting. Lists refresh every five seconds; stopping a watch preserves any separate waiting-room membership. CPU practice is local and is not broadcast. The playing camera is closer, combat bars are smaller, and gameplay rate limits are per account so players sharing a connection do not share a movement quota.

Fighter bars now sit above each model in compact grey panels. At install/deploy time, release.js records the Git commit ID and subject. Signed-in tabs compare that ID through their live connection and a 10-second update check, showing Game Update with the new summary for five seconds without refreshing the match. Existing tabs must refresh once to install this notification feature.

Your own health bar has a subtle golden glow in the fighter panel and side HUD. Defensive reductions still apply after timing strength and ability bonuses.

Balance: Seddy Rex unchanged; Sahul Rex base bite reload is 1 second; Silan Mex has 450 health; Saan Yex has 1500 health.

Abilities: Seddy Rex uses Trivial Terror (+30 Max Attack, +20 Speed for 3 seconds). Sahul Rex uses Rubix Roar (next successful bite deals 2.5× damage; misses retain the charge; 30-second cooldown), with a roar and orbiting colored cubes. Silan Mex uses Azerbaijani Attack: one vertical 1-second leap, a telegraphed 10-unit landing radius, and 250 impact damage on landing, respecting defensive reductions. It replaces Silan’s old attack/speed buff and keeps a 20-second cooldown. Silan cannot move, dash or bite during the leap; the visible landing zone stays fixed.

FFA championships: the developer creates events through Championships → Create championship, selecting FFA, Grasslands, map width (Small 2× / Medium 4× / Large 8× the standard arena), player limit (2–64 or Unlimited), event lifetime and optional lobby-chat invite. Championship settings and the seeded map are saved in the database. Live rooms are rebuilt as waiting lobbies after a server restart; in-progress rounds are not resumed. Players join from Championships or chat, and the host starts with at least two players. Everyone has one life; the last surviving player wins. FFA is unranked. Full or started matches offer a watch link. All arenas use a plain ground mesh with a thin boundary; trees and checkerboard tiles are removed. Spectators see all match state, and the camera follows a living fighter when needed. Silan's landing hits all living opponents within its visible radius. Regular 1v1 rooms and CPU battles retain their existing arena and rules.

Current balance: Silan Mex has 450 HP. Bite reach: Seddy Rex 5 units, Silan Mex 6, Sahul Rex 3, Saan Yex 7. The three bite circles and timing windows scale to each creature's own reach; the faint lock-on circle remains 10 units. Rubix Roar empowers the next successful bite for 2.5× damage; Top 1 Fortress reduces damage by 75% for 7 seconds. Arena ground uses one cached static mesh per radius, with camera-frustum culling for opponents and overhead panels. Idle snapshots are deduplicated, each frame is serialized once per audience, and slow connections keep the latest pending snapshot. Championship creation remains restricted to venku067 in Championships. The host transfers to the earliest-joined remaining member on leave; the current host can end the event from the room window. Events end automatically when the last participant leaves; spectators do not keep an empty event open.


1v1 scenery is cached in a static GPU buffer. Player overhead bars are 25% larger than opponent bars; sidebar bite timing is animated each frame between network snapshots.

Creature Map: a temporary vector atlas shows all five biomes, starter checks for the Plains/Glacier creatures, faded Coming soon Desert/Volcano regions, Tessie Lake and locked bosses. Sach Bex opens a selectable-fighter confirmation and runs an unranked level 1 Buns encounter using Saan Yex stats/model. Sang Frex says Unlock later. Sach Bex victories offer Move on to rewards: an animated 100% Sach Bex DNA and 100 coins. The server validates a seeded deterministic replay before awarding currency and deduplicates claims by encounter ID. Wallets and owned creatures persist per account. Sach Bex and Sang Frex each cost 100% of their own DNA and 250 coins, both spent atomically on unlock. Individual requirement bars show progress and checks. New creature cards remain names-only; their playable models/stats and boss encounters are coming soon. Collection pages group starters, Marshlands/Desert, Volcano and bosses. Desert/Volcano creature names are hidden. FPS is shown during games and live spectating, sampled from actual rendered frame timestamps twice per second.
