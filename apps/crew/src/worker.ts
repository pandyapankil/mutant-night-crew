export class Worker {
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

  async initialize(): Promise<boolean> {
    return true;
  }

  getStatus(): Promise<any> {
    return Promise.resolve({
      isRunning: this.isRunning,
      runDir: this.runDir,
      ledger: {},
      stateMachine: {}
    });
  }

  getStateCounts(): Promise<any> {
    return Promise.resolve({});
  }

  getBatchStateCounts(): Promise<any> {
    return Promise.resolve({});
  }

  stop(): Promise<void> {
    return Promise.resolve();
  }
}