# Morning Report — Mutant Night Crew, 21 Dec 2026

**Your 100% coverage is lying.** cron-parser: 526 tests, 100% coverage —
and a mutation score of 88.95%. 155 mutants survived: code your tests
execute but never actually check.

## The unattended run (qualifying log)
- GitHub Actions chained run, 14:44–21:40 IST, **6h54m, no human touch**
- Leg 1: 11 batches done, 12 rejected · Leg 2 (fresh scan first):
  10 done, 4 rejected, 1 incomplete at queue end
- 44-minute gap between legs = fresh Stryker scan + setup, disclosed
- Every accepted batch: Tirion wrote tests, full suite green, committed
- Every rejection ledgered with reason — nothing hidden

## Score journey
88.95% baseline → 91.16% after shakedown night → final scan in leg 2.
403/1,815 mutants (22.2%) are compile errors, excluded and disclosed.
Suspected equivalents stay in the denominator.

## What broke (and why you can trust it anyway)
VM restarts killed the crew every 1–2h; ledger resume picked up without
redoing finished batches. Poisoned tests from a cancelled run poisoned
verification; caught by full-suite proof before dispatch. A run that
could not reach 6h was cancelled rather than claimed. The crew rejects
its own work 16 times in this log — that is the product working.

## For the team
Merge the accepted test commits. Review rejected batches: equivalents
need a human call. Re-run nightly; survivors only shrink.
