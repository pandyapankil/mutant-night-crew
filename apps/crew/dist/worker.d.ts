export declare class Worker {
    runDir: string;
    configPath: string;
    config: any;
    ledger: any;
    stateMachine: any;
    foreman: any;
    triager: any;
    tirionHand: any;
    verifier: any;
    reporter: any;
    sonarGate: any;
    isRunning: boolean;
    constructor();
    initialize(): Promise<boolean>;
    getStatus(): Promise<any>;
    getStateCounts(): Promise<any>;
    getBatchStateCounts(): Promise<any>;
    stop(): Promise<void>;
}
