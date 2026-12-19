import { jest } from '@jest/globals';

// Mock dependencies
jest.mock('fs');
jest.mock('../src/ledger');
jest.mock('../src/state-machine');
jest.mock('../src/config');

// Mock fs module
const mockFs = {
  mkdir: jest.fn(),
  rmSync: jest.fn(),
  appendFile: jest.fn(),
  readFile: jest.fn(),
};

jest.mock('fs', () => mockFs);

import { Triager } from '../src/triager';
import { Ledger } from '../src/ledger';
import { MutantStateMachine, type MutantState, MutantRecord } from '../src/state-machine';
import { Config } from '../src/config';
import path from 'path';
import { promises as fs } from 'fs';
import { rmSync } from 'fs';

describe('Triager', () => {
  let triager: Triager;
  let ledger: jest.Mocked<Ledger>;
  let stateMachine: jest.Mocked<MutantStateMachine>;
  let config: jest.Mocked<Config>;
  let runDir: string;

  beforeEach(async () => {
    runDir = path.join(__dirname, 'temp-triager');
    await mockFs.rmSync(runDir, { recursive: true, force: true });
    await mockFs.mkdir(runDir, { recursive: true });

    // Create mock instances
    ledger = new Ledger(runDir) as jest.Mocked<Ledger>;
    ledger.initialize.mockResolvedValue();
    ledger.writeEvent.mockResolvedValue({} as any);

    stateMachine = new MutantStateMachine(ledger) as jest.Mocked<MutantStateMachine>;
    stateMachine.getMutantsByState.mockReturnValue([]);
    stateMachine.isTerminal.mockReturnValue(false);
    stateMachine.getMutant.mockReturnValue(undefined);
    stateMachine.transitionMutant.mockResolvedValue({
      mutantId: 'test-mutant',
      file: 'test.ts',
      line: 10,
      column: 5,
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
      state: 'ready' as MutantState,
      attempt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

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
    } as unknown as jest.Mocked<Config>;

    triager = new Triager(ledger, stateMachine, config, runDir);
  });

  afterEach(async () => {
    await mockFs.rmSync(runDir, { recursive: true, force: true });
    jest.useRealTimers();
  });

  describe('constructor', () => {
    it('should initialize with correct dependencies', () => {
      expect(triager).toBeInstanceOf(Triager);
    });
  });

  describe('start', () => {
    it('should set isRunning to true', () => {
      triager.start();
      expect(triager['isRunning']).toBe(true);
    });

    it('should not start if already running', () => {
      triager['isRunning'] = true;
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      
      triager.start();
      
      expect(consoleSpy).toHaveBeenCalledWith('Triager is already running');
      expect(triager['isRunning']).toBe(true);
      
      consoleSpy.mockRestore();
    });
  });

  describe('stop', () => {
    it('should set isRunning to false', () => {
      triager['isRunning'] = true;
      triager.stop();
      expect(triager['isRunning']).toBe(false);
    });
  });

  describe('processLoop', () => {
    beforeEach(() => {
      triager['isRunning'] = true;
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should process queued mutants', async () => {
      const mockMutants: MutantRecord[] = [
        {
          mutantId: 'mutant-1',
          file: 'test.ts',
          line: 10,
          column: 5,
          mutatorName: 'BinaryOperator',
          originalText: '>=',
          replacementText: '>',
          state: 'queued' as MutantState,
          attempt: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          mutantId: 'mutant-2',
          file: 'test.ts',
          line: 20,
          column: 10,
          mutatorName: 'LogicalOperator',
          originalText: '&&',
          replacementText: '||',
          state: 'queued' as MutantState,
          attempt: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
      
      stateMachine.getMutantsByState.mockReturnValue(mockMutants);
      stateMachine.transitionMutant.mockResolvedValue({
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        column: 5,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        state: 'ready' as MutantState,
        attempt: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      // Start the process loop
      const processLoopPromise = triager.processLoop();
      
      // Run timers to advance the loop
      jest.runAllTimers();
      
      // Wait for the loop to complete
      await processLoopPromise;
      
      expect(stateMachine.transitionMutant).toHaveBeenCalled();
    });

    it('should wait when no queued mutants', async () => {
      const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
      
      stateMachine.getMutantsByState.mockReturnValue([]);
      
      // Start the process loop
      const processLoopPromise = triager.processLoop();
      
      // Run timers to advance the loop
      jest.runAllTimers();
      
      // Wait for the loop to complete
      await processLoopPromise;
      
      expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 5000);
      
      setTimeoutSpy.mockRestore();
    });

    it('should handle errors gracefully', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      stateMachine.getMutantsByState.mockImplementation(() => {
        throw new Error('Test error');
      });
      
      // Start the process loop
      const processLoopPromise = triager.processLoop();
      
      // Run timers to advance the loop
      jest.runAllTimers();
      
      // Wait for the loop to complete
      await processLoopPromise;
      
      expect(consoleSpy).toHaveBeenCalledWith('Error in triager loop:', expect.any(Error));
      
      consoleSpy.mockRestore();
    });
  });

  describe('processShard', () => {
    it('should process a shard of mutants', async () => {
      const shard = [
        { mutantId: 'mutant-1', file: 'test.ts', line: 10 },
        { mutantId: 'mutant-2', file: 'test.ts', line: 20 },
      ];
      
      await triager.processShard(shard);
      
      expect(ledger.writeEvent).toHaveBeenCalledWith('shard_triaged', {
        shardSize: 2,
        processedCount: expect.any(Number),
        classifiedCount: expect.any(Number),
        clusterCount: expect.any(Number),
      });
    });

    it('should handle empty shard after filtering', async () => {
      const shard = [
        { mutantId: 'mutant-1', file: 'test.ts', line: 10 },
      ];
      
      stateMachine.isTerminal.mockReturnValue(true);
      stateMachine.getMutant.mockReturnValue({
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        column: 5,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        state: 'queued' as MutantState,
        attempt: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      
      await triager.processShard(shard);
      
      expect(ledger.writeEvent).toHaveBeenCalledWith('shard_triaged', {
        shardSize: 1,
        processedCount: 0,
        classifiedCount: 0,
        clusterCount: 0,
      });
    });
  });

  describe('preFilterMutants', () => {
    it('should filter out terminal mutants', async () => {
      const mutants = [
        { mutantId: 'mutant-1', file: 'test.ts', line: 10 },
        { mutantId: 'mutant-2', file: 'test.ts', line: 20 },
      ];
      
      stateMachine.isTerminal.mockReturnValueOnce(true).mockReturnValueOnce(false);
      
      const filtered = await triager['preFilterMutants'](mutants);
      
      expect(filtered).toHaveLength(1);
      expect(filtered[0].mutantId).toBe('mutant-2');
    });

    it('should filter out duplicate mutants', async () => {
      const mutants = [
        { mutantId: 'mutant-1', file: 'test.ts', line: 10 },
        { mutantId: 'mutant-2', file: 'test.ts', line: 20 },
      ];
      
      stateMachine.getMutant.mockReturnValueOnce({
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        column: 5,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        state: 'discovered' as MutantState,
        attempt: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }).mockReturnValue(undefined);
      
      const filtered = await triager['preFilterMutants'](mutants);
      
      expect(filtered).toHaveLength(1);
      expect(filtered[0].mutantId).toBe('mutant-2');
    });
  });

  describe('classifyMutants', () => {
    it('should classify multiple mutants', async () => {
      const mutants = [
        { mutantId: 'mutant-1', file: 'test.ts', line: 10, mutatorName: 'BinaryOperator', originalText: '>=', replacementText: '>' },
        { mutantId: 'mutant-2', file: 'test.ts', line: 20, mutatorName: 'LogicalOperator', originalText: '&&', replacementText: '||' },
      ];
      
      const classifySpy = jest.spyOn(triager, 'classifyMutant');
      classifySpy.mockResolvedValue('killable');
      
      const classifications = await triager['classifyMutants'](mutants);
      
      expect(classifications).toHaveLength(2);
      expect(classifications[0].mutant.mutantId).toBe('mutant-1');
      expect(classifications[0].classification).toBe('killable');
      expect(classifications[0].priority).toBeGreaterThan(0);
      
      classifySpy.mockRestore();
    });
  });

  describe('classifyMutant', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should classify boundary conditions as killable', async () => {
      const mutant = {
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const isBoundarySpy = jest.spyOn(triager, 'isBoundaryCondition');
      isBoundarySpy.mockReturnValue(true);
      
      const classification = await triager['classifyMutant'](mutant);
      
      expect(classification).toBe('killable');
      
      isBoundarySpy.mockRestore();
    });

    it('should classify equivalent mutations as equivalent-suspected', async () => {
      const mutant = {
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        mutatorName: 'StringLiteral',
        originalText: 'test',
        replacementText: 'test',
      };
      
      const isEquivalentSpy = jest.spyOn(triager, 'isEquivalentMutation');
      isEquivalentSpy.mockReturnValue(true);
      
      const classification = await triager['classifyMutant'](mutant);
      
      expect(classification).toBe('equivalent-suspected');
      
      isEquivalentSpy.mockRestore();
    });

    it('should classify complex logic as needs-human', async () => {
      const mutant = {
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        mutatorName: 'LogicalOperator',
        originalText: '&&',
        replacementText: '||',
      };
      
      const isComplexSpy = jest.spyOn(triager, 'isComplexLogic');
      isComplexSpy.mockReturnValue(true);
      
      const classification = await triager['classifyMutant'](mutant);
      
      expect(classification).toBe('needs-human');
      
      isComplexSpy.mockRestore();
    });

    it('should handle file read errors', async () => {
      const mutant = {
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const readFileSpy = jest.spyOn(mockFs, 'readFile');
      readFileSpy.mockImplementation(() => Promise.reject(new Error('File not found')));
      
      const classification = await triager['classifyMutant'](mutant);
      
      expect(classification).toBe('needs-human');
      
      readFileSpy.mockRestore();
    });

    it('should default to killable', async () => {
      const mutant = {
        mutantId: 'mutant-1',
        file: 'test.ts',
        line: 10,
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const isBoundarySpy = jest.spyOn(triager, 'isBoundaryCondition');
      const isEquivalentSpy = jest.spyOn(triager, 'isEquivalentMutation');
      const isComplexSpy = jest.spyOn(triager, 'isComplexLogic');
      
      isBoundarySpy.mockReturnValue(false);
      isEquivalentSpy.mockReturnValue(false);
      isComplexSpy.mockReturnValue(false);
      
      const classification = await triager['classifyMutant'](mutant);
      
      expect(classification).toBe('killable');
      
      isBoundarySpy.mockRestore();
      isEquivalentSpy.mockRestore();
      isComplexSpy.mockRestore();
    });
  });

  describe('isBoundaryCondition', () => {
    it('should detect boundary conditions with comparison operators', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const context = 'if (x >= 10) { return x; }';
      
      const result = triager['isBoundaryCondition'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should detect boundary conditions with min/max', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>',
        replacementText: '>=',
      };
      
      const context = 'const value = Math.max(x, y);';
      
      const result = triager['isBoundaryCondition'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should detect boundary conditions with boundary keywords', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '<',
        replacementText: '<=',
      };
      
      const context = 'if (x < boundary) { return true; }';
      
      const result = triager['isBoundaryCondition'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should not detect boundary conditions when no patterns match', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '+',
        replacementText: '-',
      };
      
      const context = 'const result = a + b;';
      
      const result = triager['isBoundaryCondition'](mutant, context);
      
      expect(result).toBe(false);
    });
  });

  describe('isEquivalentMutation', () => {
    it('should detect equivalent mutations with same string values', () => {
      const mutant = {
        mutatorName: 'StringLiteral',
        originalText: 'test',
        replacementText: 'test',
      };
      
      const result = triager['isEquivalentMutation'](mutant, 'const x = "test";');
      
      expect(result).toBe(true);
    });

    it('should detect equivalent mutations with logical operators', () => {
      const mutant = {
        mutatorName: 'LogicalOperator',
        originalText: '&&',
        replacementText: '||',
      };
      
      const context = 'if (condition1 && condition2) { return true; }';
      
      const result = triager['isEquivalentMutation'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should detect equivalent mutations with boolean constants', () => {
      const mutant = {
        mutatorName: 'BooleanLiteral',
        originalText: 'true',
        replacementText: 'false',
      };
      
      const context = 'const flag = true;';
      
      const result = triager['isEquivalentMutation'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should not detect equivalent mutations when no patterns match', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '+',
        replacementText: '-',
      };
      
      const context = 'const result = a + b;';
      
      const result = triager['isEquivalentMutation'](mutant, context);
      
      expect(result).toBe(false);
    });
  });

  describe('isComplexLogic', () => {
    it('should detect complex logic with recursion', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>',
        replacementText: '<',
      };
      
      const context = 'function recursive(x) { return x > 0 ? recursive(x - 1) : 1; }';
      
      const result = triager['isComplexLogic'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should detect complex logic with async operations', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '==',
        replacementText: '!=',
      };
      
      const context = 'async function fetchData() { return data.id == 1; }';
      
      const result = triager['isComplexLogic'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should detect complex logic with regex', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '+',
        replacementText: '*',
      };
      
      const context = 'const pattern = /\\d+/g; return matches.length + 1;';
      
      const result = triager['isComplexLogic'](mutant, context);
      
      expect(result).toBe(true);
    });

    it('should not detect complex logic when no patterns match', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '+',
        replacementText: '-',
      };
      
      const context = 'const result = a + b;';
      
      const result = triager['isComplexLogic'](mutant, context);
      
      expect(result).toBe(false);
    });
  });

  describe('generateRationale', () => {
    it('should generate rationale for killable classification', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const rationale = triager['generateRationale'](mutant, 'killable');
      
      expect(rationale).toBe('Boundary condition: changing >= to > affects edge cases');
    });

    it('should generate rationale for equivalent-suspected classification', () => {
      const mutant = {
        mutatorName: 'StringLiteral',
        originalText: 'test',
        replacementText: 'test',
      };
      
      const rationale = triager['generateRationale'](mutant, 'equivalent-suspected');
      
      expect(rationale).toBe('Semantically equivalent: StringLiteral mutation likely preserves behavior');
    });

    it('should generate rationale for needs-human classification', () => {
      const mutant = {
        mutatorName: 'LogicalOperator',
        originalText: '&&',
        replacementText: '||',
      };
      
      const rationale = triager['generateRationale'](mutant, 'needs-human');
      
      expect(rationale).toBe('Complex logic: LogicalOperator requires human judgment to determine impact');
    });

    it('should handle unknown classification', () => {
      const mutant = {
        mutatorName: 'UnknownMutator',
        originalText: 'old',
        replacementText: 'new',
      };
      
      const rationale = triager['generateRationale'](mutant, 'unknown');
      
      expect(rationale).toBe('Unknown classification');
    });
  });

  describe('calculatePriority', () => {
    it('should calculate base priority', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const priority = triager['calculatePriority'](mutant, 'killable');
      
      expect(priority).toBeGreaterThan(0);
      expect(priority).toBeLessThanOrEqual(100);
    });

    it('should boost priority for killable classification', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const priority = triager['calculatePriority'](mutant, 'killable');
      
      expect(priority).toBeGreaterThan(50); // Base + boost
    });

    it('should reduce priority for equivalent-suspected classification', () => {
      const mutant = {
        mutatorName: 'StringLiteral',
        originalText: 'test',
        replacementText: 'test',
      };
      
      const priority = triager['calculatePriority'](mutant, 'equivalent-suspected');
      
      expect(priority).toBeLessThan(50); // Base - reduction
    });

    it('should reduce priority for needs-human classification', () => {
      const mutant = {
        mutatorName: 'LogicalOperator',
        originalText: '&&',
        replacementText: '||',
      };
      
      const priority = triager['calculatePriority'](mutant, 'needs-human');
      
      expect(priority).toBeLessThan(50); // Base - reduction
    });

    it('should boost priority for complex files', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        file: 'parser.ts',
      };
      
      const priority = triager['calculatePriority'](mutant, 'killable');
      
      expect(priority).toBeGreaterThan(80); // Base + boost + file complexity
    });

    it('should clamp priority between 1 and 100', () => {
      const mutant = {
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
      };
      
      const priority = triager['calculatePriority'](mutant, 'needs-human');
      
      expect(priority).toBeGreaterThanOrEqual(1);
      expect(priority).toBeLessThanOrEqual(100);
    });
  });

  describe('clusterMutants', () => {
    it('should cluster mutants by file and line range', () => {
      const classifications = [
        { mutant: { mutantId: 'm1', file: 'test.ts', line: 15 } },
        { mutant: { mutantId: 'm2', file: 'test.ts', line: 25 } },
        { mutant: { mutantId: 'm3', file: 'other.ts', line: 15 } },
      ];
      
      const clusters = triager['clusterMutants'](classifications);
      
      expect(clusters).toHaveLength(2); // Two clusters: test.ts-10 and other.ts-10
      expect(clusters[0].file).toBe('test.ts');
      expect(clusters[0].mutants).toHaveLength(2);
      expect(clusters[1].file).toBe('other.ts');
      expect(clusters[1].mutants).toHaveLength(1);
    });

    it('should calculate cluster priorities', () => {
      const classifications = [
        { mutant: { mutantId: 'm1', file: 'test.ts', line: 15 }, priority: 80 },
        { mutant: { mutantId: 'm2', file: 'test.ts', line: 25 }, priority: 60 },
      ];
      
      const clusters = triager['clusterMutants'](classifications);
      
      expect(clusters[0].priority).toBe(70); // Average of 80 and 60
    });
  });

  describe('prioritizeClusters', () => {
    it('should sort clusters by priority descending', () => {
      const clusters = [
        { id: 'cluster-1', priority: 60 },
        { id: 'cluster-2', priority: 80 },
        { id: 'cluster-3', priority: 40 },
      ];
      
      const prioritized = triager['prioritizeClusters'](clusters);
      
      expect(prioritized[0].id).toBe('cluster-2'); // Highest priority
      expect(prioritized[1].id).toBe('cluster-1'); // Medium priority
      expect(prioritized[2].id).toBe('cluster-3'); // Lowest priority
    });
  });

  describe('applyTriageResults', () => {
    it('should update mutant states based on classification', async () => {
      const prioritizedClusters = [
        {
          id: 'cluster-1',
          mutants: [
            {
              mutant: { mutantId: 'm1', file: 'test.ts', line: 15 },
              classification: 'killable',
              rationale: 'Boundary condition',
              priority: 80,
            },
            {
              mutant: { mutantId: 'm2', file: 'test.ts', line: 25 },
              classification: 'equivalent-suspected',
              rationale: 'Semantically equivalent',
              priority: 40,
            },
          ],
        },
      ];
      
      await triager['applyTriageResults'](prioritizedClusters);
      
      expect(stateMachine.transitionMutant).toHaveBeenCalledTimes(2);
      expect(stateMachine.transitionMutant).toHaveBeenCalledWith('m1', 'ready', undefined, expect.any(Object));
      expect(stateMachine.transitionMutant).toHaveBeenCalledWith('m2', 'equivalent_suspected', undefined, expect.any(Object));
    });

    it('should handle needs-human classification', async () => {
      const prioritizedClusters = [
        {
          id: 'cluster-1',
          mutants: [
            {
              mutant: { mutantId: 'm1', file: 'test.ts', line: 15 },
              classification: 'needs-human',
              rationale: 'Complex logic',
              priority: 20,
            },
          ],
        },
      ];
      
      await triager['applyTriageResults'](prioritizedClusters);
      
      expect(stateMachine.transitionMutant).toHaveBeenCalledWith('m1', 'needs_human', undefined, expect.any(Object));
    });
  });

  describe('isStaticMutant', () => {
    it('should return false for non-static mutants', async () => {
      const mutant = { mutantId: 'm1', file: 'test.ts', line: 15 };
      
      const result = await triager['isStaticMutant'](mutant);
      
      expect(result).toBe(false);
    });
  });

  describe('getSonarData', () => {
    it('should return mock sonar data', async () => {
      const sonarData = await triager['getSonarData']();
      
      expect(sonarData).toHaveProperty('coverage');
      expect(sonarData).toHaveProperty('complexity');
      expect(sonarData).toHaveProperty('issues');
    });
  });

  describe('recallPriorOutcomes', () => {
    it('should return mock prior outcomes', async () => {
      const outcomes = await triager['recallPriorOutcomes']();
      
      expect(outcomes).toHaveProperty('difficultMutators');
      expect(outcomes).toHaveProperty('successPatterns');
    });
  });
});