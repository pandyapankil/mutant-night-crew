import { z } from 'zod';
declare const targetConfigSchema: z.ZodObject<{
    name: z.ZodString;
    version: z.ZodString;
    repoUrl: z.ZodString;
    baselineSha: z.ZodString;
    importDate: z.ZodString;
    license: z.ZodString;
    testCommand: z.ZodString;
    typeCheckCommand: z.ZodString;
    buildCommand: z.ZodString;
    sourceDir: z.ZodString;
    testDir: z.ZodString;
    coverageDir: z.ZodString;
}, z.core.$strip>;
declare const crewConfigSchema: z.ZodObject<{
    target: z.ZodObject<{
        name: z.ZodString;
        version: z.ZodString;
        repoUrl: z.ZodString;
        baselineSha: z.ZodString;
        importDate: z.ZodString;
        license: z.ZodString;
        testCommand: z.ZodString;
        typeCheckCommand: z.ZodString;
        buildCommand: z.ZodString;
        sourceDir: z.ZodString;
        testDir: z.ZodString;
        coverageDir: z.ZodString;
    }, z.core.$strip>;
    omega: z.ZodObject<{
        maxTurns: z.ZodNumber;
        spendBudget: z.ZodNumber;
        blockMode: z.ZodBoolean;
    }, z.core.$strip>;
    tirion: z.ZodObject<{
        timeout: z.ZodNumber;
        maxModelRequests: z.ZodNumber;
        sessionCostCapUsd: z.ZodNumber;
        permissionMode: z.ZodEnum<{
            "fail-on-ask": "fail-on-ask";
            "auto-approve-ask": "auto-approve-ask";
        }>;
        allowedNetworkHosts: z.ZodArray<z.ZodString>;
        envAllowlist: z.ZodArray<z.ZodString>;
    }, z.core.$strip>;
    runtime: z.ZodObject<{
        concurrency: z.ZodNumber;
        maxOldSpaceSize: z.ZodNumber;
        ramThreshold: z.ZodNumber;
        maxBatchSize: z.ZodNumber;
        maxRetries: z.ZodNumber;
        runWindowHours: z.ZodNumber;
        budgetCapUsd: z.ZodNumber;
    }, z.core.$strip>;
    sonarqube: z.ZodObject<{
        organization: z.ZodString;
        project: z.ZodString;
        tokenEnvVar: z.ZodString;
        qualityGateConditions: z.ZodRecord<z.core.$ZodRecordKey, z.core.SomeType>;
    }, z.core.$strip>;
    vortex: z.ZodObject<{
        enabled: z.ZodBoolean;
        tokenEnvVar: z.ZodString;
        cloudEnvVar: z.ZodString;
        organizationEnvVar: z.ZodString;
        projectEnvVar: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>;
export type TargetConfig = z.infer<typeof targetConfigSchema>;
export type CrewConfig = z.infer<typeof crewConfigSchema>;
export declare class Config {
    private config;
    private configPath;
    constructor(configPath?: string);
    load(): Promise<CrewConfig>;
    createDefault(): Promise<CrewConfig>;
    save(): Promise<void>;
    get(): CrewConfig;
    getTarget(): TargetConfig;
    getOmega(): {
        maxTurns: number;
        spendBudget: number;
        blockMode: boolean;
    };
    getTirion(): {
        timeout: number;
        maxModelRequests: number;
        sessionCostCapUsd: number;
        permissionMode: "fail-on-ask" | "auto-approve-ask";
        allowedNetworkHosts: string[];
        envAllowlist: string[];
    };
    getRuntime(): {
        concurrency: number;
        maxOldSpaceSize: number;
        ramThreshold: number;
        maxBatchSize: number;
        maxRetries: number;
        runWindowHours: number;
        budgetCapUsd: number;
    };
    getSonarqube(): {
        organization: string;
        project: string;
        tokenEnvVar: string;
        qualityGateConditions: Record<string | number | symbol, unknown>;
    };
    getVortex(): {
        enabled: boolean;
        tokenEnvVar: string;
        cloudEnvVar: string;
        organizationEnvVar: string;
        projectEnvVar: string;
    };
    validate(): {
        valid: boolean;
        errors: string[];
    };
    static loadFromEnv(): Promise<Config>;
}
export {};
