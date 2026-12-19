import { spawn } from 'child_process';
import path from 'path';
import { promises as fs } from 'fs';
export class Verifier {
    ledger;
    stateMachine;
    config;
    runDir;
    constructor(ledger, stateMachine, config, runDir) {
        this.ledger = ledger;
        this.stateMachine = stateMachine;
        this.config = config;
        this.runDir = runDir;
    }
    async verifyBatch(batchId, candidatePatch) {
        const batch = this.stateMachine.getBatch(batchId);
        if (!batch) {
            throw new Error(`Batch ${batchId} not found`);
        }
        console.log(`Verifying batch ${batchId}`);
        // Transition batch to verifying
        await this.stateMachine.transitionBatch(batchId, 'verifying');
        // Log verification start
        await this.ledger.writeEvent('verify_started', {
            batchId,
            candidatePatch,
        }, batchId, batch.mutantIds);
        try {
            // Run all four proofs
            const proofA = await this.proofA(batch); // Passes on real code
            const proofB = await this.proofB(batch); // Fails on mutants
            const proofC = await this.proofC(batch, candidatePatch); // Assertion quality rules
            const proofD = await this.proofD(batch); // SonarQube gate
            let verdict = 'accepted';
            let reason;
            // Determine verdict based on proofs
            if (!proofA || !proofB || !proofC || !proofD) {
                verdict = 'rejected';
                reason = `Proof failed: A=${proofA}, B=${proofB}, C=${proofC}, D=${proofD}`;
            }
            // Check for specific refusal conditions
            if (await this.checkRefusalConditions(batch, candidatePatch)) {
                verdict = 'refused';
                reason = 'Refusal conditions met';
            }
            // Log verification verdict
            await this.ledger.writeEvent('verify_verdict', {
                batchId,
                verdict,
                proofA,
                proofB,
                proofC,
                proofD,
                reason,
            }, batchId, batch.mutantIds);
            // Transition batch based on verdict
            if (verdict === 'accepted') {
                await this.stateMachine.transitionBatch(batchId, 'accepted');
                await this.commitBatch(batch);
            }
            else {
                await this.stateMachine.transitionBatch(batchId, verdict);
            }
            return {
                verdict,
                proofA,
                proofB,
                proofC,
                proofD,
                reason,
            };
        }
        catch (error) {
            console.error(`Verification failed for batch ${batchId}:`, error);
            // Log verification error
            await this.ledger.writeEvent('verify_verdict', {
                batchId,
                verdict: 'refused',
                proofA: false,
                proofB: false,
                proofC: false,
                proofD: false,
                reason: error.message,
            }, batchId, batch.mutantIds);
            // Transition batch to refused
            await this.stateMachine.transitionBatch(batchId, 'refused');
            return {
                verdict: 'refused',
                proofA: false,
                proofB: false,
                proofC: false,
                proofD: false,
                reason: error.message,
            };
        }
    }
    async proofA(batch) {
        // Proof A: Passes on real code
        console.log('Running proof A: new tests pass on real code');
        try {
            // Run the new tests against unmutated code
            const testCommand = this.config.getTarget().testCommand;
            const targetDir = path.join(process.cwd(), 'packages/target');
            // Run tests 3 times to prevent flakiness
            for (let i = 1; i <= 3; i++) {
                console.log(`Proof A - Run ${i}/3`);
                const { stdout, stderr, exitCode } = await this.executeCommand(`cd ${targetDir} && ${testCommand}`, {}, 300 // 5 minute timeout
                );
                if (exitCode !== 0) {
                    console.error(`Proof A failed on run ${i}:`, stderr);
                    return false;
                }
            }
            return true;
        }
        catch (error) {
            console.error('Proof A failed:', error);
            return false;
        }
    }
    async proofB(batch) {
        // Proof B: Fails on each mutant
        console.log('Running proof B: new tests fail on each mutant');
        try {
            const targetDir = path.join(process.cwd(), 'packages/target');
            // For each mutant in the batch, verify the test fails
            for (const mutantId of batch.mutantIds) {
                const mutant = this.stateMachine.getMutant(mutantId);
                if (!mutant) {
                    console.error(`Mutant ${mutantId} not found`);
                    return false;
                }
                // Apply the mutant and run tests
                const mutantResult = await this.verifyMutantFailure(mutant);
                if (!mutantResult.passed) {
                    console.error(`Proof B failed for mutant ${mutantId}: ${mutantResult.reason}`);
                    return false;
                }
            }
            return true;
        }
        catch (error) {
            console.error('Proof B failed:', error);
            return false;
        }
    }
    async verifyMutantFailure(mutant) {
        try {
            const targetDir = path.join(process.cwd(), 'packages/target');
            const tempDir = path.join(this.runDir, 'temp', `mutant-${mutant.mutantId}`);
            // Create temporary directory for mutant testing
            await fs.mkdir(tempDir, { recursive: true });
            // Copy source files
            await this.copyDirectory(path.join(targetDir, 'src'), path.join(tempDir, 'src'));
            // Apply mutant (mock implementation)
            const mutantFile = path.join(tempDir, 'src', mutant.file);
            const content = await fs.readFile(mutantFile, 'utf-8');
            const mutatedContent = content.replace(new RegExp(this.escapeRegExp(mutant.originalText)), mutant.replacementText);
            await fs.writeFile(mutantFile, mutatedContent);
            // Run tests against mutated code
            const testCommand = this.config.getTarget().testCommand;
            const { stdout, stderr, exitCode } = await this.executeCommand(`cd ${tempDir} && ${testCommand}`, {}, 60 // 1 minute timeout per mutant
            );
            // Cleanup
            await fs.rm(tempDir, { recursive: true, force: true });
            // Test should fail (non-zero exit code)
            if (exitCode === 0) {
                return {
                    passed: false,
                    reason: 'Test passed on mutant (should have failed)',
                };
            }
            return { passed: true };
        }
        catch (error) {
            return {
                passed: false,
                reason: `Error verifying mutant failure: ${error.message}`,
            };
        }
    }
    async proofC(batch, candidatePatch) {
        // Proof C: Assertion quality rules
        console.log('Running proof C: assertion quality rules');
        try {
            // Check diff scope
            const diffScopeOk = await this.checkDiffScope(candidatePatch);
            if (!diffScopeOk) {
                console.error('Proof C failed: diff scope check failed');
                return false;
            }
            // Check for snapshot-only assertions
            const snapshotFree = await this.checkSnapshotAssertions(candidatePatch);
            if (!snapshotFree) {
                console.error('Proof C failed: snapshot-only assertions found');
                return false;
            }
            // Check for implementation-detail assertions
            const semanticAssertions = await this.checkSemanticAssertions(candidatePatch);
            if (!semanticAssertions) {
                console.error('Proof C failed: implementation-detail assertions found');
                return false;
            }
            return true;
        }
        catch (error) {
            console.error('Proof C failed:', error);
            return false;
        }
    }
    async proofD(batch) {
        // Proof D: SonarQube gate bound to SHA
        console.log('Running proof D: SonarQube quality gate');
        try {
            const commitSha = await this.getCurrentCommitSha();
            const gateStatus = await this.pollSonarGate(commitSha);
            if (gateStatus !== 'GREEN') {
                console.error(`Proof D failed: SonarQube gate is ${gateStatus}`);
                return false;
            }
            return true;
        }
        catch (error) {
            console.error('Proof D failed:', error);
            return false;
        }
    }
    async checkRefusalConditions(batch, candidatePatch) {
        // Check for specific refusal conditions
        try {
            // Check suite damage
            const suiteRuntime = await this.measureSuiteRuntime();
            const baselineRuntime = this.getBaselineSuiteRuntime();
            if (suiteRuntime > baselineRuntime * 1.25) {
                console.error('Suite damage detected');
                return true;
            }
            // Check for any unauthorized changes
            const diffOk = await this.checkDiffScope(candidatePatch);
            if (!diffOk) {
                console.error('Unauthorized changes detected');
                return true;
            }
            return false;
        }
        catch (error) {
            console.error('Error checking refusal conditions:', error);
            return true; // Fail safe
        }
    }
    async commitBatch(batch) {
        // Commit the batch changes
        const targetDir = path.join(process.cwd(), 'packages/target');
        const commitMessage = `Mutant-Batch: ${batch.batchId}\nMutants-Killed: ${batch.mutantIds.join(',')}`;
        await this.executeCommand(`cd ${targetDir} && git add . && git commit -m "${commitMessage}"`, {}, 60);
        // Get commit SHA
        const { stdout } = await this.executeCommand(`cd ${targetDir} && git rev-parse HEAD`, {}, 10);
        const commitSha = stdout.trim();
        // Log promotion
        await this.ledger.writeEvent('batch_accepted', {
            batchId: batch.batchId,
            commitSha,
            mutantsKilled: batch.mutantIds,
            testsAdded: batch.mutantIds.length,
        }, batch.mutantIds);
        // Log promotion to main
        await this.ledger.writeEvent('promoted', {
            commitSha,
            fromBranch: `nightshift/run-${new Date().toISOString().split('T')[0]}`,
            toBranch: 'main',
        });
    }
    async checkDiffScope(candidatePatch) {
        // Check that only allowed files were changed
        try {
            const targetDir = path.join(process.cwd(), 'packages/target');
            const { stdout } = await this.executeCommand(`cd ${targetDir} && git diff --name-only`, {}, 10);
            const changedFiles = stdout.trim().split('\n').filter(Boolean);
            // Check if all changed files are in allowed directories
            const allowedDirs = ['tests'];
            const allAllowed = changedFiles.every((file) => allowedDirs.some(dir => file.startsWith(dir)));
            return allAllowed;
        }
        catch (error) {
            console.error('Error checking diff scope:', error);
            return false;
        }
    }
    async checkSnapshotAssertions(candidatePatch) {
        // Check for snapshot-only assertions in the candidate patch
        try {
            // This would parse the patch file and check for snapshot assertions
            // For now, return true (mock implementation)
            return true;
        }
        catch (error) {
            console.error('Error checking snapshot assertions:', error);
            return false;
        }
    }
    async checkSemanticAssertions(candidatePatch) {
        // Check for semantic assertions in the candidate patch
        try {
            // This would parse the patch file and check for semantic assertions
            // For now, return true (mock implementation)
            return true;
        }
        catch (error) {
            console.error('Error checking semantic assertions:', error);
            return false;
        }
    }
    async measureSuiteRuntime() {
        const targetDir = path.join(process.cwd(), 'packages/target');
        const startTime = Date.now();
        await this.executeCommand(`cd ${targetDir} && ${this.config.getTarget().testCommand}`, {}, 300 // 5 minute timeout
        );
        return Date.now() - startTime;
    }
    getBaselineSuiteRuntime() {
        // This would read from baseline metrics
        return 60000; // 1 minute baseline (mock)
    }
    async getCurrentCommitSha() {
        const targetDir = path.join(process.cwd(), 'packages/target');
        const { stdout } = await this.executeCommand(`cd ${targetDir} && git rev-parse HEAD`, {}, 10);
        return stdout.trim();
    }
    async pollSonarGate(commitSha) {
        // Mock implementation - in real system, this would call SonarQube API
        console.log(`Polling SonarQube gate for commit ${commitSha}`);
        // Simulate API call
        await new Promise(resolve => setTimeout(resolve, 2000));
        // Return mock status
        return 'GREEN';
    }
    async executeCommand(command, env, timeout) {
        return new Promise((resolve, reject) => {
            const process = spawn('bash', ['-c', command], {
                env: {
                    ...env,
                    PATH: '/usr/local/bin:/usr/bin:/bin',
                },
                timeout: timeout * 1000,
                stdio: ['pipe', 'pipe', 'pipe'],
            });
            let stdout = '';
            let stderr = '';
            process.stdout.on('data', (data) => {
                stdout += data.toString();
            });
            process.stderr.on('data', (data) => {
                stderr += data.toString();
            });
            process.on('close', (code) => {
                resolve({ code, stdout, stderr });
            });
            process.on('error', (error) => {
                reject(error);
            });
            // Handle timeout
            setTimeout(() => {
                process.kill('SIGTERM');
                reject(new Error(`Command timed out after ${timeout} seconds`));
            }, timeout * 1000);
        });
    }
    async copyDirectory(src, dest) {
        await fs.mkdir(dest, { recursive: true });
        const entries = await fs.readdir(src, { withFileTypes: true });
        for (const entry of entries) {
            const srcPath = path.join(src, entry.name);
            const destPath = path.join(dest, entry.name);
            if (entry.isDirectory()) {
                await this.copyDirectory(srcPath, destPath);
            }
            else {
                await fs.copyFile(srcPath, destPath);
            }
        }
    }
    escapeRegExp(string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
}
