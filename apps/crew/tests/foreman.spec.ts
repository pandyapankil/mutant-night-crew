import { Foreman } from '../src/foreman';
import { Ledger } from '../src/ledger';
import { MutantStateMachine, generateMutantId } from '../src/state-machine';
import { Config } from '../src/config';
import { spawn } from 'child_process';
import path from 'path';
import { promises as fs } from 'fs';
import { rmSync } from 'fs';

// Mock external dependencies
jest.mock('child_process');
jest.mock('fs');
jest.mock('../src/state-machine');
jest.mock('../src/config');

const MockedSpawn = spawn as jest.MockedFunction<typeof spawn>;
const MockedFs = fs as jest.Mocked<typeof fs>;
const MockedStateMachine = MutantStateMachine as jest.MockedClass<typeof MutantStateMachine>;

// Provide mock implementations for fs functions
MockedFs.mkdir.mockImplementation((path, options) => Promise.resolve());
MockedFs.rmSync.mockImplementation((path, options) => {});
MockedFs.access.mockImplementation((path) => Promise.resolve());
MockedFs.readFile.mockImplementation((path) => Promise.resolve('mock content'));
MockedFs.writeFile.mockImplementation((path, content) => Promise.resolve());
const MockedConfig = Config as jest.MockedClass<typeof Config>;

