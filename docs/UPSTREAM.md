# Upstream target provenance

- Project: cron-parser (Node.js library for parsing crontab instructions)
- Repository: https://github.com/harrisiirak/cron-parser
- Pinned commit: 47acb2db40746eb594795f7bcd6d7dd5825062df (2026-11-30)
- Version: 5.10.7
- Licence: MIT (see packages/target/LICENSE, retained verbatim)
- Imported: 2026-12-19, vendored as a copy into packages/target/
  (src/, tests/, tsconfig.json, jest.config.js, LICENSE, upstream README
  as UPSTREAM-README.md). stryker.config.json was added during the
  pre-scan measurement and is part of this project, not upstream.
- Upstream source and tests are untouched at baseline. Overnight changes
  are added tests (and rare, flagged source fixes) recorded in runs/.

Selection disclosure: this target was chosen partly because its test
suite has 100% measured coverage but unmeasured mutation score. That is
selection, not manufactured weakness.
