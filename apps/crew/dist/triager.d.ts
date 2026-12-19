import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { Config } from './config.js';
export declare class Triager {
    private ledger;
    private stateMachine;
    private config;
    private runDir;
    private isRunning;
    constructor(ledger: Ledger, stateMachine: MutantStateMachine, config: Config, runDir: string);
    start(): Promise<void>;
    stop(): Promise<void>;
    processLoop(): Promise<void>;
    processShard(shard: any[]): Promise<void>;
    preFilterMutants(mutants: any[]): Promise<any[]>;
    classifyMutants(mutants: any[]): Promise<any[]>;
    classifyMutant(mutant: any): Promise<'killable' | 'equivalent-suspected' | 'needs-human'>;
    isBoundaryCondition(mutant: any, context: string): boolean;
    isEquivalentMutation(mutant: any, context: string): boolean;
    isComplexLogic(mutant: any, context: string): boolean;
    isStaticMutant(mutant: any): Promise<boolean>;
    generateRationale(mutant: any, classification: string): string;
    calculatePriority(mutant: any, classification: string): number;
    clusterMutants(classifications: any[]): any[];
    prioritizeClusters(clusters: any[]): any[];
    applyTriageResults(prioritizedClusters: any[]): Promise<void>;
    getSonarData(): Promise<any>;
    recallPriorOutcomes(): Promise<any>;
}
