import { spawn } from 'child_process';
import path from 'path';
export class SonarGate {
    ledger;
    config;
    runDir;
    cache = new Map();
    constructor(ledger, config, runDir) {
        this.ledger = ledger;
        this.config = config;
        this.runDir = runDir;
    }
    async pollGate(commitSha) {
        // Check cache first
        const cached = this.cache.get(commitSha);
        if (cached && Date.now() - cached.timestamp < cached.ttl) {
            console.log(`Using cached SonarQube status for ${commitSha}: ${cached.status}`);
            return {
                status: cached.status,
                timestamp: new Date(cached.timestamp).toISOString(),
                cached: true,
            };
        }
        try {
            // Get SonarQube token
            const token = process.env[this.config.getSonarqube().tokenEnvVar];
            if (!token) {
                throw new Error(`SonarQube token not found in environment variable ${this.config.getSonarqube().tokenEnvVar}`);
            }
            // Poll SonarQube API
            const status = await this.pollSonarApi(commitSha, token);
            // Cache the result
            this.cache.set(commitSha, {
                status,
                timestamp: Date.now(),
                ttl: 300000, // 5 minutes cache
            });
            // Log the poll
            await this.ledger.writeEvent('sonar_poll', {
                commitSha,
                status,
            });
            return {
                status: status,
                timestamp: new Date().toISOString(),
                cached: false,
            };
        }
        catch (error) {
            console.error(`Error polling SonarQube gate for ${commitSha}:`, error);
            // Log error
            await this.ledger.writeEvent('sonar_poll', {
                commitSha,
                status: 'ERROR',
                error: error.message,
            });
            return {
                status: 'ERROR',
                timestamp: new Date().toISOString(),
                cached: false,
            };
        }
    }
    async pollSonarApi(commitSha, token) {
        const sonarConfig = this.config.getSonarqube();
        const apiUrl = `https://sonarcloud.io/api/analysis/project?project=${sonarConfig.organization}/${sonarConfig.project}&commit=${commitSha}`;
        return new Promise((resolve, reject) => {
            const curlCommand = `curl -s -H "Authorization: Bearer ${token}" "${apiUrl}"`;
            const process = spawn('bash', ['-c', curlCommand], {
                timeout: 30000, // 30 seconds timeout
                stdio: ['pipe', 'pipe', 'pipe'],
                env: {
                    ...process.env,
                    PATH: '/usr/local/bin:/usr/bin:/bin',
                },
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
                if (code !== 0) {
                    reject(new Error(`SonarQube API request failed: ${stderr}`));
                    return;
                }
                try {
                    const response = JSON.parse(stdout);
                    if (response.analysis && response.analysis.status) {
                        resolve(response.analysis.status);
                    }
                    else {
                        // If no analysis found, status is NONE
                        resolve('NONE');
                    }
                }
                catch (error) {
                    reject(new Error(`Failed to parse SonarQube response: ${error.message}`));
                }
            });
            process.on('error', (error) => {
                reject(error);
            });
        });
    }
    async waitForGate(commitSha, maxAttempts = 60, interval = 60000) {
        console.log(`Waiting for SonarQube gate to pass for commit ${commitSha}...`);
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            console.log(`Attempt ${attempt}/${maxAttempts}`);
            try {
                const result = await this.pollGate(commitSha);
                if (result.status === 'GREEN') {
                    console.log(`SonarQube gate is GREEN for commit ${commitSha}`);
                    return true;
                }
                else if (result.status === 'ERROR') {
                    throw new Error('SonarQube API returned ERROR');
                }
                else {
                    console.log(`SonarQube gate status: ${result.status} (waiting...`);
                }
            }
            catch (error) {
                console.error(`Error checking SonarQube gate:`, error);
            }
            // Wait before next attempt
            if (attempt < maxAttempts) {
                await new Promise(resolve => setTimeout(resolve, interval));
            }
        }
        throw new Error(`SonarQube gate did not turn GREEN within ${maxAttempts} attempts`);
    }
    async getGateConditions() {
        const sonarConfig = this.config.getSonarqube();
        const token = process.env[sonarConfig.tokenEnvVar];
        if (!token) {
            throw new Error(`SonarQube token not found in environment variable ${sonarConfig.tokenEnvVar}`);
        }
        const apiUrl = `https://sonarcloud.io/api/qualitygates/list?project=${sonarConfig.organization}/${sonarConfig.project}`;
        return new Promise((resolve, reject) => {
            const curlCommand = `curl -s -H "Authorization: Bearer ${token}" "${apiUrl}"`;
            const process = spawn('bash', ['-c', curlCommand], {
                timeout: 30000,
                stdio: ['pipe', 'pipe', 'pipe'],
                env: {
                    ...process.env,
                    PATH: '/usr/local/bin:/usr/bin:/bin',
                },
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
                if (code !== 0) {
                    reject(new Error(`Failed to get gate conditions: ${stderr}`));
                    return;
                }
                try {
                    const response = JSON.parse(stdout);
                    resolve(response);
                }
                catch (error) {
                    reject(new Error(`Failed to parse gate conditions response: ${error.message}`));
                }
            });
            process.on('error', (error) => {
                reject(error);
            });
        });
    }
    async isGateGreen(commitSha) {
        try {
            const result = await this.pollGate(commitSha);
            return result.status === 'GREEN';
        }
        catch (error) {
            console.error(`Error checking if gate is green:`, error);
            return false;
        }
    }
    async promoteToMain(commitSha) {
        console.log(`Promoting commit ${commitSha} to main branch`);
        const targetDir = path.join(process.cwd(), 'packages/target');
        try {
            // Checkout main branch
            await this.executeCommand(`cd ${targetDir} && git checkout main`, 30);
            // Merge the commit
            await this.executeCommand(`cd ${targetDir} && git merge --ff-only ${commitSha}`, 60);
            // Push to remote
            await this.executeCommand(`cd ${targetDir} && git push origin main`, 60);
            // Log promotion
            await this.ledger.writeEvent('promoted', {
                commitSha,
                fromBranch: `nightshift/run-${new Date().toISOString().split('T')[0]}`,
                toBranch: 'main',
            });
            console.log(`Successfully promoted ${commitSha} to main`);
        }
        catch (error) {
            console.error(`Failed to promote commit ${commitSha} to main:`, error);
            throw error;
        }
    }
    async executeCommand(command, timeout = 30) {
        return new Promise((resolve, reject) => {
            const process = spawn('bash', ['-c', command], {
                timeout: timeout * 1000,
                stdio: ['pipe', 'pipe', 'pipe'],
                env: {
                    ...process.env,
                    PATH: '/usr/local/bin:/usr/bin:/bin',
                },
            });
            let stderr = '';
            process.stderr.on('data', (data) => {
                stderr += data.toString();
            });
            process.on('close', (code) => {
                if (code === 0) {
                    resolve();
                }
                else {
                    reject(new Error(`Command failed with exit code ${code}: ${stderr}`));
                }
            });
            process.on('error', (error) => {
                reject(error);
            });
        });
    }
    clearCache() {
        this.cache.clear();
        console.log('SonarQube cache cleared');
    }
    getCacheStatus() {
        return new Map(this.cache);
    }
}
