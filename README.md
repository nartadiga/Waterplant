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
