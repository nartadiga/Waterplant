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

## v1.1.1 — sync follow-ups

- **Negative-stock alert:** after every sync (and on start), a red card on the dashboard lists batches sold beyond their quantity and materials / packaging below zero, which can happen when two devices sell the same stock offline. New items are written to the audit log once; the card disappears when the stock is corrected.
- **Pre-join backups:** joining a workspace keeps a copy of the device's old data (last 3, in IndexedDB). Settings → cloud sync → «نسخ احتياطية محلية»: download any of them as a normal backup file, or restore one (only after disconnecting from the workspace; the current data is backed up first).
- **Members (owner only):** Settings → cloud sync lists the workspace's accounts (email, role) and open invite codes. The owner can make an account owner / employee, revoke an account, or cancel an invite. A revoked device stops syncing and **wipes the workspace data** at its next connection (a device that never goes online again cannot be wiped remotely). A role change takes effect on the next sync: the device re-downloads what the new role may see.
- **SQL:** `supabase/schema.sql` adds `workspace_members.email` and the RPCs `remove_member`, `set_member_role`, `revoke_invite` (owner only, never on yourself). Running the file again upgrades an existing project.
- **Dark mode:** the sync / users status chips are readable (contrast ≥ 4.5:1, checked by `tests/roles.js`).
- **Narrow phones:** the header title tag («v20 Commercial · 213 تركيبة») wraps instead of pushing the page sideways on screens ≤ 360 px (checked at 340 px by `tests/ui.js`).
- **Version:** `package.json` is the only place to change it. `scripts/app-version.js` gives the Android `versionName` / `versionCode` (1.1.1 → 10101) and the APK names (`IdealClean-1.1.1.apk`, `IdealClean-Vendor-1.1.1.apk`); Windows file names already used it.
- **CI:** GitHub Actions runs `tests/run-all.sh` (with PostgreSQL for `tests/sql.js`) before building; the Windows and Android builds start only if every test passes. `node tests/release.js` checks this setup.

## v1.2.0 — sales & distribution
- **Header / About:** clean «Ideal Clean» title with the real version (from `package.json`); Settings → «حول البرنامج والإصدار» (version, build date, changelog, environment, sync, role).
- **EUR (optional):** Settings → enable and enter the € price; shown in the top bar and accepted in invoices, vouchers and owner draws (everything is stored in USD).
- **Owner draws:** owner-only, reduce the cash balance but never the plant's operating expenses or net profit.
- **Quotations:** several lines, no stock / sales / profit effect, print, WhatsApp, and «تحويل إلى فاتورة» (batches picked oldest first, invoice opens pre-filled). Lines carry `kind`/`ref` so raw-material and packaging lines can be added later (`window.icLineKinds`).
- **WhatsApp:** formatted text through `wa.me` (no attachments possible); PDF = print → «Save as PDF».
- **Distribution (التوزيع والموزعين):**
  - Model A (plant car): wholesale price + commission % on invoiced or collected sales, optional car expense. Model B (independent): distribution price or a discount off retail, no commission.
  - Morning load card moves stock to *custody* (`batch.custody`, a ledger-synced counter): not a sale, no revenue, no profit. Evening settlement: enter returns only → sold, due, cash, debt on the rep's customer account; the sold part becomes a normal invoice.
  - Commission statement and payouts (owner only; payouts are booked as an expense). Ordinary invoices can be linked to a rep.
  - Stock screen: produced / sold / in custody / really left, with the equivalent per piece and box.
  - Old van records stay read-only under «سجل الفان القديم».
- **Supabase:** re-run `supabase/schema.sql` once (adds `custody` counter and owner-only `reps`, `ownerDraws`, `repPayouts`).

