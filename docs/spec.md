# Mutant Night Crew — build plan (spec for Tirion, 19 Dec 2026)

Status: **design only.** Pre-scan approval and model access are pending
(`prescan.md` is INCONCLUSIVE — no target numbers measured yet). Nothing in
this plan authorises installing, executing cloned code, or creating accounts.
Tirion is the main builder; this document is the spec we hand it.

Product in one line: an Omega crew runs mutation testing overnight on a real
OSS target; every surviving mutant is triaged, handed to Tirion (the only
code author), and merged only after a two-run kill proof, a green suite, and
a SonarQube quality gate bound to the exact commit SHA. Morning report:
"Coverage said 99%. Planted bugs caught: X% → Y%."

Primary target: **cron-parser** (MIT, TS+Jest, upstream-enforced 99% line
coverage). Insurance: **culori**. Third: **chess.js** (`targets.md`).
The crew is target-agnostic behind a config adapter; only the target package
and Stryker config change if the pre-scan kills cron-parser.

Honest score context (breaker): ~80/100 conditional on qualifying, range
76–84, ~78 expected after collision. Finalist-shaped, not top-prize-shaped.
Incumbents conceded by name everywhere: Stryker (sensor), Meta ACH,
Diffblue Testing Agent, Qodo Cover (mutation/coverage-guided generation).
Differentiation claimed is only: TS/Stryker survivor-targeting + durable
Omega crew + Tirion-only authorship + SonarQube merge gate + equivalent-
mutant honesty. Never claim "nobody does mutant-killing agents."

Environment facts the design must survive (feasibility.md, prescan.md):
Node v24.22.1; ~275–362 MB RAM available of 8 GB, 1 GB swap; no cron, no
`systemctl --user`, no linger; home directory persists across VM
replacement, processes do not; Omega sessions/memory refuse to rebind after
container replacement (path+device+inode identity).

---

## 1. Single-repo layout

One public GitHub repo, started during the hackathon. This resolves the
two-repo ambiguity the breaker killed: the submitted SonarQube project is
this repo, the gate covers crew + target together, and the baseline gate
must be green **before** the overnight run (see §4).

```
mutant-night-crew/
├── README.md                  # Tirion writes; Muse edits honesty section (§1.2)
├── package.json               # npm workspaces root; exact pins, no floating ranges
├── package-lock.json          # committed; judges run `npm ci`
├── sonar-project.properties   # Tirion writes; exclusions documented, never target src
├── .env.example               # names only, no values
├── .github/workflows/
│   ├── ci.yml                 # tests + coverage (lcov) on push
│   └── sonar.yml              # CI-based SonarQube analysis (§4)
├── docs/
│   ├── spec.md                # this plan, copied in (Muse-authored, disclosed)
│   ├── architecture.md        # Tirion writes from spec
│   ├── runbook.md             # start/stop/resume/judge-demo instructions
│   └── UPSTREAM.md            # target provenance: repo, pinned SHA, licence, import date
├── apps/crew/                 # the Omega crew — ALL code Tirion-authored
│   ├── package.json           # @future-agi/omega{,-core,-sdk,-memory}@1.5.0 exact
│   ├── src/
│   │   ├── foreman.ts         # queue, pacing, batch claiming, state machine driver
│   │   ├── triager.ts         # Omega agent: classify/cluster/prioritise survivors
│   │   ├── tirion-worker.ts   # supervised `tirion --prompt` invocation (§3)
│   │   ├── verifier.ts        # executable acceptance proof (§3.3) — not LLM text
│   │   ├── sonar-gate.ts      # poll SonarQube API for exact-SHA gate status
│   │   ├── ledger.ts          # append-only hash-chained JSONL (§2.3)
│   │   ├── supervisor.ts      # process supervision, heartbeat, RAM guard (§5)
│   │   ├── reporter.ts        # morning report generator (§6)
│   │   └── config.ts          # target adapter + caps; validated at boot, fail closed
│   └── tests/                 # crew unit tests; ≥80% coverage on crew code (§4)
├── packages/target/           # upstream target, imported at pinned SHA
│   ├── src/                   # upstream source — untouched at baseline
│   ├── tests/                 # upstream tests + crew-added tests (mutant-<hash> files)
│   ├── stryker.config.json    # concurrency 1, perTest coverage, frozen at baseline
│   └── LICENSE                # upstream licence, retained verbatim
├── scripts/
│   └── demo-plug.mjs          # judge keyless pull-the-plug demo (§5.5)
└── runs/
    ├── baseline/              # frozen baseline mutation.json + hash + denominator (§3.4)
    ├── ledger.jsonl           # append-only run ledger (§2.3), committed per batch
    ├── artifacts/             # per-batch patches, Tirion result files (redacted)
    └── morning-report.md      # generated (§6)
```

Target import mechanics: upstream is **vendored as a copy** into
`packages/target/` in one import commit (not a submodule — submodule
commits would sit outside the submitted repo's SonarQube analysis and
outside the batch-commit history). `docs/UPSTREAM.md` records upstream
repo URL, pinned commit SHA, licence, and import date. Baseline tag
`baseline` marks the import + crew-scaffold state before any mutant work.
Upstream source is untouched at baseline; the overnight diff is added
tests (and rare, flagged source fixes). Selection disclosure, stated in
README and morning report: the target was chosen partly because its tests
are strong on coverage but unmeasured on mutation — that is selection, not
manufactured weakness, and we say so plainly.

