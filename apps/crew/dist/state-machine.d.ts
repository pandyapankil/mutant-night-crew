import { Ledger } from './ledger.js';
export type MutantState = 'discovered' | 'queued' | 'triaged' | 'equivalent_suspected' | 'needs_human' | 'ready' | 'claimed' | 'tirion_running' | 'candidate_written' | 'verifying' | 'killed' | 'survived_retry' | 'failed' | 'refused' | 'quarantined_flake';
export declare function generateMutantId(baselineSha: string, file: string, line: number, column: number, mutatorName: string, originalText: string, replacementText: string): string;
export interface MutantRecord {
    mutantId: string;
    file: string;
    line: number;
    column: number;
    mutatorName: string;
    originalText: string;
    replacementText: string;
    state: MutantState;
    batchId?: string;
    attempt: number;
    createdAt: string;
    updatedAt: string;
    triage?: {
        classification: 'killable' | 'equivalent-suspected' | 'needs-human';
        rationale: string;
        priority: number;
        clusterId?: string;
    };
    tirionResult?: {
        exitCode: number;
        classification: string;
        cost?: number;
        vortexVerdict?: any;
    };
    verification?: {
        proofA: boolean;
        proofB: boolean;
        proofC: boolean;
        proofD: boolean;
        reason?: string;
    };
}
export type BatchState = 'planned' | 'claimed' | 'tirion_running' | 'candidate_written' | 'verifying' | 'accepted' | 'rejected' | 'refused';
export interface BatchRecord {
    batchId: string;
    state: BatchState;
    mutantIds: string[];
    priority: number;
    estimatedRuntime: number;
    createdAt: string;
    updatedAt: string;
    claimAttempt: number;
    tirionResult?: any;
    verification?: any;
    commitSha?: string;
}
export declare class MutantStateMachine {
    private mutants;
    private batches;
    private ledger;
    constructor(ledger: Ledger);
    initializeMutant(mutantId: string, file: string, line: number, column: number, mutatorName: string, originalText: string, replacementText: string): MutantRecord;
    transitionMutant(mutantId: string, newState: MutantState, batchId?: string, data?: any): Promise<MutantRecord>;
    createBatch(batchId: string, mutantIds: string[], priority: number, estimatedRuntime: number): BatchRecord;
    transitionBatch(batchId: string, newState: BatchState, data?: any): Promise<BatchRecord>;
    getMutantsByState(state: MutantState): MutantRecord[];
    getBatchesByState(state: BatchState): BatchRecord[];
    getMutant(mutantId: string): MutantRecord | undefined;
    getBatch(batchId: string): BatchRecord | undefined;
    isTerminal(mutantId: string): boolean;
    isTerminalBatch(batchId: string): boolean;
    getAllMutants(): MutantRecord[];
    getAllBatches(): BatchRecord[];
    private validateTransition;
    private validateBatchTransition;
    reconstructFromLedger(): Promise<void>;
}
