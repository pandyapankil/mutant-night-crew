import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { Config } from './config.js';
export declare class Foreman {
    private ledger;
    private stateMachine;
    private config;
    private runDir;
    private isRunning;
    private currentBatch;
    constructor(ledger: Ledger, stateMachine: MutantStateMachine, config: Config, runDir: string);
    start(): Promise<void>;
    stop(): Promise<void>;
    buildQueue(): Promise<void>;
    processLoop(): Promise<void>;
    getNextBatch(): Promise<any>;
    processBatch(batch: any): Promise<void>;
    invokeTirionHand(batch: any): Promise<void>;
    simulateTirionInvocation(batch: any, resultFile: string): Promise<void>;
    processTirionResult(batch: any): Promise<void>;
    verifyBatch(batch: any): Promise<void>;
    commitBatch(batch: any): Promise<void>;
    generateBatchId(mutants: any[]): string;
    generateWorkOrder(batch: any): string;
    estimateBatchRuntime(mutants: any[]): number;
    shouldPause(): Promise<boolean>;
}
