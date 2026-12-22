# Hosting

The server is one Node process and one file. It needs Node 22.13 or newer.

```
npm ci
npm run build
npm run server
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Port for the page and the live connection |
| `SRL_DB` | `data/srl.sqlite` | Accounts, ratings and results. Back this file up. |
| `SRL_DIST` | `dist` | The built game |
| `SRL_ORIGINS` | empty | Other addresses the page may be opened from, separated by commas |
| `SRL_TRUST_PROXY` | `0` | Set to `1` only behind your own proxy, so login limits see real addresses |
| `SRL_PATIENCE` | `20` | Seconds before a public race starts with rivals in the empty seats |

On the internet, put it behind a proxy with HTTPS (Caddy or nginx) that passes WebSockets on `/ws`. Passwords travel over that connection, so do not open it to the internet without HTTPS. Pick a server near your players, because distance is delay. `GET /api/health` shows whether it runs, how many people are on and how long a physics step takes.

Accounts are a name and a password, stored as a salted scrypt hash. No e-mail is asked for, so a lost password cannot be reset.

## Running an event

1. Online, then **Open a private lobby**. Pick the car and circuit. Your own tracks work too.
2. Switch on **Event rules**: the same driving help for everyone, full damage, no AI cars, and points over up to twelve races. The first grid is random, later grids follow the standings.
3. Set the lowest rank if the event is only for upper leagues.
4. Give out the code. Casters choose **Watch instead** and get the broadcast view. Left and right change the car.
5. After each race, **Save results** writes a CSV with times, penalties and standings.
