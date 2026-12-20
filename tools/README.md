# Build gates and snapshots

No APK is built or shipped unless tools/verify.sh passes both gates.

    ./tools/verify.sh

1. gate-static.py - parses every inline script in the bundled page and fails if any
   identifier is referenced but never declared anywhere in the bundle (the padRet
   class of defect), or if a script does not parse.
2. gate-behaviour.js - drives the real page in headless Chromium: every screen,
   the pad, the inline rabh-el-yom panel, add/edit/delete, save, reload, settings.
   Fails on any uncaught error, any console.error, the red error bar appearing,
   or a computed number differing from the expected value.

Snapshots: before starting a change, tag the current commit so a regression can be
rolled back instead of patched forward.

    git tag -f snapshot-pre-vNN HEAD

## Change guard

    python3 tools/diff-summary.py --base snapshot-pre-vNN

Lists the files and functions a change touches and marks shared code
(«كود مشترك») with the screens that depend on it: the pad, the store/save layer,
the router, the ledger maths, the shared styles. Shared code is never edited
silently — it is reported to the requester before the build.
`verify.sh` prints it first, then runs both gates.
