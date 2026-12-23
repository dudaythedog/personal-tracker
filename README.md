# Finance Tracker

A lightweight, private finance tracker (₱) that runs as a **static site** — no frameworks, no build step, no backend, no CDNs. All data stays in your browser (`localStorage`). Works offline and loads instantly.

One page: balance, wallets and transactions. Budgets and spending by category open from the **Budgets & spending** card under Balance, which shows what is left this month and shows a red or amber tag when a budget is over or nearly used up.

## Features

- **Transactions:** income / expense / transfer with amount (₱, auto-comma), category (on-screen picker with presets plus your own), payment method (Cash, GCash, Maya, cards, bank, or a wallet of your own), date and description. A new entry starts with the wallet you used last for that type. Grouped by day, each with its category icon; tap a row to edit. The month navigator at the top sets the month for the whole page; Month / Week / Today / All above the list sets what is listed. Long lists show 100 rows at a time with **Show older**, so years of data stay fast.
- **Search:** find transactions by category, description, wallet or amount (every word has to match; accents don't matter), and narrow the list to one category or wallet with the filter button. It looks in the chosen period, says how many it found and what they add up to, and offers **Show all** when there are more in other months.
- **Balance:** month income and expenses, plus a balance that carries over from earlier months.
- **Transfers** (e.g. Maya → GCash) move money between wallets without counting as spending; only the fee counts as an expense.
- **Wallets:** all-time balance per payment method, derived from your transactions plus an optional starting balance. **Set balances** lets you type what each wallet really holds now (minus for card debt); the difference is saved as that wallet's starting balance, so Wallets and Balance match your real accounts. Wallets count up to today: a transaction dated later is left out until its day comes, and the card says so.
- **Your own wallets and categories:** add a wallet (BPI, SeaBank...) with **Edit wallets** in the Wallets card, or with **New…** while adding a transaction. **Edit wallets** and **Edit categories** (in Budgets & spending) rename one everywhere at once, or combine it with another: the transactions and repeats move over, and starting balances or monthly limits are added together. Both can be undone. An unused wallet can be removed.
- **Budgets:** a monthly limit per expense category (and transfer fees), showing what is left for the viewed month (amber at 80%, red when over). Saving an expense in a budgeted category tells you what is left, e.g. "Dining Out: ₱110.00 left this month" (amber when nearly used up, red when over).
- **Repeats monthly:** turn on "Repeat every month" in a transaction (expense, income or transfer). On that day each month a "due" card asks you to **Add** or **Skip** it; day 31 falls on the last day of shorter months. The Repeats monthly card lists them and stops one with ×. Editing the latest payment changes the coming ones; correcting an older one does not.
- **Spending by category** for the viewed month, ranked, with each category's share of the total. The eight largest are listed; smaller ones are folded into one "N more categories" row so the shares still add up.
- **Icons:** every preset category and wallet has its own icon (one inline SVG sprite, no emoji, so it looks the same on every phone). Your own categories get one from their name ("Gym", "Pets", "Coffee", "Gas", "Load"...) or a tag in a color that stays the same for that name.
- **Data:** a reminder when you have not backed up in 14 days (or ever; "Later" snoozes 3 days), JSON backup download, import with Replace/Merge, reset all (double confirm). Deleting a transaction shows an **Undo** toast instead of a confirm popup, and an import can be undone the same way. A half-filled form is not lost to a stray tap: tapping outside leaves it open, and closing it any other way offers **Keep editing**. If a change cannot be stored (storage full or blocked), the app says so, takes it back and keeps the form open. A damaged record is left out without affecting the rest, and a card lets you download the original data. If the app is open in two tabs or windows (say the installed app and a browser tab), a save in one is picked up by the other, so neither overwrites the other's changes. Once you have data, the app asks the browser to keep its storage from being cleared automatically when the device runs low on space (Chrome grants this to installed apps without asking).
- **Design:** mobile-first (tuned for ~384px phones like the Galaxy S23 Ultra), floating + button, bottom-sheet dialogs with sticky actions, auto light/dark via `prefers-color-scheme` + manual toggle (Auto → Light → Dark), semantic HTML, keyboard-friendly. A mistyped amount is flagged beside the field's label instead of in a popup, and hover effects are limited to devices with a mouse. From 900px wide, the summary cards sit beside the transactions. Zero dependencies and no build step.

> This app used to also track habits, health and goals/tasks. Those sections were removed; any old data from them is kept untouched (as `legacy` in storage and backups), so nothing was lost. Import → Replace keeps it unless the file has its own copy, Merge never duplicates it, and Reset says how many old records it will delete.

## Files

| File | What |
|---|---|
| `index.html` | Structure + all forms/views. Uses relative paths (`./style.css`, `./app.js`) so it works from `username.github.io/repo-name/`. |
| `style.css` | Theming, layout, responsive cards. |
| `sw.js` / `manifest.webmanifest` / `icons/` | Offline cache + installable app (PWA). |
| `app.js` | One `state` object, single `save()`/`load()`, schema `version` + `migrate()`. Small functions per feature. |
| `tests/` | Checks for the money calculations, import and saving. Run `node --test` in the folder (needs Node.js, nothing to install). |

About 210 KB unminified in total, icons included (under 70 KB over the wire with GitHub Pages' compression).

## Deploy on GitHub Pages

1. **Create a repo** on GitHub (e.g. `personal-tracker`). Don't add anything yet, or clone it:
   ```bash
   git clone https://github.com/YOUR-USERNAME/personal-tracker.git
   cd personal-tracker
   ```
2. **Copy** everything into the repo root: `index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`, the `icons/` folder (and this `README.md`). `sw.js` + `manifest.webmanifest` + `icons/` are required for offline use and Add to Home Screen.
3. **Push:**
   ```bash
   git add .
   git commit -m "Add personal tracker"
   git push -u origin main
   ```
4. **Enable Pages:** GitHub repo → **Settings → Pages** → under *Build and deployment*, Source: **Deploy from a branch**, Branch: **main** / **(root)** → Save.
5. Wait ~1 minute, then open `https://YOUR-USERNAME.github.io/personal-tracker/`.

Updates: edit files, commit, push — Pages redeploys automatically. No build step. The service worker serves the app from its cache first, so it opens instantly even on a bad connection, and checks for a newer version in the background: by itself a few seconds after the app is opened, when you come back to an app that has been open for 30 minutes, or with **Check for updates** at the bottom of the page. When it finds one, an **Update ready** banner offers **Reload**; otherwise the new version is simply there the next time the app is opened. All files are swapped together, so the app never runs a mix of two versions, and because the worker checks on its own, even a deploy with a broken `app.js` is replaced once a fixed one is pushed (open the app, wait a few seconds, open it again). Bump `VERSION` in `sw.js` on each deploy: it is not required for updates to arrive, but it downloads the new files into a fresh cache, cleans up the old one, and is the version shown next to **Check for updates**, which tells you which build a phone is running.

> Local preview: just double-click `index.html`, or run `python3 -m http.server` in the folder and open `http://localhost:8000`. No internet needed after first load (there are zero external requests).

## Import / Export

**Export (Download backup):** *Your data* (bottom of the page) → **Download backup**, or the **Export** button in the header. You get one file like `personal-tracker-2026-10-04.json`:

```json
{
  "app": "personal-tracker",
  "version": 1,
  "exportDate": "2026-10-04T12:00:00.000Z",
  "data": { "finance": [], "budgets": [], "openings": [], "wallets": [], "recurring": [] }
}
```

**Import:** *Your data* (bottom of the page) → **Import JSON…** → pick a backup file.
- The file is parsed and **validated** (must be JSON with array fields such as finance and budgets; older backups that also hold habits/health/goals/tasks still import; a raw state object is also accepted).
- If invalid, you see a friendly error and nothing changes.
- Records that cannot be used (no amount, or a date that does not exist) are listed and left out.
- If valid, choose **Replace existing** (overwrite everything) or **Merge with existing** or **Cancel**. Merge adds only what you do not have yet, so merging the same backup twice changes nothing; if a transaction was edited since the backup, yours is kept.

**Reset:** **Reset all data** asks twice before erasing `localStorage`.

## Privacy

Everything lives in `localStorage` under key `personal-tracker-v1` (theme under `personal-tracker-theme`). Nothing is sent anywhere — verify in DevTools → Network (zero requests) and Application → Local Storage.