Branch strategy: `main` is the submitted branch and only ever advances to
SHAs whose SonarQube gate passed (§3.3D, §4). Overnight batches commit to
`nightshift/run-<date>`; promotion to `main` is an automated fast-forward
by the crew after the gate verdict for that exact SHA. No human merges
during the run.

### 1.1 Who builds what

| Author | Scope |
|---|---|
| **Tirion (main tool)** | All product code: `apps/crew/**`, `scripts/**`, workflows, `sonar-project.properties`, Stryker config, README body, architecture/runbook docs, crew tests — initial build **and** every overnight test/source change via `tirion --prompt` (§3). |
| **Muse (Timtim)** | This spec, idea/breaker/collision/feasibility analysis, the Tirion prompts, code review of Tirion output, run operations (supervision, watchdog), morning-report editing, demo video, submission pack. Muse does **not** write product code; if a Tirion-built module is broken, the fix goes back through Tirion or is disclosed as a Muse edit in README. |
| **Deterministic tools** | Stryker (mutant sensor), Jest/node:test (suite), SonarQube (gate), git (history). |
| **Upstream authors** | `packages/target` baseline code and tests, under their licence. |

Scaffolding Muse may do without violating "Tirion is main tool": create
the empty repo structure, copy this spec to `docs/spec.md`, vendor the
upstream target import commit, write prompts. Everything else is Tirion's.
If Tirion headless cannot build the crew harness, that is a kill criterion
(feasibility risk 2) — we stop, we do not quietly build it with Muse and
dress Tirion on top.

### 1.2 README honesty list (required section, verbatim intent)