describe('Foreman', () => {
  let foreman: Foreman;
  let ledger: Ledger;
  let stateMachine: MutantStateMachine;
  let config: jest.Mocked<Config>;
  let runDir: string;

  beforeEach(async () => {
    runDir = path.join(__dirname, 'temp-foreman');
    await rmSync(runDir, { recursive: true, force: true });
    await fs.mkdir(runDir, { recursive: true });

    // Create mock ledger
    ledger = new Ledger(runDir);
    await ledger.initialize();

    // Create mock state machine
    stateMachine = new MockedStateMachine(ledger);
    MockedStateMachine.mock.instances.push(stateMachine);

    // Create mock config
    config = new MockedConfig('./config.json');
    MockedConfig.mock.instances.push(config);

    // Mock config methods
    config.getTarget.mockReturnValue({
      name: 'test-target',
      version: '1.0.0',
      baselineSha: 'mock-baseline-sha',
    });
    config.getTirion.mockReturnValue({
      timeout: 300,
      maxModelRequests: 50,
      sessionCostCapUsd: 100,
      permissionMode: 'fail-on-ask' as const,
      allowedNetworkHosts: [],
      envAllowlist: [],
    });
    config.getRuntime.mockReturnValue({
      concurrency: 1,
      maxOldSpaceSize: 512,
      maxBatchSize: 5,
      maxRetries: 3,
      runWindowHours: 24,
      budgetCapUsd: 1000,
    });

    foreman = new Foreman(ledger, stateMachine, config, runDir);
  });

  afterEach(async () => {
    await rmSync(runDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize foreman with correct dependencies', () => {
      expect(foreman).toBeInstanceOf(Foreman);
    });
  });

  describe('start', () => {
    it('should not start if already running', async () => {
      // Mock isRunning to be true
      (foreman as any).isRunning = true;
      
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      await foreman.start();
      
      expect(consoleSpy).toHaveBeenCalledWith('Foreman is already running');
      consoleSpy.mockRestore();
    });

    it('should start and build queue', async () => {
      const buildQueueSpy = jest.spyOn(foreman, 'buildQueue' as any);
      const processLoopSpy = jest.spyOn(foreman, 'processLoop' as any);
      
      await foreman.start();
      
      expect((foreman as any).isRunning).toBe(true);
      expect(buildQueueSpy).toHaveBeenCalled();
      expect(processLoopSpy).toHaveBeenCalled();
    });
  });

  describe('stop', () => {
    it('should stop the foreman', async () => {
      await foreman.start();
      
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      
      await foreman.stop();
      
      expect((foreman as any).isRunning).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith('Foreman stopped');
      consoleSpy.mockRestore();
    });
  });

  describe('buildQueue', () => {
    beforeEach(() => {
      // Mock state machine methods
      stateMachine.initializeMutant.mockImplementation((...args) => ({
        mutantId: args[0],
        file: args[1],
        line: args[2],
        column: args[3],
        mutatorName: args[4],
        originalText: args[5],
        replacementText: args[6],
        state: 'discovered',
      }));
      
      stateMachine.transitionMutant.mockResolvedValue({
        mutantId: 'mock-id',
        state: 'queued',
      });
    });

    it('should build queue from mock mutants', async () => {
      await foreman.buildQueue();
      
      // Verify state machine methods were called
      expect(stateMachine.initializeMutant).toHaveBeenCalledTimes(2);
      expect(stateMachine.transitionMutant).toHaveBeenCalledTimes(2);
      
      // Verify ledger event was written
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'queue_built',
        { totalMutants: 2 }
      );
    });

    it('should handle errors during mutant initialization', async () => {
      stateMachine.initializeMutant.mockImplementationOnce(() => {
        throw new Error('Initialization failed');
      });
      
      await expect(foreman.buildQueue()).rejects.toThrow('Initialization failed');
    });
  });

  describe('processLoop', () => {
    beforeEach(() => {
      (foreman as any).isRunning = true;
    });

    afterEach(() => {
      (foreman as any).isRunning = false;
    });

    it('should process batches while running', async () => {
      const getNextBatchSpy = jest.spyOn(foreman, 'getNextBatch' as any).mockResolvedValue({
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
      });
      
      const processBatchSpy = jest.spyOn(foreman, 'processBatch' as any);
      
      // Mock shouldPause to return false
      jest.spyOn(foreman, 'shouldPause' as any).mockResolvedValue(false);
      
      // Set a timeout to stop the loop
      setTimeout(() => {
        (foreman as any).isRunning = false;
      }, 100);
      
      await foreman.processLoop();
      
      expect(getNextBatchSpy).toHaveBeenCalled();
      expect(processBatchSpy).toHaveBeenCalled();
    });

    it('should pause when shouldPause returns true', async () => {
      jest.spyOn(foreman, 'shouldPause' as any).mockResolvedValue(true);
      jest.spyOn(foreman, 'getNextBatch' as any).mockResolvedValue(null);
      
      await foreman.processLoop();
      
      // Should have waited due to pause
      expect(setTimeout).toHaveBeenCalledWith(expect.any(Function), 60000);
    });

    it('should handle errors in processing', async () => {
      jest.spyOn(foreman, 'shouldPause' as any).mockResolvedValue(false);
      jest.spyOn(foreman, 'getNextBatch' as any).mockResolvedValue({
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      });
      
      jest.spyOn(foreman, 'processBatch' as any).mockRejectedValue(new Error('Processing error'));
      
      // Set a timeout to stop the loop
      setTimeout(() => {
        (foreman as any).isRunning = false;
      }, 100);
      
      await foreman.processLoop();
      
      // Should have waited before retrying
      expect(setTimeout).toHaveBeenCalledWith(expect.any(Function), 5000);
    });
  });

  describe('getNextBatch', () => {
    beforeEach(() => {
      stateMachine.getMutantsByState.mockReturnValue([
        {
          mutantId: 'mutant-1',
          triage: { priority: 75 },
        },
        {
          mutantId: 'mutant-2',
          triage: { priority: 50 },
        },
      ]);
      
      stateMachine.createBatch.mockReturnValue({
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
        priority: 75,
        estimatedRuntime: 60,
      });
      
      stateMachine.transitionMutant.mockResolvedValue({
        mutantId: 'mutant-1',
        state: 'claimed',
      });
      
      stateMachine.transitionBatch.mockResolvedValue({
        batchId: 'batch-123',
        state: 'claimed',
      });
    });

    it('should get next batch of mutants', async () => {
      const batch = await foreman.getNextBatch();
      
      expect(batch).toEqual({
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
        priority: 75,
        estimatedRuntime: 60,
      });
      
      expect(stateMachine.getMutantsByState).toHaveBeenCalledWith('ready');
      expect(stateMachine.createBatch).toHaveBeenCalledWith(
        'batch-123',
        ['mutant-1', 'mutant-2'],
        75,
        60
      );
    });

    it('should return null if no ready mutants', async () => {
      stateMachine.getMutantsByState.mockReturnValue([]);
      
      const batch = await foreman.getNextBatch();
      
      expect(batch).toBeNull();
    });

    it('should sort mutants by priority', async () => {
      stateMachine.getMutantsByState.mockReturnValue([
        {
          mutantId: 'mutant-1',
          triage: { priority: 50 },
        },
        {
          mutantId: 'mutant-2',
          triage: { priority: 75 },
        },
      ]);
      
      await foreman.getNextBatch();
      
      // Should have sorted by priority (highest first)
      expect(stateMachine.createBatch).toHaveBeenCalledWith(
        expect.any(String),
        ['mutant-2', 'mutant-1'],
        75,
        expect.any(Number)
      );
    });

    it('should respect max batch size', async () => {
      config.getRuntime.mockReturnValue({
        ...config.getRuntime(),
        maxBatchSize: 1,
      });
      
      stateMachine.getMutantsByState.mockReturnValue([
        {
          mutantId: 'mutant-1',
          triage: { priority: 75 },
        },
        {
          mutantId: 'mutant-2',
          triage: { priority: 50 },
        },
      ]);
      
      const batch = await foreman.getNextBatch();
      
      expect(batch.mutantIds).toHaveLength(1);
    });
  });

  describe('processBatch', () => {
    beforeEach(() => {
      stateMachine.transitionBatch.mockResolvedValue({
        batchId: 'batch-123',
        state: 'tirion_running',
      });
      
      stateMachine.transitionBatch.mockResolvedValueOnce({
        batchId: 'batch-123',
        state: 'refused',
      });
      
      stateMachine.transitionBatch.mockResolvedValueOnce({
        batchId: 'batch-123',
        state: 'candidate_written',
      });
      
      stateMachine.transitionBatch.mockResolvedValueOnce({
        batchId: 'batch-123',
        state: 'verifying',
      });
      
      stateMachine.transitionBatch.mockResolvedValueOnce({
        batchId: 'batch-123',
        state: 'accepted',
      });
    });

    it('should process batch successfully', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
      };
      
      await foreman.processBatch(batch);
      
      expect((foreman as any).currentBatch).toBe(batch);
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('batch-123', 'tirion_running');
    });

    it('should handle errors during processing', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
      };
      
      jest.spyOn(foreman, 'invokeTirionHand' as any).mockRejectedValue(new Error('Tirion failed'));
      
      await foreman.processBatch(batch);
      
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('batch-123', 'refused');
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'batch_refused',
        expect.objectContaining({
          batchId: 'batch-123',
          reason: 'Processing error: Tirion failed',
          classification: 'system_error',
        }),
        'batch-123'
      );
    });
  });

  describe('invokeTirionHand', () => {
    beforeEach(() => {
      MockedFs.mkdir.mockResolvedValue();
      MockedFs.writeFile.mockResolvedValue();
    });

    it('should write work order and invoke Tirion', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      };
      
      stateMachine.getMutant.mockReturnValue({
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        column: 5,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      });
      
      await foreman.invokeTirionHand(batch);
      
      expect(MockedFs.mkdir).toHaveBeenCalledWith(path.join(runDir, 'artifacts'), { recursive: true });
      expect(MockedFs.writeFile).toHaveBeenCalledWith(
        path.join(runDir, 'artifacts', 'batch-123.work-order.md'),
        expect.any(String)
      );
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'tirion_started',
        expect.objectContaining({
          batchId: 'batch-123',
          timeout: 300,
          maxRequests: 50,
        }),
        'batch-123'
      );
    });

    it('should handle errors during file operations', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      };
      
      MockedFs.mkdir.mockRejectedValue(new Error('Directory creation failed'));
      
      await expect(foreman.invokeTirionHand(batch)).rejects.toThrow('Directory creation failed');
    });
  });

  describe('simulateTirionInvocation', () => {
    beforeEach(() => {
      MockedFs.writeFile.mockResolvedValue();
    });

    it('should simulate Tirion invocation and write result', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      };
      
      const resultFile = path.join(runDir, 'artifacts', 'batch-123.tirion-result.json');
      
      await foreman.simulateTirionInvocation(batch, resultFile);
      
      expect(setTimeout).toHaveBeenCalledWith(expect.any(Function), 2000);
      expect(MockedFs.writeFile).toHaveBeenCalledWith(
        resultFile,
        JSON.stringify({
          exitCode: 0,
          exit_classification: 'success',
          approval_bypass: false,
          budget_cap: false,
          vortex: {
            guide: [],
            verify: [],
            solve: [],
          },
        }, null, 2)
      );
    });
  });

  describe('processTirionResult', () => {
    beforeEach(() => {
      MockedFs.readFile.mockResolvedValue(JSON.stringify({
        exitCode: 0,
        exit_classification: 'success',
        cost: 10,
        vortex: {
          guide: [],
          verify: [],
          solve: [],
        },
      }));
    });

    it('should process Tirion result successfully', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      };
      
      const resultFile = path.join(runDir, 'artifacts', 'batch-123.tirion-result.json');
      
      await foreman.processTirionResult(batch);
      
      expect(MockedFs.readFile).toHaveBeenCalledWith(resultFile, 'utf-8');
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'tirion_finished',
        expect.objectContaining({
          batchId: 'batch-123',
          exitCode: 0,
          classification: 'success',
          cost: 10,
        }),
        'batch-123'
      );
    });

    it('should handle JSON parsing errors', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      };
      
      MockedFs.readFile.mockResolvedValue('invalid json');
      
      await expect(foreman.processTirionResult(batch)).rejects.toThrow('Invalid JSON');
    });
  });

  describe('verifyBatch', () => {
    beforeEach(() => {
      MockedFs.writeFile.mockResolvedValue();
    });

    it('should verify batch successfully', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1'],
      };
      
      await foreman.verifyBatch(batch);
      
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'verify_started',
        expect.objectContaining({
          batchId: 'batch-123',
        }),
        'batch-123'
      );
      
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'verify_verdict',
        expect.objectContaining({
          batchId: 'batch-123',
          verdict: 'accepted',
          proofA: true,
          proofB: true,
          proofC: true,
          proofD: true,
        }),
        'batch-123'
      );
    });
  });

  describe('commitBatch', () => {
    it('should commit batch and write events', async () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
      };
      
      await foreman.commitBatch(batch);
      
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'batch_accepted',
        expect.objectContaining({
          batchId: 'batch-123',
          mutantsKilled: ['mutant-1', 'mutant-2'],
          testsAdded: 2,
        }),
        'batch-123'
      );
      
      expect(ledger.writeEvent).toHaveBeenCalledWith(
        'promoted',
        expect.objectContaining({
          commitSha: 'mock-commit-batch-123',
          fromBranch: expect.stringMatching(/nightshift\/run-\d{4}-\d{2}-\d{2}/),
          toBranch: 'main',
        })
      );
    });
  });

  describe('generateBatchId', () => {
    it('should generate consistent batch ID for same mutants', () => {
      const mutants1 = [
        { mutantId: 'mutant-1' },
        { mutantId: 'mutant-2' },
      ];
      
      const mutants2 = [
        { mutantId: 'mutant-1' },
        { mutantId: 'mutant-2' },
      ];
      
      const id1 = foreman.generateBatchId(mutants1);
      const id2 = foreman.generateBatchId(mutants2);
      
      expect(id1).toBe(id2);
    });

    it('should generate different batch ID for different mutants', () => {
      const mutants1 = [
        { mutantId: 'mutant-1' },
        { mutantId: 'mutant-2' },
      ];
      
      const mutants2 = [
        { mutantId: 'mutant-1' },
        { mutantId: 'mutant-3' },
      ];
      
      const id1 = foreman.generateBatchId(mutants1);
      const id2 = foreman.generateBatchId(mutants2);
      
      expect(id1).not.toBe(id2);
    });
  });

  describe('generateWorkOrder', () => {
    beforeEach(() => {
      stateMachine.getMutant.mockImplementation((mutantId: string) => ({
        mutantId,
        file: 'test.ts',
        line: 10,
        column: 5,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      }));
    });

    it('should generate work order with mutant details', () => {
      const batch = {
        batchId: 'batch-123',
        mutantIds: ['mutant-1', 'mutant-2'],
      };
      
      const workOrder = foreman.generateWorkOrder(batch);
      
      expect(workOrder).toContain('# Work Order: Batch batch-123');
      expect(workOrder).toContain('### mutant-1');
      expect(workOrder).toContain('### mutant-2');
      expect(workOrder).toContain('**File**: test.ts');
      expect(workOrder).toContain('**Change**: ">=" → ">"');
    });
  });

  describe('estimateBatchRuntime', () => {
    it('should estimate runtime based on mutant count', () => {
      const mutants = [
        { mutantId: 'mutant-1' },
        { mutantId: 'mutant-2' },
        { mutantId: 'mutant-3' },
      ];
      
      const runtime = foreman.estimateBatchRuntime(mutants);
      
      expect(runtime).toBe(90); // 30 seconds per mutant * 3 mutants
    });
  });

  describe('shouldPause', () => {
    beforeEach(() => {
      config.getRuntime.mockReturnValue({
        ...config.getRuntime(),
        runWindowHours: 1, // 1 hour window
      });
    });

    it('should pause when runtime exceeds window', async () => {
      // Mock process.uptime to return a large value
      const originalUptime = process.uptime;
      process.uptime = () => 7200; // 2 hours
      
      const shouldPause = await foreman.shouldPause();
      
      expect(shouldPause).toBe(true);
      process.uptime = originalUptime;
    });

    it('should not pause when runtime within window', async () => {
      // Mock process.uptime to return a small value
      const originalUptime = process.uptime;
      process.uptime = () => 1800; // 30 minutes
      
      const shouldPause = await foreman.shouldPause();
      
      expect(shouldPause).toBe(false);
      process.uptime = originalUptime;
    });
  });
});