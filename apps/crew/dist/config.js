import { z } from 'zod';
import path from 'path';
import { promises as fs } from 'fs';
// Target configuration schema
const targetConfigSchema = z.object({
    name: z.string(),
    version: z.string(),
    repoUrl: z.string(),
    baselineSha: z.string(),
    importDate: z.string(),
    license: z.string(),
    testCommand: z.string(),
    typeCheckCommand: z.string(),
    buildCommand: z.string(),
    sourceDir: z.string(),
    testDir: z.string(),
    coverageDir: z.string(),
});
// Crew configuration schema
const crewConfigSchema = z.object({
    target: targetConfigSchema,
    omega: z.object({
        maxTurns: z.number(),
        spendBudget: z.number(),
        blockMode: z.boolean(),
    }),
    tirion: z.object({
        timeout: z.number(),
        maxModelRequests: z.number(),
        sessionCostCapUsd: z.number(),
        permissionMode: z.enum(['fail-on-ask', 'auto-approve-ask']),
        allowedNetworkHosts: z.array(z.string()),
        envAllowlist: z.array(z.string()),
    }),
    runtime: z.object({
        concurrency: z.number(),
        maxOldSpaceSize: z.number(),
        ramThreshold: z.number(),
        maxBatchSize: z.number(),
        maxRetries: z.number(),
        runWindowHours: z.number(),
        budgetCapUsd: z.number(),
    }),
    sonarqube: z.object({
        organization: z.string(),
        project: z.string(),
        tokenEnvVar: z.string(),
        qualityGateConditions: z.record(z.string(), z.unknown()),
    }),
    vortex: z.object({
        enabled: z.boolean(),
        tokenEnvVar: z.string(),
        cloudEnvVar: z.string(),
        organizationEnvVar: z.string(),
        projectEnvVar: z.string(),
    }),
});
export class Config {
    config;
    configPath;
    constructor(configPath = './config.json') {
        this.configPath = configPath;
    }
    async load() {
        try {
            const configData = await fs.readFile(this.configPath, 'utf-8');
            const config = JSON.parse(configData);
            this.config = crewConfigSchema.parse(config);
            return this.config;
        }
        catch (error) {
            throw new Error(`Failed to load config: ${error}`);
        }
    }
    async createDefault() {
        const defaultConfig = {
            target: {
                name: 'cron-parser',
                version: '1.0.0',
                repoUrl: 'https://github.com/hanford/cron-parser',
                baselineSha: 'pending',
                importDate: new Date().toISOString(),
                license: 'MIT',
                testCommand: 'npm test',
                typeCheckCommand: 'tsc --noEmit',
                buildCommand: 'npm run build',
                sourceDir: 'src',
                testDir: 'tests',
                coverageDir: 'coverage',
            },
            omega: {
                maxTurns: 100,
                spendBudget: 100,
                blockMode: true,
            },
            tirion: {
                timeout: 300,
                maxModelRequests: 50,
                sessionCostCapUsd: 10,
                permissionMode: 'fail-on-ask',
                allowedNetworkHosts: ['api.openai.com'],
                envAllowlist: ['PATH', 'HOME', 'TIRION_HOME', 'TZ'],
            },
            runtime: {
                concurrency: 1,
                maxOldSpaceSize: 512,
                ramThreshold: 150,
                maxBatchSize: 5,
                maxRetries: 2,
                runWindowHours: 8,
                budgetCapUsd: 100,
            },
            sonarqube: {
                organization: 'your-org',
                project: 'mutant-night-crew',
                tokenEnvVar: 'SONAR_TOKEN',
                qualityGateConditions: {},
            },
            vortex: {
                enabled: false,
                tokenEnvVar: 'TIRION_VORTEX_TOKEN',
                cloudEnvVar: 'TIRION_VORTEX_CLOUD',
                organizationEnvVar: 'TIRION_VORTEX_ORGANIZATION',
                projectEnvVar: 'TIRION_VORTEX_PROJECT',
            },
        };
        this.config = defaultConfig;
        await this.save();
        return defaultConfig;
    }
    async save() {
        const dir = path.dirname(this.configPath);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(this.configPath, JSON.stringify(this.config, null, 2));
    }
    get() {
        return this.config;
    }
    getTarget() {
        return this.config.target;
    }
    getOmega() {
        return this.config.omega;
    }
    getTirion() {
        return this.config.tirion;
    }
    getRuntime() {
        return this.config.runtime;
    }
    getSonarqube() {
        return this.config.sonarqube;
    }
    getVortex() {
        return this.config.vortex;
    }
    validate() {
        const errors = [];
        try {
            crewConfigSchema.parse(this.config);
        }
        catch (error) {
            if (error instanceof z.ZodError) {
                errors.push(...error.issues.map((e) => `${e.path.join('.')}: ${e.message}`));
            }
        }
        // Additional validation
        if (this.config.runtime.concurrency !== 1) {
            errors.push('Concurrency must be 1');
        }
        if (this.config.runtime.maxOldSpaceSize > 512) {
            errors.push('maxOldSpaceSize must be <= 512MB');
        }
        return {
            valid: errors.length === 0,
            errors,
        };
    }
    static async loadFromEnv() {
        const config = new Config();
        try {
            await config.load();
        }
        catch (error) {
            console.warn('Config file not found, creating default...');
            await config.createDefault();
        }
        return config;
    }
}
