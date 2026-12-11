# Dependency security maintenance

The application uses Node 24 (24.15 or later), Firebase 13, and a small report-specific OOXML writer backed by `fflate`. ExcelJS and its unused workbook reader/filesystem archiver are removed. The workbook writer retains the four report sheets, privacy selection, text-only user cells, numeric/date cells, branding, filters, frozen headers, print settings, and ministry hyperlink.

Firebase CLI 15.39 still requests older transitive dependencies. The overrides in `package.json` select patched implementations of the APIs that its actual consumers use:

| Consumer | Patched dependency | Compatibility surface |
| --- | --- | --- |
| Firebase App Hosting archive utility / node-gyp | tar 8 | CommonJS `create`/`extract`, file/cwd/gzip/portable options |
| archiver-utils 5.0.2 / exegesis 4.3.0 | glob 14 | CommonJS `sync(pattern, { cwd })`; legacy minimatch consumers remain unchanged |
| Firebase Pub/Sub emulator wrapper | @google-cloud/pubsub 6.5 | PubSub constructor, topic/subscription creation APIs and close lifecycle; includes patched telemetry |
| gaxios 6 / gtoken | uuid 11.1 | CommonJS v4 generator, unchanged call signature |
| superstatic optional native matcher | re2 1.27 | Existing RegExp-compatible API; requires Node 24.15+ |

These are compatibility constraints, not audit exclusions. Keep the lockfile and run `npm ci`, both full and production `npm audit`, `npx tsx scripts/test-dependency-compatibility.ts`, report tests, build/lint, and Firebase emulator suites when changing them. The compatibility test calls the Firebase CLI's real archive builders and actual nested dependency resolutions. Remove each override once the consuming upstream release selects patched versions itself.

Report checks use XML/ZIP inspection plus independent openpyxl verification. Acceptance-test workbook inspection stays in `scripts/lib`; no spreadsheet upload reader is exposed by the application.
