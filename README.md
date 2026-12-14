# LocShare

A consent-based location-sharing web app. Nobody can look anyone up. A person
only ever appears on your map after **they personally accept an invite from
you**, and only while **their own** sharing switch is on. Either side can stop
sharing or remove the connection at any time.

The project is split into two completely separate, self-contained folders:
**`backend/`** (Node.js + Express + SQLite) and **`frontend/`** (plain HTML,
CSS and JavaScript). Neither folder contains any file belonging to the other.

## Opening it in VS Code without the two mixing

Don't use **File > Open Folder** on the outer `locshare` folder — that shows
both folders under one tree. Instead:

1. In VS Code, go to **File > Open Workspace from File...**
2. Select `locshare.code-workspace` (in the outer `locshare` folder).

VS Code now shows two separate top-level roots in the Explorer sidebar —
**⚙️ Backend** and **🖥️ Frontend** — each only ever showing its own files.
Clicking into one never reveals the other's files.

## Run it

1. Install **Node.js 18 or newer** from https://nodejs.org (LTS).
2. Right-click the **⚙️ Backend** root in the Explorer → **Open in Integrated Terminal**
   (or `cd backend` in any terminal).
3. Run:

```bash
npm install
npm start
```

4. Open http://localhost:3000 (your browser will ask permission before it reads your location).

For auto-restart while editing the backend, use `npm run dev` instead of `npm start`.

Change `JWT_SECRET` in `backend/.env` before putting this online.

**Nothing needs to be run for the frontend** — the backend serves its files
automatically. You only ever edit frontend files directly; there's no build
step, no `npm install` inside `frontend/`.

## How sharing works

1. A user creates an account and, from **Connections**, invites someone by email.
2. They are given a link (`#/invite/<token>`). They log in or sign up **with that
   exact email** and accept it.
3. Only once accepted can either side see the other's location — and only while
   that person's own sharing switch is on. Turning sharing off deletes the
   stored location immediately.
4. Either person can remove the connection at any time, which stops the
   sharing in both directions.

There is **no search by name or phone number**, and no way to see anyone who
has not explicitly accepted an invite from you.

## Features

- Sign up / log in with JWT sessions
- Invite a specific person by email; only that email can accept the invite
- A single sharing on/off switch; off means nothing is stored or shown
- Live map of your accepted connections who are currently sharing, built with
  the browser's Geolocation API (`watchPosition`)
- Remove a connection or revoke a pending invite at any time

## Project structure

```
locshare/
  locshare.code-workspace     open THIS in VS Code, not the plain folder
  README.md
  backend/                    self-contained Node.js app — nothing frontend-related lives here
    package.json
    package-lock.json
    .env                      settings (port, secret)
    .gitignore
    server.js                 starts Express, serves frontend/ as static files, loads routes
    db.js                     SQLite schema (users, locations, invites, connections)
    auth.js                   JWT helpers
    authRoutes.js             /api/auth/register, login, me
    apiRoutes.js              /api/location, /api/sharing, /api/invites, /api/connections
  frontend/                   self-contained static site — nothing backend-related lives here
    index.html
    css/style.css
    js/app.js                 all browser logic (routing, map, API calls)
    vendor/leaflet/           the map library, bundled locally
```

The only link between the two folders is one line in `backend/server.js`:
`app.use(express.static(...frontend))`. The frontend never imports anything
from the backend — it only calls it over HTTP, through `fetch("/api/...")`.

## API summary

| Method | Path | Who |
|--------|------|-----|
| POST | /api/auth/register, /api/auth/login | anyone |
| GET | /api/auth/me | logged in |
| POST | /api/location | logged in, sharing must be on |
| POST | /api/sharing | logged in |
| POST | /api/invites | logged in |
| GET | /api/invites/sent | logged in |
| DELETE | /api/invites/:id | the invite's owner |
| GET | /api/invites/:token | anyone (public preview) |
| POST | /api/invites/:token/accept | logged in, as the invited email |
| GET | /api/connections | logged in |
| DELETE | /api/connections/:id | either connected party |

## Troubleshooting

- **Port already in use:** change `PORT` in `backend/.env`.
- **`npm install` fails on better-sqlite3:** make sure you are on Node 18 or newer (`node -v`).
- **Map is blank or grey:** the map tiles load from the internet (OpenStreetMap); check your connection.
- **Browser doesn't ask for location:** location only works over `http://localhost` or `https://`, not a plain file opened with `file://`.
