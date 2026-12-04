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
