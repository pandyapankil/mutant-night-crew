import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { Config } from './config.js';
export declare class Reporter {
    private ledger;
    private stateMachine;
    private config;
    private runDir;
    constructor(ledger: Ledger, stateMachine: MutantStateMachine, config: Config, runDir: string);
    generateMorningReport(): Promise<string>;
    private calculateMetrics;
    private generateReportContent;
    private generateObituaries;
    private generateRefusalSummary;
    private generateEquivalentSummary;
    private generateIssuesSummary;
    private generateTestDiff;
    private getRunWindow;
    private getUnattendedDuration;
    private getWatchdogRestarts;
    private formatDuration;
    generateHourlySnapshot(): Promise<string>;
}
