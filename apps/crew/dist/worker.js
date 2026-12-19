export class Worker {
    runDir;
    configPath;
    config;
    ledger;
    stateMachine;
    foreman;
    triager;
    tirionHand;
    verifier;
    reporter;
    sonarGate;
    isRunning;
    constructor() {
        this.runDir = process.env.RUN_DIR || './runs';
        this.configPath = process.env.CONFIG_PATH || './config.json';
        this.config = null;
        this.ledger = null;
        this.stateMachine = null;
        this.foreman = null;
        this.triager = null;
        this.tirionHand = null;
        this.verifier = null;
        this.reporter = null;
        this.sonarGate = null;
        this.isRunning = false;
    }
    async initialize() {
        return true;
    }
    getStatus() {
        return Promise.resolve({
            isRunning: this.isRunning,
            runDir: this.runDir,
            ledger: {},
            stateMachine: {}
        });
    }
    getStateCounts() {
        return Promise.resolve({});
    }
    getBatchStateCounts() {
        return Promise.resolve({});
    }
    stop() {
        return Promise.resolve();
    }
}