README must contain an "AI tools and provenance" section listing:
Tirion by Sonar (main builder + overnight author, model provider named);
Muse / Timtim (planning, adversarial review, prompts, operations, report
editing — not product code); Omega by Future AGI (agent runtime);
Stryker (mutation sensor); SonarQube Cloud (quality gate); the upstream
target project + licence + pinned SHA; incumbents conceded (Meta ACH,
Diffblue, Qodo Cover) with one line on what is actually different here;
target-selection disclosure; and the keyless-demo caveat (§5.5: it proves
the ledger/resume, not Tirion's intelligence).

---

## 2. Omega crew design

### 2.1 Roles (agents must change decisions, not wear personas)

Breaker warning: if the loop is a deterministic queue with agent costumes,
Future AGI scores it as a script. Each role below owns a real decision.

1. **Foreman** (Omega workflow driver, mostly deterministic): owns the
   queue, pacing (§5.3), batch claiming, state machine (§2.2), budget
   enforcement, and promotion to `main`. Decides *what runs next and when
   to stop*.
2. **Triager** (Omega agent, cheap model): receives survivor shards,
   classifies each mutant `killable / equivalent-suspected / needs-human`
   with a one-line rationale, clusters by file/function, and prioritises
   using SonarQube signals (uncovered/complex files first) plus Omega
   Memory recall of prior batch outcomes (which mutator classes Tirion
   keeps failing on get deprioritised or rebatched smaller). Decides
   *what is worth a Tirion call* — the deterministic pre-filter runs
   first (dedupe, static mutants, already-terminal IDs) so model tokens
   are spent only on judgement.
3. **Tirion Hand** (Omega supervised CLI worker, recipe-52 pattern):
   invokes Tirion headlessly per batch (§3), captures result file +
   Vortex verdict, enforces timeout/cancel. Decides *nothing* about code
   content — Tirion authors, the Hand supervises.
4. **Verifier/Gatekeeper** (executable, not LLM): runs the acceptance
   proof (§3.3), diff-scope check, SonarQube exact-SHA poll. Its verdict
   is exit codes and API responses; an LLM summary may *describe* the
   verdict in the report but can never override it. Decides *merge or
   refuse*.
5. **Reporter** (Omega agent, runs at end + hourly snapshot): drafts the
   morning report from the ledger (§6). Decides *how the night is told*,
   bound to ledger facts.

Handoffs: Foreman → Triager (shard ≤16 KiB payload: mutant IDs + file/
line/mutator summaries, never whole files) → Foreman (classified,
clustered, prioritised batch plan) → Tirion Hand (batch work order) →
Verifier (candidate patch + result file) → Foreman (verdict) → Reporter
(ledger). Every handoff is a ledger event (§2.3). Recipe patterns: 39
(checkpoint/resume), 41 (epoch idempotency pattern, own process — the
CLI worker cannot run our tool code), 45 (handoff routing, **without**
its approval gate), 46 (planner/solver/verifier, with executable
verifier), 52 (CLI worker supervision, env allowlist).

### 2.2 State machine per mutant (hash-keyed, frozen to baseline)

Mutant ID, frozen at baseline so source fixes cannot churn identity:

```
mutantId = sha256(baselineSHA | file | line | column | mutatorName |
                  originalText | replacementText)[0:16]
```

States and transitions (every transition is a ledger event):

```
discovered ──► queued ──► triaged ──┬─► equivalent_suspected ──► needs_human (terminal*)
                                    ├─► needs_human (terminal*)
                                    └─► ready ──► claimed(batchId)
                                                      │
                                          tirion_running
                                                      │
                                          candidate_written
                                                      │
                                              verifying ──┬─► killed (terminal)
                                                          ├─► survived_retry ──► claimed (attempt 2, max)
                                                          ├─► failed (terminal, after attempt cap)
                                                          ├─► refused (terminal: Tirion/verifier refusal, §3.3)
                                                          └─► quarantined_flake (terminal*: suite flaked ×3)
```

\* `needs_human` and `quarantined_flake` are terminal *for the night*;
the morning report lists them for a human. `equivalent_suspected` is
never "confirmed" — equivalence is undecidable in general; the report
says "suspected, human to confirm" and the mutant stays in the frozen
denominator (§3.4).

Batch state machine: `planned → claimed → tirion_running →
candidate_written → verifying → accepted | rejected | refused`, with
`accepted` requiring a git commit (§2.3). Attempt cap: **2 Tirion turns
per batch** (initial + one repair turn carrying the verifier's failure
evidence). After that the batch's mutants go to `failed`/`needs_human`
with reasons — the crew never burns the night on one batch.

NoCoverage mutants are queued separately and reported separately; they
are not silently merged into the survivor queue (different work: reach
the code first, then assert).

### 2.3 Source of truth: ledger + git; Omega checkpoints are an accelerator

- **Append-only ledger** `runs/ledger.jsonl`: one JSON object per event,
  hash-chained (§5.2). This plus git history is the *only* source of
  truth. A fresh process in a copied directory must reconstruct full
  crew state from ledger + git alone — this is rehearsed (§5.4) because
  Omega session/memory identity breaks on VM replacement.
- **Git commit per accepted batch** on the run branch, message trailer:
  `Mutant-Batch: <batchId>` and `Mutants-Killed: <id,id,...>`. Test
  files are named `mutant-<mutantId>.test.ts` (or one file per batch
  containing per-mutant `describe` blocks embedding IDs) as a duplicate
  *hint* — never as the check itself, because Tirion may rename tests.
- **Omega workflow checkpoints** after every superstep, awaited before
  the next side effect, stored to disk/SQLite (never the default
  in-memory store). They make resume fast; if they are missing or
  refused (inode change), the crew rebuilds from the ledger and
  continues. Checkpoint payloads stay small (IDs and state, ≤1 MiB).
- **Idempotency keys**: `mutantId` (work unit), `batchId =
  sha256(sorted mutantIds | attempt)[0:16]`, Tirion turn ID, commit
  trailer. Before claiming, Foreman checks ledger terminal states +
  `git log` trailers; before applying a candidate, Verifier checks the
  patch hash against `runs/artifacts/<batchId>.patch`. The step running
  at process death re-runs on resume — idempotency keys are what make
  that safe.
- **Dirty-worktree reconciliation on resume**: unledgered changes in
  `packages/target` are never auto-applied. They are saved as a patch to
  `runs/artifacts/quarantine-<timestamp>.patch`, the worktree is
  restored to the last ledgered commit, and a `resume_reconciled` event
  is logged. A ledgered `candidate_written` batch with a stored patch
  artifact is re-verified from the artifact, not re-asked of Tirion.
  Partial Stryker output (`.stryker-tmp`, incremental reports) is never
  trusted after a crash; the shard re-runs.

### 2.4 Hard design rules

- **No HITL nodes in the overnight path.** No approval nodes, no
  clarification questions, no `requireApproval` handoffs. Risky or
  ambiguous units are skipped to `needs_human` and reported in the
  morning. Answering an agent counts as touching it and voids the
  unattended claim.
- **Omega `spendBudget` in `block` mode** (opt-in; unlimited if
  omitted — we set it), plus per-agent `maxTurns`. Tirion
  `session_cost_cap_usd` per turn + `--max-model-requests` (§3).
  Provider-side hard spend cap set by the user as the outer wall.
- **Concurrency 1 everywhere**: one worker, one Stryker shard, one test
  run, one Tirion turn at a time. Phases are serialised (never Tirion +
  Stryker + Jest simultaneously).
- **RAM guardrails**: `NODE_OPTIONS=--max-old-space-size=512` for crew
  and test processes; Jest `--runInBand --maxWorkers=1`; Stryker
  `concurrency: 1`; supervisor samples `MemAvailable` each heartbeat
  and, below 150 MB sustained, pauses claiming new batches (logs
  `ram_pause`/`ram_resume`) rather than OOM-dying mid-batch. Child
  process trees are killed and reaped between phases. Peak RSS per
  phase is a pre-scan/rehearsal measurement, not an assumption.
- **Pinned versions**: Omega packages exactly `1.5.0`, Stryker `10.x`
  exact in lockfile. Docs lag npm (docs say GA v1.0.1); build only on
  documented core (workflows, durable runs, supervised CLI worker) and
  verify API shapes in the 20 Dec spike before depending on them.
  `[VERIFY 20 Dec]` tags in this plan mark unverified API/flag details.

---

## 3. Tirion loop

### 3.1 Exact headless invocation shape

Task on stdin (matches recipe 52's stdin contract), result parsed from
the result file, permission mode `fail-on-ask` so nothing is silently
approved (`auto-approve-ask` reports `approval_bypass: true` — never
used overnight; judges read logs):

```bash
tirion -C "$WORKTREE" \
  --mode build \
  --prompt - \
  --format result-json \
  --result-file "$RUN_DIR/artifacts/$BATCH_ID.tirion-result.json" \
  --prompt-permission-mode fail-on-ask \
  --timeout "$TIRION_TIMEOUT_S" \
  --max-model-requests "$MAX_REQUESTS" \
  < "$RUN_DIR/artifacts/$BATCH_ID.work-order.md"
```

Design constraints around the invocation:

- Work order (stdin) contains: batch mutant list (file, line, mutator,
  original → replacement, surrounding code excerpt), the assertion rules
  (§3.3), allowed edit scope (test files only, unless the batch is
  flagged `source_fix`), and the refusal option (§3.3). It never
  contains secrets or credentials.
- Permission rules pre-approved before the run so `fail-on-ask` never
  fires on routine work: edit files under `packages/target/tests/`,
  run the target test command, run `tsc` typecheck. Everything else —
  network, package installs, git push, edits outside scope — is denied
  by design; a `permission_fail` exit is a batch refusal, logged, not
  retried with looser permissions. `[VERIFY 20 Dec: exact permission
  rule syntax via tirion doctor + one smoke edit.]`
- Network allowlist (`--allow-network`) contains only the model
  provider host(s) and, if Vortex is connected, the SonarQube host.
  `[VERIFY 20 Dec: provider hosts for the chosen credential.]`
- Environment passed to the Tirion child is an allowlist, not the
  parent env: `PATH`, `HOME`/`TIRION_HOME` (credential store), Vortex
  env vars if used (`TIRION_VORTEX_TOKEN/CLOUD/ORGANIZATION/PROJECT`),
  `TZ=UTC` for the target suite. Recipe-52-style sandbox isolation
  must not starve Tirion of its credential store — and must not leak
  crew env into logs.
- Before the first overnight turn: `tirion doctor` clean and, if Vortex
  is claimed, `tirion vortex status` exits 0 (fail before spending a
  model request). Vortex is off until connected to a SonarQube project
  whose org offers it; if the free Cloud org lacks Vortex, the loop
  still works but the in-loop Sonar story downgrades to CI-gate-only
  and README/demo say so. `[VERIFY 20 Dec.]`
- Result handling, fail closed: parse exit code + `exit_classification`
  + Vortex object from the result file. Non-zero exit, missing result
  file, `approval_bypass: true`, or `budget_cap` classification ⇒ batch
  refused/failed with the classification logged. The Vortex verdict
  (Guide/Verify/Solve rows: issues found → fixed → re-analysis clean)
  is copied into the ledger event — this is visible Sonar-in-the-loop
  evidence for the 25+20 sponsor points.

### 3.2 Batch size and pacing unit

- **3–5 survivors per batch**, same file, preferably same function/
  cluster, so one test file and one context serve the batch.
- Suspected equivalents are batched separately, max 1 attempt, and
  Tirion may return an equivalence argument instead of a test (§3.3).
- One Tirion turn per batch + at most one repair turn with verifier
  evidence. Per-turn caps: `--timeout` and `--max-model-requests` set
  from the rehearsal measurement (§5.4); `session_cost_cap_usd` set in
  Tirion config.
- Queue sizing comes from measured batch wall-time, not hope (§5.3).

### 3.3 Acceptance proof (all four, or the batch does not merge)

**A. Passes on real code.** The new tests pass against unmutated code:
targeted run of the new test file(s) ×3 (anti-flake), then full target
suite ×1. Full suite ×3 at every 5th accepted batch and at run end.
Suite runtime budget: full-suite wall-time must stay ≤ baseline × 1.25
or the batch is refused for suite damage.

**B. Fails on the mutant.** For each mutant in the batch, the new tests
must fail when that mutant is applied. Mechanism: targeted Stryker
re-run of the batch's file shard, parsing the JSON report for
`Killed` status per mutant ID; `[VERIFY 20 Dec: whether Stryker 10
supports filtering to specific mutants — if not, shard-by-file rerun is
the mechanism and its cost is in the pacing model.]` Fallback if
Stryker rerun is impractical per batch: verifier applies each mutant as
a deterministic patch in a scratch worktree, runs the new tests, expects
failure, restores, and hash-checks the restore. Either way the proof is
executable and per-mutant, recorded in the ledger.

**C. Assertion quality rules** (checked by Verifier grep/lint + proof B):
exact-value or boundary assertions derived from the target's semantics
(cron rules, spec examples) — never expected values copied from
unmutated output without a semantic reason stated in a test comment
(characterisation-test honesty: if current behaviour looks buggy, the
test is flagged `characterisation` and the mutant goes to needs-human
with a note, not silently locked in). **No snapshot-only assertions**
(`toMatchSnapshot`/`toMatchInlineSnapshot` as sole assertion ⇒ refuse),
no `expect(true)`, no implementation-detail assertions that proof B
would pass trivially. Diff-scope check: only allowed test files changed
(or flagged source files for `source_fix` batches); any other diff ⇒
refuse and quarantine the patch.

**D. SonarQube gate bound to SHA.** Accepted batches commit to the run
branch. Promotion to `main` happens only when SonarQube CI analysis
(§4) for that exact commit SHA reports quality gate passed. The
Gatekeeper polls the SonarQube API for the SHA, fails closed on
stale/`NONE`/`ERROR`/timeout, and logs endpoint + SHA + verdict. If the
gate goes red, `main` stays at the last green SHA, a Sonar-repair batch
(Tirion fixes the introduced issue) is prioritised next, and batches may
continue on the run branch but nothing promotes until green. We claim
"the crew refuses to promote" — not "branch protection blocks merge" —
unless GitHub rules requiring the check are actually configured.

**Equivalent-mutant handling.** Triager pre-classifies; Tirion may
refuse a mutant with a written equivalence argument (stored in
artifacts, summarised in the report). Refusals are a *feature*: the
morning report's honest-refusals section is trust evidence. Suspected
equivalents get at most one attempt total, stay in the frozen
denominator, and are never removed via ignore comments or config
changes during the run.

**Real-bug path.** If a mutant exposes plausibly-wrong current
behaviour, the crew does not auto-fix source overnight by default: the
mutant goes to needs-human with the failing expectation documented.
Exception: a `source_fix` batch may be claimed only if the fix is
small, the new test encodes the *documented* semantics (upstream docs/
spec), and proofs A–D all pass; it is flagged prominently in the
report. Source-fix batches are tracked separately so mutant IDs (frozen
to baseline) never churn.

### 3.4 Frozen denominator and score reporting

- Baseline mutation report is committed to `runs/baseline/` with its
  SHA-256 hash before the run. Denominator = baseline valid mutants
  (Killed + Timeout + Survived + NoCoverage at baseline). It never
  changes during the run: no new Stryker ignores, no `mutate` scope
  changes, no threshold edits. `ignoreStatic` and any exclusions are
  decided at baseline, disclosed in README, and frozen.
- Reported scores, always as a pair: **(1) frozen-denominator score**
  (kills against the baseline set, suspected equivalents counted as
  survived — the honest headline) and **(2) fresh full-run score** at
  run end (new mutants from added code listed separately, not folded
  into the headline). An equivalents-excluded figure may appear only as
  a clearly-labelled secondary number.

---

## 4. SonarQube

- **CI-based analysis from day 1** (GitHub Actions + `SONAR_TOKEN`
  secret + lcov coverage import). Automatic analysis does not import
  coverage and cannot coexist with CI analysis on the same project —
  choosing wrong on day 1 costs a day we don't have. Coverage is
  uploaded every analysis: crew tests + target tests.
- **Baseline gate green before the run.** On first analysis effectively
  everything is "new code" (default Sonar way: no new bugs/vulns/
  maintainability issues, hotspots reviewed, new-code coverage ≥80%,
  duplication ≤3%; exact event-gate conditions are not enumerated
  publicly — inspect the actual gate after import `[VERIFY 20 Dec]`).
  cron-parser's upstream 99% coverage helps; crew code needs its own
  ≥80% test coverage from the first push. The gate is never weakened or
  reconfigured to pass (rules forbid it); if upstream code makes the
  baseline gate red and scope fixes can't green it by end of 20 Dec,
  that is a kill/pivot criterion, not a settings change.
- **Hourly scans during the run without touching agents**: the crew
  supervisor pushes the run branch hourly (automated git push using a
  least-privilege credential the user provisions — deploy key or fine-
  grained token in secure env, never in the repo), triggering CI +
  Sonar analysis. Gatekeeper polls results by SHA (§3.3D). Push times,
  analysis times, and commit times corroborate the run log's
  timestamps for judges.
- SonarQube also feeds **prioritisation** (Triager reads issues/
  coverage/complexity via API at queue-build time), so Sonar is in the
  loop, not just a badge. Vortex, if available, adds in-Tirion-turn
  Guide/Verify/Solve (§3.1).

---

## 5. Six-hour run operations

### 5.1 Supervisor/watchdog (no cron, no systemd-user on this VM)

- Crew runs as a detached process (`setsid`/`nohup`, optionally inside
  `tmux` for human inspection — inspection is read-only; typing into
  the session during the run counts as touching).
- **Supervisor** (Tirion-built, §1) spawns the worker, restarts it on
  crash with backoff (30 s → 5 min cap), writes a heartbeat file every
  60 s (timestamp, seq, current batch, MemAvailable), and enforces the
  RAM guard (§2.4) and hard stop (§5.3).
- **External watchdog**: a Muse scheduled job every ~15 min checks
  heartbeat freshness; if stale >5 min and no worker process exists, it
  restarts the supervisor from the ledger state and logs a
  `watchdog_restart` event. This is automated supervision — the product
  working as designed — not a human answering agents; it is logged
  transparently in the run log and disclosed in the morning report.
  The watchdog never edits code, answers prompts, or makes decisions.
- VM replacement: processes die, home persists. On restart (watchdog or
  human starting the supervisor *before* the run window — never mid-run
  by hand), state rebuilds from ledger + git in whatever directory the
  repo now lives; Omega checkpoints are used if valid, ignored if
  refused. Relative paths only in ledger events.

### 5.2 Hash-chained JSONL log

Each ledger line: `{seq, tsUtc, tsIst, type, batchId?, mutantIds?,
payload, prevHash, hash}` where `hash = sha256(prevHash +
canonicalJson(lineWithoutHash))`. Monotonic `seq`, wall-clock UTC+IST,
heartbeat summary events hourly (per-minute heartbeats stay in the
heartbeat file to avoid commit noise; gaps are visible either way).
Event types include: `run_started, queue_built, shard_triaged,
batch_claimed, tirion_started, tirion_finished, candidate_written,
verify_started, verify_verdict, batch_accepted, batch_refused,
sonar_poll, promoted, ram_pause, ram_resume, watchdog_restart,
resume_reconciled, budget_warning, run_finished`. No secrets, no full
prompts, no credential material in payloads; Tirion result files are
stored redacted in artifacts. Corroboration by design: commit times,
GitHub push times, SonarQube analysis times, provider usage records.
Honest failures and restarts stay in the log — a too-perfect log reads
as fabricated.

### 5.3 Pacing the queue to 6–9 hours of honest work

- The 6 hours must be *work*, not padding: no sleep-fillers. Supply =
  triaged survivor queue + overflow shard (second file set / second
  package, pre-triaged) + milestone verification (full-suite ×3,
  targeted Stryker shard re-runs) + hourly Sonar cycle + final fresh
  full mutation run.
- Sizing formula, calibrated at rehearsal (§5.4):
  `batches_needed = target_window / measured_batch_wall_time`, target
  window 7–8 h inside a 6–9 h envelope. Queue is priority-ordered;
  if the crew runs ahead, it pulls overflow; if behind, the
  low-priority tail is dropped and reported as untouched. Hard stop at
  9 h or budget cap, whichever first; the Reporter always runs on
  whatever completed.
- Cost caps: total night budget `BUDGET_USD` set by the user before
  the run (after rehearsal cost/hour is measured); enforced as
  min(provider hard cap, Omega spendBudget block, sum of Tirion
  per-turn caps). 429s get exponential backoff, logged; a rate-limit
  stall is reported as itself, never disguised.

### 5.4 Rehearsals (before the real run, all mandatory)

1. **Kill-9 rehearsal**: 1-hour dress run on a small shard; `kill -9`
   the worker mid-batch; restart; assert no terminal mutant re-queued,
   in-flight batch recovered from patch artifact or cleanly re-claimed,
   dirty worktree reconciled (§2.3).
2. **Copied-directory resume**: copy the repo to a new path (new inode),
   start the crew there, assert state rebuilds from ledger + git with
   Omega checkpoints absent/refused.
3. **Calibration**: measure one full batch end-to-end (Tirion turn +
   verification) for wall-time, cost, peak RSS; size the queue (§5.3)
   and set caps from the measurement. No measured batch = no
   commitment (breaker gate).
4. **Judge demo rehearsal**: `demo:plug` (§5.5) from a clean clone.

### 5.5 Judge one-command keyless pull-the-plug demo

```
npm ci && npm run demo:plug
```

Runs in <2 minutes, no accounts, no model key, no Tirion install, no
network beyond npm: Omega echo/scripted model + a stub worker that
writes a deterministic test, SIGKILL mid-batch, restart, assert from
the ledger that no finished unit repeated and the in-flight unit
resumed. README labels it honestly: this proves the ledger/checkpoint/
resume machinery; the real Tirion loop is env-gated
(`npm run nightshift` with credentials) and shown in the demo video.
Node ≥22.18 stated up front in README.

---

## 6. Morning report spec (bonus prize: Best Morning Report)

Generated by Reporter from the ledger to `runs/morning-report.md`,
edited by Muse for voice, every number traceable to a ledger event or
artifact. Structure:

1. **Headline**: "Coverage said 99%. Planted bugs caught: X% → Y%
   (frozen denominator, N mutants)." Target, baseline SHA, run window
   IST, unattended duration, watchdog restarts (count, honest).
2. **Before/after table**: mutation score (frozen + fresh), survivors
   killed / refused / needs-human / untouched, tests added, suite
   runtime before/after, SonarQube gate before/after with SHAs and
   link, cost (model spend, per killed mutant), wall-time.
3. **Mutant obituaries** (the fun, plain-English core; 8–12 best):
   "`>=` → `>` in `CronField.ts` survived: nobody tested the exact
   boundary value. Now somebody does. [test link]" Each obituary names
   the mutant, why it survived, and the test that killed it.
4. **Honest refusals**: batches/mutants the crew refused and why
   (snapshot-only assertion, diff out of scope, suite damage,
   permission fail, budget). Refusals are trust evidence — feature
   them.
5. **Suspected equivalents & needs-human**: list with the equivalence
   argument or open question per mutant; characterisation-test flags;
   any real-bug suspects with documented-semantics evidence.
6. **What went wrong**: crashes, RAM pauses, rate limits, flaky
   quarantines, Sonar red periods — with recovery actions. A report
   that admits failures beats one that only shows wins (official tip).
7. **Provenance & honesty**: target selection disclosure, incumbents
   conceded, AI tools list (§1.2), denominator definition, keyless-demo
   caveat, link to ledger + baseline report.
8. **For the upstream maintainers**: summary of added tests as a
   PR-ready diff description (we do not open upstream PRs during the
   hackathon without user approval).

Voice: short, honest, a little funny. No claim the ledger can't back.

---

## 7. Demo video ≤3 minutes — shot list

Must show: Tirion building, agents at work, pull-the-plug. Record
terminal sessions during the real build/run (asciinema-style capture or
screen recording); do not stage re-enactments and present them as the
run. Timestamps are edit targets:

| Time | Shot | Content |
|---|---|---|
| 0:00–0:15 | Hook | "cron-parser: 99% coverage, enforced upstream. We planted bugs in it all night. Its tests caught X%." Baseline numbers on screen. |
| 0:15–0:45 | Tirion building | Real `tirion --prompt` session scaffolding the crew (sped up), Vortex Verify rows if available; caption: "Tirion wrote the crew. Muse wrote the spec — listed in the README." |
| 0:45–1:30 | Agents at work | Omega crew log streaming: Triager classifying a shard, batch claimed, Tirion Hand turn, Verifier proof (pass real / fail mutant), commit + SonarQube gate green for the SHA. One obituary read aloud. |
| 1:30–2:15 | Pull-the-plug | Live `kill -9` mid-batch, restart, ledger shows resume with no repeated mutant; then the judge command `npm run demo:plug` for finalists. |
| 2:15–2:45 | Morning report | Headline before/after, obituaries, honest refusals/equivalents section, cost. |
| 2:45–3:00 | Close | Incumbents conceded in one line ("Stryker finds them; nobody was killing them overnight, gated, resumably"), repo + SonarQube links, "leave it running tonight." |

Mutation testing gets its ~30 s explanation inside the hook + agents
segment; no separate lecture. Captions burned in; no claim without an
on-screen artifact.

---

## 8. Schedule 19–23 Dec IST, gates, touchpoints, fallback

Go/no-go gates are feasibility.md's; this plan adds the pre-scan gate
(breaker/targets) and the calibration gate. **If a hard gate fails, we
stop or pivot — the window cannot absorb a restart.**

| When (IST) | Work | Gate / evidence | Owner |
|---|---|---|---|
| 19 Dec (today) | User approvals: pre-scan execution, model credential path + spend cap, registration, GitHub repo, SonarQube org/import | **EOD: model credential works in Tirion + Omega; accounts exist.** Else do not build | User + Muse |
| 20 Dec morning | Pre-scan cron-parser (targets.md sequence, RAM guardrails); culori only if cron kills | Suite <180 s, survivors ≥150, score ≤88% (55–80 ideal), equivalent-looking ≤40% of 20 sampled | Muse (on approval) |
| 20 Dec midday | Install Tirion CLI-only (inspect installer first), `tirion doctor`, one unattended headless edit+test in scratch repo | **Tirion headless proven** with `fail-on-ask` | Muse |
| 20 Dec | Omega spike: 2 agents, checkpoint kill/resume, one supervised `tirion --prompt` call; verify `[VERIFY]` items (spendBudget shape, permission syntax, Vortex availability, Stryker mutant filtering, Sonar event gate) | **Spike works** or simplify to durable runs + own supervisor | Tirion builds, Muse reviews |
| 20 Dec EOD | Repo scaffolded by Tirion (§9 prompt), target vendored, baseline mutation report frozen, CI + Sonar CI analysis live | **Quality gate green on main**, real code + coverage | Tirion + user (secrets) |
| 21 Dec | Crew v1 complete; calibration batch measured; rehearsals §5.4 (kill-9, copied-dir, demo:plug) | **Rehearsal passes**, cost/hour known, queue sized 6–9 h | Crew + Muse |
| 21 Dec 22:00 | **6-hour run starts** (ends ~04:00–07:00 22 Dec) | Worker detached, heartbeat + watchdog live, ledger pushing hourly | Crew (unattended) |
| 22 Dec | Morning report, demo video edit, feedback form draft, social drafts | ≤3-min video shows Tirion/agents/plug | Muse + user approval |
| 22 Dec 20:00 | Latest retry-run start (only if first run failed and retry ends by 02:00 23 Dec) | Else ship what we have | Decision: user + Muse |
| 23 Dec 18:00 | **Internal submission deadline** (official 23:59) | Repo, Sonar link, 6 h log, video, feedback (+ social posts before close) | User submits |

User touchpoints (nothing else needs the user):
1. **19 Dec**: approve pre-scan execution steps (named in prescan.md);
   provide model credential via secure flow + set spend cap; register
   on WeMakeDevs; create public GitHub repo; create SonarQube Cloud
   org + import repo. (~1 h, spread out.)
2. **20 Dec**: add `SONAR_TOKEN` (+ push credential) as repo secrets;
   confirm Vortex availability on the org if prompted. (~15 min.)
3. **21 Dec evening**: confirm run start + budget cap. (~5 min.)
4. **22 Dec**: approve morning report, demo video, feedback form,
   social posts. (~30 min.)
5. **23 Dec by 18:00 IST**: final submission click; star Omega (draw);
   post X/LinkedIn if chasing social bonus.

Parallel-load note: Emergent Video Fest also closes 23 Dec; Night Shift
touchpoints above are deliberately front-loaded to 19–20 Dec.

### Fallback pivot: Type Ratchet (same harness)

Trigger (any, decided by end of 20 Dec — after that, no pivot):
pre-scan kills cron-parser **and** culori (and chess.js if run);
Stryker at concurrency 1 OOMs/swap-thrashes; measured batch kills
<half its non-equivalent mutants; batch time/cost sizes the queue
outside 6–9 h within budget; baseline Sonar gate cannot go green;
kill-9 + copied-dir resume redoes finished work.

Pivot reuses everything except the sensor and acceptance proof: work
unit = one file's type debt (`any` count + strict errors, gate ≥200
total counted at baseline); Tirion types the file; acceptance = `tsc`
error count strictly decreases, no new `any`/`unknown`-cast/
`@ts-ignore`/`$TSFixMe` (counted, anti-gaming), suite green, SonarQube
gate bound to SHA; same ledger, state machine (file-keyed), supervisor,
pacing, morning report ("`any` 412 → 37"), demo shape. Known ceiling:
one-off migration, not a recurring chore; breaker ~74 vs Mutant ~80.
It is a fallback, not a parallel build.

---

## 9. First Tirion prompt (paste-ready)

Run in the empty repo folder, after the target import commit and with
this plan copied to `docs/spec.md`. Follows the official starter-prompt
shape (Omega packages, cookbook references, two+ agents, disk progress,
timestamped `runs/` log, README + `.env.example`, plan first, SonarQube
checks passing), specialised to this spec:

```text
Create a new Node.js project for an Omega agent team called Mutant Night
Crew. Install @future-agi/omega-core, @future-agi/omega-sdk and
@future-agi/omega-memory from npm at exact version 1.5.0 (never install
anything from the @omega scope). Use github.com/future-agi/omega as the
reference, especially examples/cookbook/39-crash-safe-workflow,
examples/cookbook/41-nightly-scheduled-agent,
examples/cookbook/45-triage-handoff-desk,
examples/cookbook/46-planner-solver-verifier-team and
examples/cookbook/52-supervise-cli-subagents.

Read docs/spec.md in this repo first; it is the full build plan and it
wins over any assumption. Build the crew it describes: Omega agents that
work together on killing surviving mutation-testing mutants overnight in
packages/target (Stryker is the sensor; you, Tirion, are the only code
author, invoked headlessly per batch by the crew). Roles: Foreman
(queue, pacing, per-mutant state machine), Triager (classifies survivors
killable / equivalent-suspected / needs-human, clusters and prioritises),
Tirion Hand (supervises `tirion --prompt` as a CLI worker), Verifier
(executable acceptance proof: new tests pass on real code, fail on each
mutant, suite green, SonarQube gate bound to the exact commit SHA), and
Reporter (morning report from the ledger).

Hard rules from the spec: append-only hash-chained JSONL ledger in runs/
plus git commits are the source of truth, Omega checkpoints are only an
accelerator, and a fresh process in a copied directory must rebuild state
from the ledger alone; idempotency keys per mutant and per batch; no
human-approval nodes anywhere in the overnight path; Omega spendBudget
in block mode; concurrency 1 everywhere and Node heap capped (this
machine has very little free RAM); frozen baseline mutant denominator,
no new Stryker ignores; no snapshot-only assertions.

Save agent progress to disk so a restarted process picks up from its
last saved step without redoing finished work, and write a timestamped
log of every step to the runs/ folder. Add a README with setup steps
(Node >= 22.18 up front), the judge command `npm ci && npm run
demo:plug` (keyless pull-the-plug demo: kill mid-batch, restart, assert
no finished unit repeated), and a .env.example file with names only.
Add GitHub Actions workflows for tests with coverage and CI-based
SonarQube analysis. Write unit tests for the crew (ledger, state
machine, verifier rules, resume reconstruction) with at least 80%
coverage of apps/crew.

Plan first, then build in small verified steps, and keep the SonarQube
checks passing. Do not edit packages/target/src or the upstream tests in
this scaffold step. When you finish, summarise what you built, what you
verified by running it, and anything in the spec you could not implement
as written.
```

Subsequent Tirion prompts (batch work orders, repair turns, Sonar-repair
batches) follow §3.1/§3.3 and are generated by the crew, not pasted by
hand.

---

## Appendix: open verifications (20 Dec spike checklist)

- Tirion permission-rule syntax for pre-approved edit/test actions under
  `fail-on-ask`; sandbox (bubblewrap/user-namespace) health via
  `tirion doctor` on this VM.
- Vortex availability on the user's free SonarQube Cloud org; headless
  token setup; result-file Vortex object shape.
- Omega 1.5.0 API shapes: `spendBudget` block mode, workflow checkpoint
  saver, supervised CLI worker env allowlist, Memory recall.
- Stryker 10: per-mutant filtering for proof B, or shard-rerun cost;
  static-mutant share at baseline (`ignoreStatic` decision, disclosed).
- Actual SonarQube event quality-gate conditions after import.
- Model provider hosts for `--allow-network`; credential path that
  works headlessly for 4 days without subscription-window stalls
  (metered API key with hard cap preferred).