## v1.2.1 — costing, pack forms, partial receipt
- **Build stamp:** the shipped copy gets the real build time + short commit (`scripts/stamp-version.js` → `stampBuiltHtml`, applied by `prepare-www.js` for owner/client builds only, so the customer file still equals the Vendor Tool output). Settings → About shows `v1.2.1 · commit abc1234`.
- **Partial PO receipt:** `po.rcv[]` (one entry per delivery), status `open → partial → received`; stock, supplier balance, statement, returns and cancel/correct all work per delivery. Legacy `received` orders (no `rcv`) read as one full delivery.
- **Full costing:** unit = liquid + container + carton price ÷ units per carton; incomplete cartons tracked as `cartonWaste`.
- **Pack forms:** finished stock per product + container, derived from `fillLines` minus sales `packUnits` (no new counter, sync-safe). Invoice unit `pk:<packKey>` sells containers at the full unit cost.
- **Searchable lists** on invoice / PO / production / cost / transfer / quote screens.

## v1.3.0 — invoice admin, pack-form custody, price tiers, pictures, quick POS
- **Stability:** `openIdbSafe` guarantees the `app_state` store (an existing database without it is reopened one version up), persistent storage is requested, dates use the local clock, lot numbers come from a persistent counter (`db.settings.lotSeq`), `cancelBatch` returns materials to their original lots with expiry dates, a second tab raises a reload banner, and no `catch` block is silent any more (`dbgWarn`).
- **Owner invoice edit / cancel** (`src/v130/10-invoice-admin.js`): reversal rows (`isReturn`, `cancelInv`/`editInv`) are APPENDED, never deleted; the invoice keeps its number and date and gets `cancelled` or `revisions[]`. Blocked when the invoice has returns or comes from a van settlement. Stock per batch and per pack form, cash and customer account are restored exactly; failure rolls everything back.
- **Custody by pack form** (`60-distribution.js`, `90-packsales.js`): load lines can use `pk:<packKey>`; the containers in open loads are subtracted from the form's stock (derived from `vanLoads`, no new counter). Old litre custody is unchanged.
- **Special price per rep** (`20-rep-prices.js`): `rep.sp[formulaId][unit]` (price, profit % over the full cost, or discount % off retail); owner only.
- **Tiers, pictures, POS** (`30-pos-tiers-images.js`): `formula.packPricing[packKey][tier]`, `formula.img` / `formula.packImg[packKey]` (JPEG ≤160 px made by canvas, data URLs only), tier bar, walk-in customer (`walkin:true`), quick POS cards (released stock only), rep catalog.
- **Cloud sync:** no change to `supabase/schema.sql` — every new field is plain JSON on existing collections (invoices, reps, formulas, customers) and is detected by the record hash.
- Tests added: `invoice-admin`, `distpacks`, `quickpos`, `stability`, and a v1.3.0 section in `sync`.

## v1.4.0 — estimate protection, dual-currency payment, reorder, supplier tools, substitution, command bar, menu order
- **Protection** (`src/v140/10-estimates.js` + `migrate()` / `seedAllMasterFormulas` wrappers): formulas and confirmed / supplier-verified prices are snapshotted before an update and restored if it changed them; «تقديرية» badges; the P&L separates confirmed from estimated profit.
- **Two-currency payment** (`20-dualpay.js`): invoice `payParts`, `change`, `cashByCur`, `fx`; the change defaults to the last currency paid (LBP if any part is LBP) and can be switched; the drawer is reported per currency.
- **Quotes** (`src/v120/40-quotes.js`): `free` and `section` line kinds, owner-only editable margin.
- **Insights / reorder / RFQ / duplicate invoice** (`30-insights.js`, `40-reorder.js`, `45-rfq.js`, `50-dupinv.js`): everything is derived from existing data; the only new collection is `rfqs` (owner only — see `supabase/schema.sql`, run it once more).
- **Substitution** (`60-substitute.js`): per batch only, recorded on the batch (`subs`, `subReason`); the formula is never changed.
- **Command bar** (`70-palette.js` + `buildIndex` hook `icPalExtra`): customers, invoices, products, quotes; employee gets a safe version.
- **Menu** (`GROUPS` order, `80-nav.js`): ordered like the working day, recent-tab chips, fold button; no tab removed.
- Tests added: `protect`, `dualpay`, `quotes2`, `insights`, `reorder`, `purchase-tools`, `substitute`, `palette`, `nav`.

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
