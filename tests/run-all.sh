#!/usr/bin/env bash
# Runs every regression suite against IdealClean.html (or the file given as $1).
set -u
cd "$(dirname "$0")/.."
F="${1:-IdealClean.html}"; rc=0
for t in regression ui calc xss import license formulapack salesfast ledger quality pos storage client brand roles sync electron-close sql release about currency quotes distribution purchase-fix partial-po packfill packsales combos invoice-admin distpacks quickpos stability protect dualpay quotes2 insights reorder purchase-tools substitute palette nav; do
  echo "=== $t ==="
  node "tests/$t.js" "$F" || rc=1
done
[ $rc -eq 0 ] && echo "ALL SUITES PASSED" || echo "SOME SUITES FAILED"
exit $rc
