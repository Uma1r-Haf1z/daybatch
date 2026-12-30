# Daybatch

Stock, prep and closing for small cafés and kitchens, with waste you can see.

Record what arrives, what you cook, what sells and what goes in the bin. Daybatch uses the batch with the nearest use-by date first, tells you what to prep and order, and shows what waste costs you each week.

![The Today page, with the prep list, batches to use first and the order list](docs/today.jpg)

## Start it

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to set up.

```sh
npm install
npm start
```

Open <http://127.0.0.1:4310>, create the first account, and choose **Try the sample kitchen** to look around with made-up data.

## What it does

- **Today:** a prep list based on what sold on your last four matching weekdays, or your usual amount if there is no history yet.
- **Use first:** batches due today or tomorrow, with dishes on your menu that would use them up. Expired batches are never used for prep.
- **Order list:** what today's plan still needs, plus what it takes to refill each ingredient to its minimum.
- **Closing:** every portion has to be sold or binned before the day closes. After that, its records are locked.
- **Insights:** eight weeks of waste by week, item and reason, and which suppliers' prices moved.
- **Your data:** JSON backup and restore, and a CSV export of the full log.

Dishes and ingredients can be edited at any time. Portions already prepared keep the name, price and cost they had.

## Settings

Set these as environment variables.

| Name | Default | Purpose |
|---|---|---|
| `PORT` | `4310` | Port to listen on |
| `HOST` | `127.0.0.1` | Address to listen on; use `0.0.0.0` to allow other devices |
| `DAYBATCH_DB` | `data/daybatch.sqlite` | Where the database file is kept |
| `DAYBATCH_OPEN_SIGNUP` | off | `1` lets more people create accounts after the first |
| `DAYBATCH_SECURE_COOKIES` | off | `1` when you serve Daybatch over HTTPS |

Put it behind HTTPS before using it over the internet.

A Dockerfile is included:

```sh
docker build -t daybatch .
docker run -p 4310:4310 -v daybatch:/data daybatch
```

## How it is built

| Folder | Contents |
|---|---|
| `core/` | The kitchen rules: batches, costs, planning, insights. No browser or server code. |
| `server/` | A small Node server with accounts and SQLite storage. No framework. |
| `web/` | The React interface. |
| `tests/` | Tests for the rules, accounts and API. |

Each entry is saved with a unique ID and the version it was based on. A retried save counts once, and a stale tab cannot overwrite newer records.

```sh
npm run dev        # reloads as you edit
npm test
npm run typecheck
```

## Limits

- Daybatch does not check food safety. Use-by dates come from your labels.
- Each account has its own kitchen; staff cannot share one yet.
- Costs cover ingredients only, not wages or rent.
- There is no password reset by email.
- One kitchen holds about 1.5 MB of history. Download a backup and start a new one when it fills up.

## Credits

Daybatch is based on [Shelfday](https://github.com/ZephyrusZorro/shelfday) by ZephyrusZorro, used under the MIT License. The stock engine and many of its tests come from there. The accounts, server, editing, use-first list, insights and interface are new.

Released under the [MIT License](LICENSE).
