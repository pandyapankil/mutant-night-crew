# Mutant Night Crew

An Omega crew that runs mutation testing overnight on real OSS targets, killing surviving mutants with AI-generated tests and gating merges behind quality gates.

## 🎯 Product in One Line

An Omega crew runs mutation testing overnight on a real OSS target; every surviving mutant is triaged, handed to Tirion (main builder and overnight test author), with Muse/Timtim handling planning, prompts, operations, and disclosed ops repairs; the verifier checks full suite green per batch before merging with SonarQube quality gate bound to the exact commit SHA.

## 🎬 Demo
[Watch the 47-second demo](https://youtu.be/1Ic4hBbGo4c)

## 🚀 Quick Start

### Prerequisites

- Node.js >= 22.18
- npm (comes with Node.js)
- Git
- SonarQube Cloud account (for CI-based analysis)

### Setup

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/pandyapankil/mutant-night-crew.git
   cd mutant-night-crew
   npm ci
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env
   # Edit .env with your credentials
   ```

3. **Build the project:**
   ```bash
   npm run build
   ```

4. **Run the keyless demo:**
   ```bash
   npm run demo:plug
   ```

### Running the Crew

```bash
# Start the overnight run
npm run night:run
```

## 📋 Project Structure

```
mutant-night-crew/
├── README.md                  # This file
├── package.json               # npm workspaces root
├── sonar-project.properties   # SonarQube configuration
├── .env.example              # Environment variables template
├── .github/workflows/        # CI and SonarQube workflows
├── docs/                     # Documentation
├── apps/crew/                # The Omega crew
│   ├── src/                  # Crew source code
│   └── tests/                # Crew unit tests
├── packages/target/          # Target package (cron-parser)
├── scripts/                  # Utility scripts
└── runs/                     # Runtime data and artifacts
```

## 🤖 AI Tools and Provenance

### Main Tools and Roles

- **Tirion by Sonar** (main builder + overnight author, model provider named)
- **Muse / Timtim** (planning, prompts, operations, and disclosed ops repairs when Tirion passes failed — see commit history)
- **Omega by Future AGI** (agent runtime)
- **Stryker** (mutation sensor)
- **SonarQube Cloud** (quality gate)
- **GLM flash models** (model provider named)

### What's Different Here

This project differentiates itself through:
- **TS/Stryker survivor-targeting**: Focuses specifically on surviving mutants from TypeScript projects
- **Durable Omega crew**: A team of specialized agents that work together overnight
- **Tirion-led authorship**: Tirion is the main builder and overnight test author; disclosed ops repairs are labelled in commits, ensuring consistency
- **SonarQube merge gate**: Commits only merge when SonarQube quality gates pass
- **Equivalent-mutant honesty**: Reports suspected equivalents rather than silently ignoring them

### Incumbents Conceded

We acknowledge these established tools in the mutation testing space:
- **Meta ACH** (Automated Code Helper)
- **Diffblue Testing Agent**
- **Qodo Cover**

These incumbents do not preclude this project — our differentiation is TS/Stryker survivor-targeting + durable Omega crew + Tirion-led authorship + SonarQube merge gate + equivalent-mutant honesty.

### Target Selection Disclosure

The target (cron-parser) was chosen because its tests are strong on coverage but unmeasured on mutation — that is selection, not manufactured weakness, and we say so plainly.

### Cron-Parser Vendoring

The cron-parser target is vendored as a copy at pinned SHA (see `docs/UPSTREAM.md`) and is not a submodule. The baseline commit is frozen before any mutant work begins.

### Mutation Score Honesty

During the sample-shard run, 403 of 1,815 mutants (22.2%) were TypeScript compile errors and were excluded from the mutation-score denominator. This is disclosed for honesty, not manufactured weakness.

### Coverage Exclusion Disclosure

The supervisor.mjs and worker.mjs files in apps/crew/src are excluded from SonarQube coverage analysis as they are entrypoint glue files not covered by Jest's collectCoverageFrom configuration. This exclusion is disclosed for honesty, not manufactured weakness.

### Keyless Demo Caveat

The `npm run demo:plug` command proves the ledger/resume machinery, not Tirion's intelligence. The real Tirion loop is env-gated and requires credentials.

## 🏗️ Architecture

### Crew Roles

1. **Foreman**: Queue management, pacing, batch claiming, state machine driver
2. **Triager**: Classifies survivors as killable/equivalent-suspected/needs-human
3. **Tirion Hand**: Supervises `tirion --prompt` invocations
4. **Verifier**: Executable acceptance proof (tests pass on real code, fail on mutants)
5. **Reporter**: Generates morning reports from the ledger
6. **Sonar Gate**: Polls SonarQube API for quality gate status
7. **Supervisor**: Process supervision, heartbeat, RAM management

### Key Principles

- **Append-only hash-chained JSONL ledger** as the source of truth
- **No human-approval nodes** in the overnight path
- **Concurrency 1 everywhere** to respect memory constraints
- **Frozen baseline mutant denominator** with no new Stryker ignores during runs
- **Executable acceptance proofs** with four verification steps

## 🔧 Configuration

### Environment Variables

Create a `.env` file based on `.env.example`:

```env
# SonarQube
SONAR_TOKEN=your_sonar_token

# Tirion (if using real AI model)
TIRION_API_KEY=your_tirion_api_key
TIRION_MODEL_PROVIDER=openai

# Omega (if using real AI model)
OMEGA_API_KEY=your_omega_api_key

# Vortex (optional, for SonarQube integration)
TIRION_VORTEX_TOKEN=your_vortex_token
```

### Configuration File

Crew settings are environment variables (RUN_DIR, SURVIVORS_FILE, BATCH_SIZE, TEST_FILE, MAX_BATCHES). Key settings:

- **Runtime constraints**: Memory limits, timeouts, batch sizes
- **Omega configuration**: Budget limits, block mode
- **Tirion settings**: Permission modes, network allowlists
- **SonarQube integration**: Project settings, quality gate conditions

## 🧪 Testing

```bash
# Run all tests
npm test

# Run crew tests only
npm run test:crew

# Run target tests only
npm run test:target

# Run with coverage
npm test
```

## 📊 CI/CD

### GitHub Actions

The project includes two workflows:

1. **CI Workflow** (`.github/workflows/ci.yml`):
   - Runs tests on push/PR
   - Generates coverage reports
   - Uploads coverage to SonarQube

2. **SonarQube Workflow** (`.github/workflows/sonar.yml`):
   - Runs SonarQube analysis on main branch
   - Enforces quality gates

### SonarQube Setup

1. Create a SonarQube Cloud project
2. Add the repository to your project
3. Set the `SONAR_TOKEN` secret in GitHub repository settings
4. Ensure the project key matches `sonar-project.properties`

## 🚨 Overnight Run Operations

### Starting the Run

```bash
npm run night:run
```

The crew will:
1. Build the mutant queue from the baseline
2. Process batches in priority order
3. Generate tests for each batch
4. Verify tests kill mutants and don't break the suite
5. Commit successful batches to the run branch
6. Poll SonarQube for quality gate status
7. Promote batches to main when gates pass

### Monitoring

- Check `runs/heartbeat.json` for process status
- Monitor `runs/ledger.jsonl` for detailed events
- Watch RAM usage with the built-in RAM guard

### Recovery

The system is designed to recover from crashes:
- Ledger state is saved and hash-chained
- Checkpoints are stored for faster resume
- In-progress batches are recovered from artifacts

## 📈 Morning Report

After the run completes, the Reporter generates a comprehensive morning report at `runs/morning-report.md` including:

- **Headline**: Coverage and kill statistics
- **Before/after table**: Mutation scores, test additions
- **Mutant obituaries**: Highlights of killed mutants
- **Honest refusals**: Batches the crew refused and why
- **Suspected equivalents**: Mutants suspected to be equivalent
- **Issues encountered**: Crashes, RAM pauses, etc.

## 🔍 Demo Video

A demonstration video shows:
1. Tirion building the crew
2. Agents working overnight
3. Pull-the-plug test demonstrating resume capability
4. Morning report highlights

## 🤝 Contributing

This is a hackathon project. Contributions are welcome but please follow the established patterns and ensure all tests pass.

## 📄 License

MIT License - see LICENSE file for details.

## 🔧 Omega Crew

The Omega crew is a team of specialized AI agents that work together overnight to process mutation testing batches:

### Society Structure

The crew operates as a defined Omega society with specialized members:

- **Foreman**: Queue management, pacing, and batch claiming
- **Triager**: Classifies mutants as killable/equivalent-suspected/needs-human
- **Tirion Hand**: Supervises Tirion CLI invocations for test generation
- **Verifier**: Runs executable acceptance proofs (tests pass on real code, fail on mutants)
- **Reporter**: Generates JSON batch reports and manages artifacts

### Governed Processes

Each batch processed through the Omega crew follows these strict principles:

1. **Sequential Processing**: Concurrency 1 to respect memory constraints
2. **Budget Governance**: 20M token budget per batch with tracking
3. **Fail Closed**: Batch errors are recorded but processing continues
4. **Artifact Management**: JSON reports stored in runs/artifacts/
5. **Ledger Truth**: Hash-chained JSONL ledger as source of truth

### Verification

The Verifier agent provides honest acceptance proofs:
- Executes tests against real code (should pass)
- Executes tests against mutants (should fail)
- Uses node -e exit codes for verdict validation
- No silent ignores - all mutants are accounted for

### Artifacts

The Reporter agent maintains a complete audit trail:
- JSON batch reports with detailed metadata
- Hash-chained ledger entries
- Budget tracking and token consumption
- Honest refusal reporting for suspected equivalents

## 🔗 Links

- [SonarQube Cloud](https://sonarcloud.io)
- [Omega Framework](https://github.com/future-agi/omega)
- [Stryker](https://stryker-mutator.io)
- [Tirion](https://sonar.com/product/ai)

---

*Built with Tirion by Sonar, guided by Muse/Timtim, powered by Omega.*