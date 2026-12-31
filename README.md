# MashovD

**Unofficial and unaffiliated.** This is a personal project by a parent, not the
Mashov website and not made, reviewed or endorsed by Mashov Ltd. It is a
personal dashboard for data from Mashov: grades, behavior, homework and timetable.

## Run with your own data
Needs Python 3. Double-click `start.bat` (Windows) or run `python server.py`.
The server listens on your machine only and does not save your password or data.

## Using the hosted copy (https://romad17.github.io/MashovD/), including from a phone
A static host such as GitHub Pages cannot run `server.py`, and Mashov blocks
direct browser requests from other sites — so reaching the hosted page from any
device, phone included, needs a small relay in between. This is a one-time
setup; after that, signing in from the hosted page works like signing in
anywhere else.

**What the relay is:** a few lines of code (`relay/worker.js`) that you deploy
to your own free Cloudflare account. It only forwards the same handful of
Mashov API calls that `server.py` does — it doesn't store anything. The
difference from running `server.py` on your own computer is that your
username and password now pass through this relay (running on Cloudflare's
network, under your own account) on their way to Mashov's real servers,
rather than staying only on your machine.

**One-time setup (no coding, a few minutes):**
1. Create a free account at [cloudflare.com](https://dash.cloudflare.com/sign-up) — no credit card needed.
2. In the dashboard, go to **Workers & Pages → Create → "Hello World" Worker**, give it any name, and deploy it.
3. Open the new Worker, click **Edit code**, delete everything there, and paste in the entire contents of [`relay/worker.js`](relay/worker.js) from this repo.
4. Click **Save and deploy**.
5. Copy the Worker's address shown at the top — it ends in `.workers.dev`.
6. Open `https://romad17.github.io/MashovD/` (on any device, including your phone) and paste that address in when it asks for the relay's address. It's saved after that, so you only do this once per device.

If `relay/worker.js`'s `ALLOWED_ORIGIN` constant ever needs to change (e.g. the
site moves to a different address), update it there and redeploy — the Worker
only accepts requests from that one address.

Do not commit real student data or credentials to this repository.
