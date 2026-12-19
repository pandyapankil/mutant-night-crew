import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { Config } from './config.js';
export declare class TirionHand {
    private ledger;
    private stateMachine;
    private config;
    private runDir;
    private timeout;
    constructor(ledger: Ledger, stateMachine: MutantStateMachine, config: Config, runDir: string);
    invoke(batchId: string, workOrder: string): Promise<any>;
    private executeCommand;
    private parseResult;
    validateResult(result: any, batchId: string): Promise<{
        valid: boolean;
        reason?: string;
    }>;
    cleanup(batchId: string): Promise<void>;
    checkTirionSetup(): Promise<{
        valid: boolean;
        issues: string[];
    }>;
}
