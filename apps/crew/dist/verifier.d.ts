import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { Config } from './config.js';
export declare class Verifier {
    private ledger;
    private stateMachine;
    private config;
    private runDir;
    constructor(ledger: Ledger, stateMachine: MutantStateMachine, config: Config, runDir: string);
    verifyBatch(batchId: string, candidatePatch: string): Promise<{
        verdict: 'accepted' | 'rejected' | 'refused';
        proofA: boolean;
        proofB: boolean;
        proofC: boolean;
        proofD: boolean;
        reason?: string;
    }>;
    private proofA;
    private proofB;
    private verifyMutantFailure;
    private proofC;
    private proofD;
    private checkRefusalConditions;
    private commitBatch;
    private checkDiffScope;
    private checkSnapshotAssertions;
    private checkSemanticAssertions;
    private measureSuiteRuntime;
    private getBaselineSuiteRuntime;
    private getCurrentCommitSha;
    private pollSonarGate;
    private executeCommand;
    private copyDirectory;
    private escapeRegExp;
}
