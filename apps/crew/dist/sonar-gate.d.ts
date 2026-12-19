import { Ledger } from './ledger.js';
import { Config } from './config.js';
export declare class SonarGate {
    private ledger;
    private config;
    private runDir;
    private cache;
    constructor(ledger: Ledger, config: Config, runDir: string);
    pollGate(commitSha: string): Promise<{
        status: 'GREEN' | 'RED' | 'YELLOW' | 'NONE' | 'ERROR';
        conditions?: any;
        timestamp: string;
        cached: boolean;
    }>;
    private pollSonarApi;
    waitForGate(commitSha: string, maxAttempts?: number, interval?: number): Promise<boolean>;
    getGateConditions(): Promise<any>;
    isGateGreen(commitSha: string): Promise<boolean>;
    promoteToMain(commitSha: string): Promise<void>;
    private executeCommand;
    clearCache(): void;
    getCacheStatus(): Map<string, {
        status: string;
        timestamp: number;
        ttl: number;
    }>;
}
