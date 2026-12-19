import { Ledger } from '../src/ledger';
import { MutantStateMachine, generateMutantId, MutantRecord, BatchRecord } from '../src/state-machine';
import { Config } from '../src/config';
import { promises as fs } from 'fs';
import path from 'path';
import { rmSync } from 'fs';

describe('MutantStateMachine', () => {
  let ledger: Ledger;
  let stateMachine: MutantStateMachine;
  let runDir: string;
  let config: Config;

  beforeEach(async () => {
    runDir = path.join(__dirname, 'temp-state-machine');
    await rmSync(runDir, { recursive: true, force: true });
    await fs.mkdir(runDir, { recursive: true });
    
    ledger = new Ledger(runDir);
    await ledger.initialize();
    
    // Create a mock config
    config = {
      getTarget: () => ({
        name: 'test-target',
        version: '1.0.0',
        baselineSha: 'mock-baseline-sha',
      }),
      getOmega: () => ({ maxTurns: 100, spendBudget: 100, blockMode: true }),
      getTirion: () => ({ timeout: 300, maxModelRequests: 50, permissionMode: 'fail-on-ask' }),
      getRuntime: () => ({ concurrency: 1, maxOldSpaceSize: 512, maxBatchSize: 5 }),
      getSonarqube: () => ({ organization: 'test-org', project: 'test-project' }),
      getVortex: () => ({ enabled: false }),
      validate: () => ({ valid: true, errors: [] }),
    } as any;
    
    stateMachine = new MutantStateMachine(ledger);
  });

  afterEach(async () => {
    await rmSync(runDir, { recursive: true, force: true });
  });

  describe('initializeMutant', () => {
    it('should initialize mutant with correct data', () => {
      const mutantId = generateMutantId(
        'mock-sha',
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );

      const mutant = stateMachine.initializeMutant(
        mutantId,
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );

      expect(mutant.mutantId).toBe(mutantId);
      expect(mutant.file).toBe('test.ts');
      expect(mutant.line).toBe(10);
      expect(mutant.column).toBe(5);
      expect(mutant.mutatorName).toBe('BinaryOperator');
      expect(mutant.originalText).toBe('>=');
      expect(mutant.replacementText).toBe('>');
      expect(mutant.state).toBe('discovered');
      expect(mutant.attempt).toBe(0);
      expect(mutant.createdAt).toBeDefined();
      expect(mutant.updatedAt).toBeDefined();
    });
  });

  describe('transitionMutant', () => {
    let mutantId: string;

    beforeEach(() => {
      mutantId = generateMutantId(
        'mock-sha',
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );
      stateMachine.initializeMutant(
        mutantId,
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );
    });

    it('should transition to queued state', async () => {
      const mutant = await stateMachine.transitionMutant(mutantId, 'queued');
      
      expect(mutant.state).toBe('queued');
      expect(mutant.updatedAt).not.toBe(mutant.createdAt);
    });

    it('should transition to triaged state with data', async () => {
      const triageData = {
        classification: 'killable' as const,
        rationale: 'Boundary condition',
        priority: 75,
      };

      const mutant = await stateMachine.transitionMutant(
        mutantId,
        'triaged',
        undefined,
        { triage: triageData }
      );

      expect(mutant.state).toBe('triaged');
      expect(mutant.triage).toEqual(triageData);
    });

    it('should transition to ready state', async () => {
      // First transition to queued, then triage
      await stateMachine.transitionMutant(mutantId, 'queued');
      
      const mutant = await stateMachine.transitionMutant(
        mutantId,
        'triaged',
        undefined,
        {
          triage: {
            classification: 'killable',
            rationale: 'Boundary condition',
            priority: 75,
          }
        }
      );

      // Then transition to ready
      const mutant = await stateMachine.transitionMutant(mutantId, 'ready');
      
      expect(mutant.state).toBe('ready');
    });

    it('should throw error for invalid transition', async () => {
      await expect(
        stateMachine.transitionMutant(mutantId, 'ready')
      ).rejects.toThrow('Invalid transition from discovered to invalid_state');
    });
  });

  describe('createBatch', () => {
    let batchId: any;
    let mutantIds: string[];

    beforeEach(() => {
      mutantIds = [
        generateMutantId('mock-sha', 'test1.ts', 10, 5, 'BinaryOperator', '>=', '>'),
        generateMutantId('mock-sha', 'test2.ts', 20, 10, 'LogicalOperator', '&&', '||'),
      ];
      
      batchId = stateMachine.createBatch('batch-123', mutantIds, 75, 300);
    });

    it('should create batch with correct data', () => {
      const batch = stateMachine.getBatch(batchId) as any;
      
      expect(batch).toBeDefined();
      expect(batch.batchId).toBe('batch-123');
      expect(batch.state).toBe('planned');
      expect(batch.mutantIds).toEqual(mutantIds);
      expect(batch.priority).toBe(75);
      expect(batch.estimatedRuntime).toBe(300);
      expect(batch.claimAttempt).toBe(0);
      expect(batch.createdAt).toBeDefined();
      expect(batch.updatedAt).toBeDefined();
    });
  });

  describe('transitionBatch', () => {
    let batchId: any;
    let mutantIds: string[];

    beforeEach(() => {
      mutantIds = [
        generateMutantId('mock-sha', 'test1.ts', 10, 5, 'BinaryOperator', '>=', '>'),
        generateMutantId('mock-sha', 'test2.ts', 20, 10, 'LogicalOperator', '&&', '||'),
      ];
      
      batchId = stateMachine.createBatch('batch-123', mutantIds, 75, 300);
    });

    it('should transition to claimed state', async () => {
      const batch = await stateMachine.transitionBatch(batchId, 'claimed');
      
      expect(batch.state).toBe('claimed');
      expect(batch.updatedAt).not.toBe(batch.createdAt);
    });

    it('should transition to tirion_running state with data', async () => {
      const tirionResult = {
        exitCode: 0,
        classification: 'success',
      };

      const batch = await stateMachine.transitionBatch(
        batchId,
        'tirion_running',
        { tirionResult }
      );

      expect(batch.state).toBe('tirion_running');
      expect(batch.tirionResult).toEqual(tirionResult);
    });

    it('should throw error for invalid transition', async () => {
      await expect(
        stateMachine.transitionBatch(batchId, 'rejected')
      ).rejects.toThrow('Invalid transition from planned to invalid_state');
    });
  });

  describe('getters', () => {
    let mutantId: string;
    let batchId: any;

    beforeEach(() => {
      mutantId = generateMutantId('mock-sha', 'test.ts', 10, 5, 'BinaryOperator', '>=', '>');
      stateMachine.initializeMutant(mutantId, 'test.ts', 10, 5, 'BinaryOperator', '>=', '>');
      
      batchId = stateMachine.createBatch('batch-123', [mutantId], 75, 300);
    });

    it('should get mutants by state', () => {
      const mutants = stateMachine.getMutantsByState('discovered');
      
      expect(mutants).toHaveLength(1);
      expect(mutants[0].mutantId).toBe(mutantId);
    });

    it('should get batches by state', () => {
      const batches = stateMachine.getBatchesByState('planned');
      
      expect(batches).toHaveLength(1);
      expect(batches[0].batchId).toBe(batchId);
    });

    it('should get mutant by ID', () => {
      const mutant = stateMachine.getMutant(mutantId);
      
      expect(mutant).toBeDefined();
      expect(mutant?.mutantId).toBe(mutantId);
    });

    it('should get batch by ID', () => {
      const batch = stateMachine.getBatch(batchId) as any;
      
      expect(batch).toBeDefined();
      expect(batch?.batchId).toBe(batchId);
    });
  });

  describe('terminal states', () => {
    let mutantId: string;
    let batchId: any;

    beforeEach(() => {
      mutantId = generateMutantId('mock-sha', 'test.ts', 10, 5, 'BinaryOperator', '>=', '>');
      stateMachine.initializeMutant(mutantId, 'test.ts', 10, 5, 'BinaryOperator', '>=', '>');
      
      batchId = stateMachine.createBatch('batch-123', [mutantId], 75, 300);
    });

    it('should identify terminal mutants', async () => {
      // Transition to terminal state
      await stateMachine.transitionMutant(mutantId, 'killed');
      
      expect(stateMachine.isTerminal(mutantId)).toBe(true);
    });

    it('should identify non-terminal mutants', () => {
      expect(stateMachine.isTerminal(mutantId)).toBe(false);
    });

    it('should identify terminal batches', async () => {
      // Transition to terminal state
      await stateMachine.transitionBatch(batchId, 'accepted');
      
      expect(stateMachine.isTerminalBatch(batchId)).toBe(true);
    });

    it('should identify non-terminal batches', () => {
      expect(stateMachine.isTerminalBatch(batchId)).toBe(false);
    });
  });

  describe('generateMutantId', () => {
    it('should generate consistent IDs for same data', () => {
      const id1 = generateMutantId(
        'mock-sha',
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );

      const id2 = generateMutantId(
        'mock-sha',
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );

      expect(id1).toBe(id2);
    });

    it('should generate different IDs for different data', () => {
      const id1 = generateMutantId(
        'mock-sha',
        'test.ts',
        10,
        5,
        'BinaryOperator',
        '>=',
        '>'
      );

      const id2 = generateMutantId(
        'mock-sha',
        'test.ts',
        10,
        5,
        'LogicalOperator',
        '&&',
        '||'
      );

      expect(id1).not.toBe(id2);
    });
  });
});