# Hosting

There are two ways to put the game on the internet. The game server is the same code in both, so you can start with one, change to the other, and take the accounts along.

|  | Cloudflare | Your own server |
| --- | --- | --- |
| You need | A Cloudflare account, the free plan is enough to try it | A Linux server with systemd that you reach over SSH, and a domain |
| Put it there, and update it | `npm run deploy` in `cloudflare/` | `npm run deploy -- user@server` |
| https | Comes with it | Set up for you when no web server is there yet |
| Cars at once, over all races | 63 | Measured on the machine. A race of 21 takes about 3 to 8 per cent of a modern processor core. |
| Costs | See [below](#what-cloudflare-costs) | The server and the domain |

Every update ends the races that are running at that moment. Players are told, land back in the menu, and the race doesn't count. Their accounts are not touched.

At home it is one command: `npm install`, then `npm start`, and the game is on http://localhost:8787.

## Cloudflare

Cloudflare's own tool wants Node 22.19 or newer. Once, in the main folder and in `cloudflare/`:

```
npm ci
cd cloudflare
npm ci
npx cf auth login
```

The last line opens Cloudflare in the browser and asks for permission. Then, now and for every update:

```
npm run deploy
```

It builds the game and prints the address, `https://srl.<your account>.workers.dev`. Settings are in `cloudflare/cloudflare.config.ts`: the name, your own domain, how many cars, and where in the world the game server is built. It is built once, near the place in `REGION` (`weur` is western Europe), and stays there.

**Fewer rights.** By default the tool asks for nearly every right in your account, down to bills and domains. The game needs only these:

```
npx cf auth login --scopes account:read user:read workers:write workers_scripts:write workers_deployments:read workers_tail:read workers_observability:read
```

**No browser on that computer?** Add `--no-browser`. It prints a link and a code for another device, good for five minutes. Sign in to Cloudflare there first, otherwise the page with the code may get lost on the way.

`npm run dev` in `cloudflare/` runs the same thing on your own computer, without an account.

**Without a computer.** Cloudflare can build it from GitHub: in the dashboard under Workers & Pages, choose Create application, then GitHub, then this repository. After that every push goes online by itself. Nobody has tried this route with this repository yet. These are the settings it needs:

| Setting | Value |
| --- | --- |
| Project name | `srl` |
| Production branch | the branch the game is on |
| Root directory | `cloudflare` |
| Build command | `npm ci --prefix .. && npm run build` |
| Deploy command | `npx cf deploy --prebuilt` |

### What Cloudflare costs

Pictures, sounds and the game itself are served [free and without a limit](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). What counts is the game server, a [Durable Object](https://developers.cloudflare.com/durable-objects/platform/pricing/):

- **Free plan:** 100,000 requests a day, and 20 messages from a player count as one request. A driver sends about 30 messages a second, so that is good for some 18 hours at the wheel per day, all players together.
- **Paid plan:** from 5 dollars a month, with about 185 hours at the wheel included. Another 185 hours cost 15 cents.
- The object only runs while somebody is connected. Even around the clock it stays inside what both plans include.

A Worker on the free plan gets [10 milliseconds of processor time per request](https://developers.cloudflare.com/workers/platform/limits/), while an object gets [30 seconds after every message](https://developers.cloudflare.com/durable-objects/platform/limits/). On the first real account a race of twelve cars ran to the end, with up to 187 milliseconds in one call to the object, and nothing was cut off. The test couldn't see which plan that account has. If races break off and `npx cf observability tail` speaks of exceeded CPU, the paid plan is the way out.

## Your own server

It takes a Linux server with systemd, for example a small rented one with Ubuntu or Debian. The script was tried out on Ubuntu 24.04 with an x86-64 processor. It is written for Debian and for ARM too, but nobody has run it there yet. Pick a server near your players, because distance is delay. Point the domain at its address (an A record) and open ports 80 and 443. Then, on your computer:

```
npm ci
npm run deploy -- root@203.0.113.7 --domain race.example.org
```

This builds the game, sends it over SSH and starts it. The first time it also fetches Node, measures how many cars the machine can carry, and installs Caddy, which gets the certificate for https by itself. If you log in with a password instead of a key, SSH asks for it twice. Later, `npm run deploy -- root@203.0.113.7` is enough. If a new version doesn't start, the one from before goes back in on its own.

| Add this | To do this |
| --- | --- |
| `--status` | See what is running, and its last messages |
| `--back` | Go back to the version from before |
| `--backup` | Copy the accounts to `data/backup/` on your computer |
| `--accounts file.sqlite` | Replace the accounts on the server with this file |
| `--now` | Go ahead although races are running. Without it, the deploy stops, changes nothing and says how many races are on. |
| `--port 2222`, `--key path` | Options for SSH |

**npm kept an option for itself?** Older versions of npm lose the two dashes in Windows PowerShell. In quotes they arrive: `npm run deploy "--" root@203.0.113.7 --status`.

**No domain yet?** Leave out `--domain`. The game then listens on the server only, and `ssh -L 8787:localhost:8787 root@203.0.113.7` brings it to http://localhost:8787 on your computer.

**A web server is there already?** Then nothing of it is changed. `deploy/nginx.conf` is a finished example for nginx, and the deploy prints the lines for Caddy.

What it puts on the server: the program in `/opt/srl`, accounts and nightly copies in `/var/lib/srl` (the last 14 are kept), settings in `/etc/srl.env`, the service `srl`, and a user of the same name who may do nothing else. After a change to the settings: `systemctl restart srl`. Messages: `journalctl -u srl`.

**By hand**, for anything without systemd: `npm run build` and `npm run build:server`, copy `dist/` and `dist-server/server.mjs` into one folder, and run `node server.mjs` there with Node 22.13 or newer.

## Is everything all right?

```
npm run hostcheck -- https://race.example.org accounts
```

It asks for the page and the files, makes an account and deletes it again, and drives a race with two players and ten rivals. Then it says in plain words what is wrong, if anything is. `/api/health` shows how many people are on, how many cars are driving and how many more fit. In a network where programs only get out through a proxy, put `NODE_USE_ENV_PROXY=1` in front.

Browsers only hand controllers, wheels and tilt steering to a page with https, and passwords should never travel without it.

## Taking the accounts along

From Cloudflare to your own server, in `cloudflare/` and then in the main folder:

```
npx cf durable-objects export --worker srl --class Game --name srl -o accounts.sqlite
npm run deploy -- root@203.0.113.7 --accounts cloudflare/accounts.sqlite
```

Do it while nobody plays: [the last few changes may be missing](https://developers.cloudflare.com/durable-objects/observability/export-database/) from the file. Names, passwords, levels and ranks move along. There is no way back to Cloudflare with a file yet.

**What doesn't move by itself.** Driver, career, settings and home-made tracks are kept in each player's browser, and a browser keeps them per web address. At a new address everyone starts from nothing and signs in once more. So tell your players before you switch: **Settings, Data, Pack a save** at the old address, **Load a save** at the new one. Leave the old address running for a while. If you put your own domain on Cloudflare from the start and later point it at the server, the address stays the same and nobody has to do anything.

## Settings

For your own server. On Cloudflare, `CARS`, `REGION` and `ORIGINS` are in `cloudflare.config.ts`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Port for the page and the live connection |
| `SRL_HOST` | every address | Address to listen on. `127.0.0.1` when a web server is in front. |
| `SRL_TRUST_PROXY` | `0` | `1` only behind your own web server, so that limits see the real addresses of players. Without it, a web server outside of your own network looks like one player with many connections |
| `SRL_DB` | `data/srl.sqlite` | Accounts, ratings and results |
| `SRL_DIST` | `dist` | The built game |
| `SRL_CARS` | `168` | Most cars driving at once, over all races. `node server.mjs measure` suggests a number. |
| `SRL_PEOPLE` | `400` | Most people connected at once. One address gets 40 places at the most, and never more than half. Players in your own network are not counted that way |
| `SRL_PATIENCE` | `20` | Seconds before a public race starts with rivals in the empty seats |
| `SRL_ORIGINS` | empty | Other pages that may connect, separated by commas |
| `SRL_LABS` | empty | Who may read what players write under TFX Labs: names on racing licences, separated by commas. On Cloudflare it is the secret `LABS`, see [below](#who-reads-the-bug-reports). Create those licences first, or somebody else could take the name |

When all cars are taken, new races wait and the players are told why. They get in as soon as a race ends.

## Who reads the bug reports

Players send bugs and ideas with the fox of TFX Labs. Only the accounts you name can read them, on the same page in the game. On your own server that is `SRL_LABS`. On Cloudflare the names are a secret, so that they stand in no public file, and they stay through every update. Set it once before the first deploy, in `cloudflare/`, and again whenever it changes:

```
npx cf workers secrets update LABS --worker srl --type secret_text --text "Name One,Name Two"
```

Without it the deploy stops and says so.

## Letters for lost passwords

The recovery code works on every server. Sending codes by e-mail works on Cloudflare only, and it needs two things: a domain of yours in the same account, set up under Email Sending, and the [Workers Paid plan](https://developers.cloudflare.com/email-service/platform/pricing/), because the free one only writes to addresses you have confirmed yourself. Then take the line with `MAIL` and `MAIL_FROM` in `cloudflare/cloudflare.config.ts` into use, put your address in, and deploy. The game shows "Send me a code" by itself.

Anybody who runs the game for others should say on a page of their own what is stored and why. An e-mail address is personal data.

## What is stored

- An account is a name, an e-mail address and a password, kept as a salted scrypt hash. The address is there for lost passwords and nothing else, and no other player ever gets to see it. Accounts from before 26 December 2026 may have none.
- A recovery code, as a fingerprint. The code itself is shown to the player once.
- With it: level, licence, rank per car, races, and reports against other drivers.
- The player's own save: driver, career, settings and tracks, packed, at most 900 kilobytes. The server keeps the last version and never looks inside. It is there for as long as the account.
- What players write to the makers under TFX Labs: the words, the name on the licence or the driver's name, and what goes along to find the bug: version, circuit, car, moment in the race, career night, kind of device, browser, size of the window, and the last errors. The player sees all of it before sending. At most 1500 letters of words each, the newest five thousand. Only the accounts in `SRL_LABS` can read them.
- Results, reports and those words are deleted after a year, sign-ins that nobody used after half a year.
- Players can delete their account in the game (Multiplayer, Ranked, Account), and the save and their words to the makers go with it. Results of others stay, without that player's name.
- Whoever plays without an account leaves nothing of the career on the server, only what they send to the makers themselves.
- The game writes down no addresses and sets no cookies. A web server in front may keep a log of its own.
- On Cloudflare, records of single visits are switched off in `cloudflare.config.ts`, because they would hold each player's address and town. Errors are still recorded there.

If your page is open to the public, look up what the law asks of you where you live. In Germany that is usually an imprint and a privacy notice. The game brings neither, because both need your details.

## Running an event

1. Online, then **Open a private lobby**. Pick the car and circuit. Your own tracks work too.
2. Switch on **Event rules**: the same driving help for everyone, full damage, no AI cars, and points over up to twelve races. The first grid is random, later grids follow the standings.
3. Set the lowest rank if the event is only for upper leagues.
4. Give out the code. Casters choose **Watch instead** and get the broadcast view. Left and right change the car.
5. After each race, **Save results** writes a CSV with times, penalties and standings.
