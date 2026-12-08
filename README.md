# Waterplant
## Ideal Clean

- `IdealClean.html` — the program (owner/master copy, opens without a licence).
- `IdealClean-Vendor-Tool.html` — owner-only tool: generates activation keys and builds client copies.
  Never give this file or the private key to a client.

### Licensing (v21)

Activation keys are ECDSA P-256 signatures. The program holds only the public key, so it can check
a key but cannot create one. The private key file (`IdealClean-license-private-key.json`) is kept
by the owner and is excluded from git (`private/` is in `.gitignore`).

To sell a copy:
1. Open `IdealClean-Vendor-Tool.html`, load the private key file.
2. Section 3: pick `IdealClean.html` → a `…-Client.html` copy is downloaded (licence required).
3. Send the client copy. The client sends back the device ID shown on the lock screen.
4. Section 2: enter the device ID and duration → send the generated `IC21-…` key.

Limits: everything runs in the browser, so a technically skilled person can still edit the
HTML file itself. The signature stops forged keys, edited expiry dates, licence flags in
localStorage and licence fields in backup files; it does not stop someone editing the program.

## UI v21 — phase 1

Additive layer at the end of `IdealClean.html` (no function, element id, tab or section was removed):
- The 34 section buttons are grouped into 7 collapsible groups inside the same `nav.nav` (state is remembered; a group with an active section opens by itself; a badge on *Inventory* counts low-stock + expiring lots).
- Dashboard: KPI cards (below reorder level, expiring lots, unconfirmed prices, 30-day sales and margin — all computed from the program's own data), a "needs attention" list and quick actions.
- `Ctrl/Cmd + K` command palette: sections, actions, materials and formulas (formulas are hidden while the PIN lock is on).
- Mobile (≤760px): the sidebar becomes a drawer opened from a menu button.
- The fixed sidebar now follows the real header height (it used to sit under the wrapped header).
- Old "v9 / v19" labels removed from the interface; the false "27 sections, 100%" health-check line now shows the real section count.

## v1.1.0 — users & roles, cloud sync (Supabase), close confirmation

Additive layer at the end of `IdealClean.html` (block `icV110js`); nothing was removed and the licence system is untouched.

### Users & roles (Settings → «المستخدمون والصلاحيات»)
- Off by default. When switched on, the app opens on a PIN screen; each person has their own PIN (salted hash, never stored in plain text). Header button 🔒 locks / switches user; optional auto-lock after N idle minutes.
- **Owner**: everything. **Employee**: dashboard, sales invoice, sales & customers, returns, stock, labels, quality, maintenance, van sales, B2B, NCR, OEE.
- Hidden from employees: formulas, costs, purchase prices, margins and P&L (sections hidden, cost/profit columns and figures masked), licence, sync, users, full backup export/import, deleting records, purchases/suppliers, production runs, the Ctrl+K palette.
- Every audit-log entry carries the user name and role (owner / employee).

### Cloud sync (Settings → «المزامنة السحابية») — optional, offline-first
- Without it the app works exactly as before (local only). With it, every change is saved on the device first, queued, and uploaded automatically when the internet is back; changes from other devices are pulled every 30 s.
- Conflicts: invoices / sales / payments are append-only (only the owner can delete, and deletes are soft); stock (`materials.stock`, `packaging.stock`, `batches.sold`) moves only through an append-only, idempotent ledger, so two devices selling from the same batch offline both count; every other record is last-write-wins on `updated_at`.
- Each device has its own invoice series (`INV-A-…`, `INV-B-…`), so offline devices never produce the same number.
- Multi-tenant: every row has a `workspace_id`; Row Level Security limits each account to its own workspace. Costs, purchase prices, formula composition, suppliers and purchases live in an owner-only table and are **never sent to an employee account's device**.
- The Supabase URL / anon key / session live in this device's `localStorage` (`ic_sync_cfg`), never in the HTML file or in backups — the customer copy ships with no project baked in.

Setup:
1. Create a Supabase project. SQL Editor → paste `supabase/schema.sql` → Run (safe to run again).
2. Authentication → Users: create the owner account and one account per employee device (or use «إنشاء حساب» in the app).
3. Owner device: Settings → cloud sync → Project URL + anon key → sign in → «إنشاء ورفع بيانات هذا الجهاز» (device letter `A`).
4. Owner: «رمز دعوة لموظف» → on the employee device sign in with the employee account → enter the code and letter `B` → «انضمام». The employee device's old local data is replaced by the workspace (a copy is kept in the device's IndexedDB).

### Windows: confirm before closing
Pressing X asks «هل أنت متأكد من إغلاق البرنامج؟» (default: cancel) and mentions changes still waiting for upload (`electron/close-guard.js`).

### New tests
```
node tests/roles.js            # PIN screen, owner vs employee, hidden secrets, blocked actions, audit role
node tests/sync.js             # two devices + mock Supabase: offline queue, concurrent sales, LWW, retries, refused deletes
node tests/electron-close.js   # close confirmation
node tests/sql.js              # supabase/schema.sql on a local PostgreSQL (skipped if not installed)
```

## Tests

Needs Node and Playwright (`npm i playwright`, or the preinstalled one).

```
bash tests/run-all.sh            # everything
node tests/regression.js         # nothing lost vs tests/baseline.json (functions, element ids, tabs, 213 formulas = 100%)
node tests/ui.js                 # grouped nav, KPIs, palette, language, mobile drawer
node tests/xss.js                # stored names cannot inject HTML
node tests/import.js             # backup import cannot carry licence / owner-password fields
node tests/license.js            # signed licence keys (skipped if private/ key file is absent)
```

`tests/baseline.json` was captured from the program as it was before this phase; regenerate it with
`node tests/snapshot.js IdealClean.html tests/baseline.json` only when you intentionally remove something.
