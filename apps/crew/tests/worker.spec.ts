import { Worker } from '../src/worker';
import { promises as fs } from 'fs';
import path from 'path';
import { rmSync } from 'fs';

describe('Worker', () => {
  let worker: Worker;
  let runDir: string;

  beforeEach(async () => {
    runDir = path.join(__dirname, 'temp-worker');
    await rmSync(runDir, { recursive: true, force: true });
    await fs.mkdir(runDir, { recursive: true });
    
    worker = new Worker();
    worker.runDir = runDir;
  });

  afterEach(async () => {
    await rmSync(runDir, { recursive: true, force: true });
    if (worker && worker.isRunning) {
      await worker.stop();
    }
  });

  describe('initialize', () => {
    it('should initialize worker successfully', async () => {
      const result = await worker.initialize();
      
      expect(result).toBe(true);
      expect(worker.config).toBeDefined();
      expect(worker.ledger).toBeDefined();
      expect(worker.stateMachine).toBeDefined();
      expect(worker.foreman).toBeDefined();
      expect(worker.triager).toBeDefined();
      expect(worker.tirionHand).toBeDefined();
      expect(worker.verifier).toBeDefined();
      expect(worker.reporter).toBeDefined();
      expect(worker.sonarGate).toBeDefined();
    });
  });

  describe('getStatus', () => {
    beforeEach(async () => {
      await worker.initialize();
    });

    it('should return worker status', async () => {
      const status = await worker.getStatus();
      
      expect(status).toBeDefined();
      expect(status.isRunning).toBe(false);
      expect(status.runDir).toBe(runDir);
      expect(status.ledger).toBeDefined();
      expect(status.stateMachine).toBeDefined();
    });

    it('should include state counts', async () => {
      const status = await worker.getStatus();
      
      expect(status.stateMachine.mutantsByState).toBeDefined();
      expect(status.stateMachine.batchesByState).toBeDefined();
    });
  });

  describe('state counts', () => {
    beforeEach(async () => {
      await worker.initialize();
    });

    it('should return empty state counts when no mutants exist', async () => {
      const stateCounts = await worker.getStateCounts();
      const batchStateCounts = await worker.getBatchStateCounts();
      
      expect(Object.keys(stateCounts).length).toBeGreaterThan(0);
      expect(Object.keys(batchStateCounts).length).toBeGreaterThan(0);
    });
  });
});