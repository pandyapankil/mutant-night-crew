import { generateMutantId } from './state-machine.js';
import path from 'path';
import { promises as fs } from 'fs';
export class Foreman {
    ledger;
    stateMachine;
    config;
    runDir;
    isRunning = false;
    currentBatch = null;
    constructor(ledger, stateMachine, config, runDir) {
        this.ledger = ledger;
        this.stateMachine = stateMachine;
        this.config = config;
        this.runDir = runDir;
    }
    async start() {
        if (this.isRunning) {
            console.log('Foreman is already running');
            return;
        }
        this.isRunning = true;
        console.log('Foreman started');
        // Build initial queue from discovered mutants
        await this.buildQueue();
        // Start processing loop
        this.processLoop().catch(error => {
            console.error('Error in processing loop:', error);
        });
    }
    async stop() {
        this.isRunning = false;
        console.log('Foreman stopped');
    }
    async buildQueue() {
        // This would read from baseline mutation report and populate the queue
        // For now, we'll create a mock queue
        console.log('Building mutant queue...');
        // Mock mutant data - in real implementation, this would come from Stryker baseline
        const mockMutants = [
            {
                file: 'src/CronField.ts',
                line: 45,
                column: 8,
                mutatorName: 'BinaryOperator',
                originalText: '>=',
                replacementText: '>',
            },
            {
                file: 'src/CronField.ts',
                line: 67,
                column: 12,
                mutatorName: 'LogicalOperator',
                originalText: '&&',
                replacementText: '||',
            },
        ];
        for (const mutant of mockMutants) {
            const mutantId = generateMutantId(this.config.getTarget().baselineSha, mutant.file, mutant.line, mutant.column, mutant.mutatorName, mutant.originalText, mutant.replacementText);
            // Initialize mutant
            this.stateMachine.initializeMutant(mutantId, mutant.file, mutant.line, mutant.column, mutant.mutatorName, mutant.originalText, mutant.replacementText);
            // Queue the mutant
            await this.stateMachine.transitionMutant(mutantId, 'queued');
        }
        await this.ledger.writeEvent('queue_built', {
            totalMutants: mockMutants.length,
        });
    }
    async processLoop() {
        while (this.isRunning) {
            try {
                // Check if we should pause due to budget or time
                if (await this.shouldPause()) {
                    console.log('Pausing processing due to budget or time constraints');
                    await new Promise(resolve => setTimeout(resolve, 60000)); // Wait 1 minute
                    continue;
                }
                // Get next batch from queue
                const batch = await this.getNextBatch();
                if (!batch) {
                    console.log('No more batches to process');
                    break;
                }
                // Process batch
                await this.processBatch(batch);
            }
            catch (error) {
                console.error('Error in processing loop:', error);
                await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds before retry
            }
        }
    }
    async getNextBatch() {
        // Get ready mutants (triaged and waiting)
        const readyMutants = this.stateMachine.getMutantsByState('ready');
        if (readyMutants.length === 0) {
            return null;
        }
        // Sort by priority (higher priority first)
        readyMutants.sort((a, b) => {
            const priorityA = a.triage?.priority || 0;
            const priorityB = b.triage?.priority || 0;
            return priorityB - priorityA;
        });
        // Take up to max batch size
        const batchSize = this.config.getRuntime().maxBatchSize;
        const batchMutants = readyMutants.slice(0, batchSize);
        // Generate batch ID
        const batchId = this.generateBatchId(batchMutants);
        // Create batch
        const batch = this.stateMachine.createBatch(batchId, batchMutants.map(m => m.mutantId), batchMutants[0].triage?.priority || 0, this.estimateBatchRuntime(batchMutants));
        // Transition mutants to claimed
        for (const mutant of batchMutants) {
            await this.stateMachine.transitionMutant(mutant.mutantId, 'claimed', batchId);
        }
        // Transition batch to claimed
        await this.stateMachine.transitionBatch(batchId, 'claimed');
        await this.ledger.writeEvent('batch_claimed', {
            batchId,
            mutantIds: batchMutants.map(m => m.mutantId),
            priority: batch.priority,
            estimatedRuntime: batch.estimatedRuntime,
        }, batchId, batchMutants.map(m => m.mutantId));
        return batch;
    }
    async processBatch(batch) {
        this.currentBatch = batch;
        console.log(`Processing batch ${batch.batchId} with ${batch.mutantIds.length} mutants`);
        try {
            // Transition batch to tirion_running
            await this.stateMachine.transitionBatch(batch.batchId, 'tirion_running');
            // Invoke Tirion Hand
            await this.invokeTirionHand(batch);
            // Process Tirion result
            await this.processTirionResult(batch);
        }
        catch (error) {
            console.error(`Error processing batch ${batch.batchId}:`, error);
            // Refuse batch on error
            await this.stateMachine.transitionBatch(batch.batchId, 'refused');
            await this.ledger.writeEvent('batch_refused', {
                batchId: batch.batchId,
                reason: `Processing error: ${error instanceof Error ? error.message : String(error)}`,
                classification: 'system_error',
            }, batch.batchId);
        }
    }
    async invokeTirionHand(batch) {
        const workOrder = this.generateWorkOrder(batch);
        const artifactsDir = path.join(this.runDir, 'artifacts');
        const workOrderFile = path.join(artifactsDir, `${batch.batchId}.work-order.md`);
        const resultFile = path.join(artifactsDir, `${batch.batchId}.tirion-result.json`);
        // Ensure artifacts directory exists
        await fs.mkdir(artifactsDir, { recursive: true });
        // Write work order
        await fs.writeFile(workOrderFile, workOrder);
        // Log Tirion start
        await this.ledger.writeEvent('tirion_started', {
            batchId: batch.batchId,
            workOrder: workOrderFile,
            timeout: this.config.getTirion().timeout,
            maxRequests: this.config.getTirion().maxModelRequests,
        }, batch.batchId);
        // Invoke Tirion
        const tirionCmd = `tirion -C "${process.cwd()}/packages/target" \\
      --mode build \\
      --prompt - \\
      --format result-json \\
      --result-file "${resultFile}" \\
      --prompt-permission-mode fail-on-ask \\
      --timeout "${this.config.getTirion().timeout}" \\
      --max-model-requests "${this.config.getTirion().maxModelRequests}" \\
      < "${workOrderFile}"`;
        console.log(`Executing: ${tirionCmd}`);
        // This would be implemented using actual Tirion invocation
        // For now, we'll simulate it
        await this.simulateTirionInvocation(batch, resultFile);
    }
    async simulateTirionInvocation(batch, resultFile) {
        // Simulate Tirion processing
        console.log('Simulating Tirion invocation...');
        await new Promise(resolve => setTimeout(resolve, 2000));
        // Generate mock result
        const mockResult = {
            exitCode: 0,
            exit_classification: 'success',
            approval_bypass: false,
            budget_cap: false,
            vortex: {
                guide: [],
                verify: [],
                solve: [],
            },
        };
        await fs.writeFile(resultFile, JSON.stringify(mockResult, null, 2));
    }
    async processTirionResult(batch) {
        const artifactsDir = path.join(this.runDir, 'artifacts');
        const resultFile = path.join(artifactsDir, `${batch.batchId}.tirion-result.json`);
        // Read Tirion result
        const resultData = await fs.readFile(resultFile, 'utf-8');
        const result = JSON.parse(resultData);
        // Log Tirion finish
        await this.ledger.writeEvent('tirion_finished', {
            batchId: batch.batchId,
            exitCode: result.exitCode,
            classification: result.exit_classification,
            cost: result.cost,
            vortexVerdict: result.vortex,
        }, batch.batchId);
        // Transition batch to candidate_written
        await this.stateMachine.transitionBatch(batch.batchId, 'candidate_written');
        // Store candidate patch (in real implementation, this would be the actual patch)
        const patchFile = path.join(artifactsDir, `${batch.batchId}.patch`);
        await fs.writeFile(patchFile, `// Mock patch for batch ${batch.batchId}`);
        // Log candidate written
        await this.ledger.writeEvent('candidate_written', {
            batchId: batch.batchId,
            candidatePatch: patchFile,
        }, batch.batchId);
        // Send for verification
        await this.verifyBatch(batch);
    }
    async verifyBatch(batch) {
        // Transition batch to verifying
        await this.stateMachine.transitionBatch(batch.batchId, 'verifying');
        // Log verification start
        await this.ledger.writeEvent('verify_started', {
            batchId: batch.batchId,
            candidatePatch: path.join(this.runDir, 'artifacts', `${batch.batchId}.patch`),
        }, batch.batchId);
        // Simulate verification
        console.log('Verifying batch...');
        await new Promise(resolve => setTimeout(resolve, 1000));
        // Mock verification results
        const verification = {
            proofA: true, // Tests pass on real code
            proofB: true, // Tests fail on mutants
            proofC: true, // Assertion quality rules met
            proofD: true, // SonarQube gate passed
        };
        // Log verification verdict
        await this.ledger.writeEvent('verify_verdict', {
            batchId: batch.batchId,
            verdict: 'accepted',
            ...verification,
        }, batch.batchId);
        // Transition batch to accepted
        await this.stateMachine.transitionBatch(batch.batchId, 'accepted');
        // Commit batch
        await this.commitBatch(batch);
    }
    async commitBatch(batch) {
        // Generate commit SHA (mock)
        const commitSha = `mock-commit-${batch.batchId}`;
        // Log promotion
        await this.ledger.writeEvent('batch_accepted', {
            batchId: batch.batchId,
            commitSha,
            mutantsKilled: batch.mutantIds,
            testsAdded: batch.mutantIds.length, // Mock: one test per mutant
        }, batch.batchId);
        // Log promotion to main
        await this.ledger.writeEvent('promoted', {
            commitSha,
            fromBranch: `nightshift/run-${new Date().toISOString().split('T')[0]}`,
            toBranch: 'main',
        });
    }
    generateBatchId(mutants) {
        const mutantIds = mutants.map(m => m.mutantId).sort((a, b) => a.localeCompare(b));
        const data = mutantIds.join('|');
        return Buffer.from(data).toString('base64').substring(0, 16);
    }
    generateWorkOrder(batch) {
        const mutants = batch.mutantIds.map((id) => this.stateMachine.getMutant(id)).filter(Boolean);
        return `# Work Order: Batch ${batch.batchId}

## Mutants to Kill

${mutants.map((mutant) => `
### ${mutant.mutantId}
- **File**: ${mutant.file}
- **Line**: ${mutant.line}
- **Mutator**: ${mutant.mutatorName}
- **Change**: "${mutant.originalText}" → "${mutant.replacementText}"
- **Context**:
  \`\`\`
  // Surrounding code context would be here
  \`\`\`
`).join('\n')}

## Assertion Rules
- Write exact-value or boundary assertions based on the target's semantics
- No snapshot-only assertions
- No expect(true) or implementation-detail assertions
- Only test files may be modified

## Refusal Option
If you cannot write a suitable test, refuse the batch with a clear explanation.

## Allowed Scope
- Files in packages/target/tests/
- No source code modifications unless flagged as source_fix
`;
    }
    estimateBatchRuntime(mutants) {
        // Mock estimation: 30 seconds per mutant
        return mutants.length * 30;
    }
    async shouldPause() {
        // Check if we've exceeded the run window
        const runTime = process.uptime();
        const maxRuntime = this.config.getRuntime().runWindowHours * 3600;
        if (runTime > maxRuntime) {
            return true;
        }
        // Check if we've exceeded the budget
        // This would be implemented by tracking actual costs
        return false;
    }
}
