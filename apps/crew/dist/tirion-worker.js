import { spawn } from 'child_process';
const path = require('path');
import { promises as fs } from 'fs';
export class TirionHand {
    ledger;
    stateMachine;
    config;
    runDir;
    timeout;
    constructor(ledger, stateMachine, config, runDir) {
        this.ledger = ledger;
        this.stateMachine = stateMachine;
        this.config = config;
        this.runDir = runDir;
    }
    async invoke(batchId, workOrder) {
        const batch = this.stateMachine.getBatch(batchId);
        if (!batch) {
            throw new Error(`Batch ${batchId} not found`);
        }
        const tirionConfig = this.config.getTirion();
        const artifactsDir = path.join(this.runDir, 'artifacts');
        const workOrderFile = path.join(artifactsDir, `${batchId}.work-order.md`);
        const resultFile = path.join(artifactsDir, `${batchId}.tirion-result.json`);
        // Ensure artifacts directory exists
        await fs.mkdir(artifactsDir, { recursive: true });
        // Write work order
        await fs.writeFile(workOrderFile, workOrder);
        // Set up timeout
        const timeoutPromise = new Promise((_, reject) => {
            this.timeout = setTimeout(() => {
                reject(new Error(`Tirion invocation timed out after ${tirionConfig.timeout} seconds`));
            }, tirionConfig.timeout * 1000);
        });
        // Prepare Tirion environment
        const env = {
            PATH: '/usr/local/bin:/usr/bin:/bin',
            HOME: process.env.HOME || '/home/tirion',
            TIRION_HOME: process.env.TIRION_HOME || process.env.HOME,
            TZ: 'UTC',
        };
        // Add network allowlist
        if (tirionConfig.allowedNetworkHosts.length > 0) {
            env['ALLOW_NETWORK'] = tirionConfig.allowedNetworkHosts.join(',');
        }
        // Add Vortex environment if enabled
        if (this.config.getVortex().enabled) {
            Object.assign(env, {
                TIRION_VORTEX_TOKEN: process.env[this.config.getVortex().tokenEnvVar],
                TIRION_VORTEX_CLOUD: process.env[this.config.getVortex().cloudEnvVar],
                TIRION_VORTEX_ORGANIZATION: process.env[this.config.getVortex().organizationEnvVar],
                TIRION_VORTEX_PROJECT: process.env[this.config.getVortex().projectEnvVar],
            });
        }
        // Prepare Tirion command
        const targetDir = path.join(process.cwd(), 'packages/target');
        const tirionCmd = `$HOME/.local/bin/tirion -C "${targetDir}" \\
      --mode build \\
      --prompt - \\
      --format result-json \\
      --result-file "${resultFile}" \\
      --prompt-permission-mode ${tirionConfig.permissionMode} \\
      --timeout "${tirionConfig.timeout}" \\
      --max-model-requests "${tirionConfig.maxModelRequests}" \\
      < "${workOrderFile}"`;
        console.log(`Invoking Tirion for batch ${batchId}`);
        console.log(`Command: ${tirionCmd}`);
        try {
            // Execute Tirion command
            const result = await this.executeCommand(tirionCmd, env, tirionConfig.timeout);
            // Clear timeout
            clearTimeout(this.timeout);
            // Parse result
            const tirionResult = await this.parseResult(resultFile);
            // Log Tirion finish
            await this.ledger.writeEvent('tirion_finished', {
                batchId,
                exitCode: tirionResult.exitCode,
                classification: tirionResult.exit_classification,
                cost: tirionResult.cost,
                vortexVerdict: tirionResult.vortex,
            }, batch.mutantIds.join(','));
            return tirionResult;
        }
        catch (error) {
            // Clear timeout
            clearTimeout(this.timeout);
            // Log error
            await this.ledger.writeEvent('tirion_finished', {
                batchId,
                exitCode: -1,
                classification: 'error',
                error: error.message,
            }, batch.mutantIds.join(','));
            throw error;
        }
    }
    async executeCommand(command, env, timeout) {
        return new Promise((resolve, reject) => {
            const process = spawn('bash', ['-c', command], {
                env: { ...env, PATH: '/usr/local/bin:/usr/bin:/bin' },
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
                if (code === 0) {
                    resolve({ code, stdout, stderr });
                }
                else {
                    reject(new Error(`Command failed with exit code ${code}: ${stderr}`));
                }
            });
            process.on('error', (error) => {
                reject(error);
            });
            // Handle timeout
            const timeoutId = setTimeout(() => {
                if (typeof process.kill === 'function') {
                    process.kill('SIGTERM');
                }
                reject(new Error(`Command timed out after ${timeout} seconds`));
            }, timeout * 1000);
            // Unref the timeout to prevent blocking process exit
            if (timeoutId.unref) {
                timeoutId.unref();
            }
        });
    }
    async parseResult(resultFile) {
        try {
            const resultData = await fs.readFile(resultFile, 'utf-8');
            return JSON.parse(resultData);
        }
        catch (error) {
            const err = error;
            throw new Error(`Failed to parse Tirion result file: ${err.message}`);
        }
    }
    async validateResult(result, batchId) {
        const batch = this.stateMachine.getBatch(batchId);
        if (!batch) {
            return { valid: false, reason: `Batch ${batchId} not found` };
        }
        // Check exit code
        if (result.exitCode !== 0) {
            return { valid: false, reason: `Non-zero exit code: ${result.exitCode}` };
        }
        // Check approval bypass (should not happen with fail-on-ask)
        if (result.approval_bypass === true) {
            return { valid: false, reason: 'Approval bypass detected' };
        }
        // Check budget cap
        if (result.budget_cap === true) {
            return { valid: false, reason: 'Budget cap reached' };
        }
        // Check Vortex verdict if present
        if (result.vortex) {
            const { guide, verify, solve } = result.vortex;
            // Log Vortex verdict
            await this.ledger.writeEvent('vortex_verdict', {
                batchId,
                guide: guide.length,
                verify: verify.length,
                solve: solve.length,
            }, batch.mutantIds.join(','));
        }
        return { valid: true };
    }
    async cleanup(batchId) {
        // Clean up temporary files
        const artifactsDir = path.join(this.runDir, 'artifacts');
        const workOrderFile = path.join(artifactsDir, `${batchId}.work-order.md`);
        const resultFile = path.join(artifactsDir, `${batchId}.tirion-result.json`);
        try {
            await fs.unlink(workOrderFile);
            await fs.unlink(resultFile);
        }
        catch (error) {
            console.warn(`Failed to cleanup files for batch ${batchId}:`, error);
        }
    }
    // Method to check Tirion installation and permissions
    async checkTirionSetup() {
        const issues = [];
        try {
            // Check if Tirion is installed
            const { stdout } = await this.executeCommand('tirion --version', {}, 10);
            console.log(`Tirion version: ${stdout.trim()}`);
        }
        catch (error) {
            const err = error;
            issues.push(`Tirion not found: ${err.message}`);
        }
        // Check Tirion doctor
        try {
            const { stdout } = await this.executeCommand('tirion doctor', {}, 30);
            console.log(`Tirion doctor output: ${stdout}`);
            // Check for specific issues in doctor output
            if (stdout.includes('permission')) {
                issues.push('Permission issues detected in Tirion setup');
            }
        }
        catch (error) {
            const err = error;
            issues.push(`Tirion doctor failed: ${err.message}`);
        }
        // Check Vortex setup if enabled
        if (this.config.getVortex().enabled) {
            const vortexToken = process.env[this.config.getVortex().tokenEnvVar];
            if (!vortexToken) {
                issues.push(`Vortex token not found in environment variable ${this.config.getVortex().tokenEnvVar}`);
            }
            else {
                try {
                    const { stdout } = await this.executeCommand(`tirion vortex status`, { [this.config.getVortex().tokenEnvVar]: vortexToken }, 10);
                    console.log(`Vortex status: ${stdout}`);
                }
                catch (error) {
                    const err = error;
                    issues.push(`Vortex status check failed: ${err.message}`);
                }
            }
        }
        return {
            valid: issues.length === 0,
            issues,
        };
    }
}
