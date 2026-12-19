import { z } from 'zod';
export type EventType = 'run_started' | 'queue_built' | 'shard_triaged' | 'batch_claimed' | 'tirion_started' | 'tirion_finished' | 'candidate_written' | 'verify_started' | 'verify_verdict' | 'batch_accepted' | 'batch_refused' | 'sonar_poll' | 'promoted' | 'ram_pause' | 'ram_resume' | 'watchdog_restart' | 'resume_reconciled' | 'budget_warning' | 'run_finished';
declare const baseEventSchema: z.ZodObject<{
    seq: z.ZodNumber;
    tsUtc: z.ZodString;
    tsIst: z.ZodString;
    type: z.ZodString;
    batchId: z.ZodOptional<z.ZodString>;
    mutantIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    payload: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    prevHash: z.ZodString;
    hash: z.ZodString;
}, z.core.$strip>;
export interface LedgerEvent extends z.infer<typeof baseEventSchema> {
}
export declare const eventSchemas: {
    run_started: z.ZodObject<{
        target: z.ZodString;
        baselineSha: z.ZodString;
        totalMutants: z.ZodNumber;
        startTime: z.ZodString;
    }, z.core.$strip>;
    batch_claimed: z.ZodObject<{
        batchId: z.ZodString;
        mutantIds: z.ZodArray<z.ZodString>;
        priority: z.ZodNumber;
        estimatedRuntime: z.ZodNumber;
    }, z.core.$strip>;
    tirion_started: z.ZodObject<{
        batchId: z.ZodString;
        workOrder: z.ZodString;
        timeout: z.ZodNumber;
        maxRequests: z.ZodNumber;
    }, z.core.$strip>;
    tirion_finished: z.ZodObject<{
        batchId: z.ZodString;
        exitCode: z.ZodNumber;
        classification: z.ZodString;
        duration: z.ZodNumber;
        cost: z.ZodOptional<z.ZodNumber>;
        vortexVerdict: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>;
    verify_started: z.ZodObject<{
        batchId: z.ZodString;
        candidatePatch: z.ZodString;
    }, z.core.$strip>;
    verify_verdict: z.ZodObject<{
        batchId: z.ZodString;
        verdict: z.ZodEnum<{
            accepted: "accepted";
            rejected: "rejected";
            refused: "refused";
        }>;
        proofA: z.ZodBoolean;
        proofB: z.ZodBoolean;
        proofC: z.ZodBoolean;
        proofD: z.ZodBoolean;
        suiteRuntime: z.ZodOptional<z.ZodNumber>;
        suiteDamage: z.ZodOptional<z.ZodBoolean>;
        reason: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>;
    batch_accepted: z.ZodObject<{
        batchId: z.ZodString;
        commitSha: z.ZodString;
        mutantsKilled: z.ZodArray<z.ZodString>;
        testsAdded: z.ZodNumber;
    }, z.core.$strip>;
    batch_refused: z.ZodObject<{
        batchId: z.ZodString;
        reason: z.ZodString;
        classification: z.ZodString;
        vortexVerdict: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>;
    sonar_poll: z.ZodObject<{
        commitSha: z.ZodString;
        status: z.ZodEnum<{
            GREEN: "GREEN";
            RED: "RED";
            YELLOW: "YELLOW";
            NONE: "NONE";
            ERROR: "ERROR";
        }>;
        gateConditions: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strip>;
    promoted: z.ZodObject<{
        commitSha: z.ZodString;
        fromBranch: z.ZodString;
        toBranch: z.ZodString;
    }, z.core.$strip>;
};
export declare class Ledger {
    private filePath;
    private currentSeq;
    private lastHash;
    constructor(runDir: string);
    initialize(): Promise<void>;
    writeEvent(type: EventType, payload?: any, batchId?: string, mutantIds?: string[]): Promise<LedgerEvent>;
    readAll(): Promise<LedgerEvent[]>;
    readFromSeq(seq: number): Promise<LedgerEvent[]>;
    getLastEvent(): Promise<LedgerEvent | null>;
    verifyIntegrity(): Promise<boolean>;
    private getIstTime;
}
export {};
