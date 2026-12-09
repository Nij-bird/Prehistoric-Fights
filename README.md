# Prehistoric Fights Online — Free Render + Supabase

Live private 1v1 rooms, username/password accounts, all four fighters, offline CPU mode, saved wins/losses/draws and Elo ratings (starting at 1000). WASD moves independently of smooth opponent-facing turns. Tap J for a 3-unit dash in your movement direction (forward when standing still) (8 energy, 2-second reload). Hold Space to wind up, then release in the green bite window to hit; charging is blocked outside bite range. All fighters release at 0.5 seconds for a perfect bite. After any released attempt, including misses, bite reload is 6 / sqrt(effective speed); a distinct blue moving-stripe reload bar appears overhead. Normalized timing error is absolute milliseconds from center divided by the current half-window duration: the center 10% gives 100% damage (green PERFECT!), the next band through 55% gives 80% (yellow GOOD), and the remaining hittable band gives 60% (orange OK). Outside the window misses in red. All tier widths scale with range. Yellow feedback below the bar shows milliseconds early or late, and the marker stops on release. Aim stops tracking during the windup, but movement remains available. The window narrows near the 5-unit range limit and is the same width for every fighter at the same distance. Super-close range (up to 2.7 units) gives a 42% green window, normal range gives 28%, and the edge narrows to 10%. Faint circles show both fighters’ far (5 units), medium (4), and super-close (2.7) ranges. A charging fighter’s circles turn red and an overhead exclamation mark warns opponents. Seddy coils back with raised claws, Sahul rears up and opens his jaw, and Silan crouches to pounce. Overhead bars show bite timing, graded damage, and bite reload. Side panels show the 10% bite cost as actual energy for the selected build and the shared 8-energy dash reload. L uses the ability. Walking costs no energy; standing still regenerates 5 per second; starting a bite costs 10% of maximum energy.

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

Passwords use salted scrypt hashes; session tokens are stored as hashes. Production cookies are Secure, HttpOnly, SameSite=Strict. Database credentials exist only on the server. Same-origin request checks, payload limits, login throttles and server-authoritative movement/energy/damage are retained. No email or personal profile details are required. No password-reset flow is included.

Only the server records completed online results. Each result has a unique ID; one database transaction updates both players, and duplicate writes are ignored. Offline CPU matches do not change online stats. Disconnects and unfinished matches currently do not change stats. Pending writes are retried up to four times; failures are shown in the result screen. An abrupt crash before a result is committed can lose that result. Match rooms are in memory and don't survive server restarts. One Render instance is supported.

Do not deploy node_modules, data, .env, SQLite databases or database credentials. The ZIP excludes these files.

Saan Yex: 1000 health, 70 attack, 20 speed, 60 energy. Top 1 Fortress costs 30 energy and reduces incoming damage by 75% for 5 seconds. Arena movement radius is 22 units. Bite timing and yellow release feedback follow fighters overhead; misses show in red. The CPU uses delayed decisions, imperfect timing, and recovery pauses.

Fighter selection can be changed before a match with Choose a New Fighter. Choices persist without resetting account stats; changes are blocked during online matches and update waiting-room slots. CPU battle uses the same room window with an opponent selector, Add CPU slot action, Remove CPU and explicit Start CPU battle. CPU practice stays unranked.
