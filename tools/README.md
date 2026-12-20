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
