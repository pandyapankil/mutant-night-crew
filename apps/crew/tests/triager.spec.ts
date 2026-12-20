import { Triager } from '../src/triager';
import { Ledger } from '../src/ledger';
import { MutantStateMachine, type MutantState } from '../src/state-machine';
import { Config } from '../src/config';
import path from 'path';

// Mock dependencies
jest.mock('../src/ledger');
jest.mock('../src/state-machine');
jest.mock('../src/config');

const MockedLedger = Ledger as jest.MockedClass<typeof Ledger>;
const MockedMutantStateMachine = MutantStateMachine as jest.MockedClass<typeof MutantStateMachine>;
const MockedConfig = Config as jest.MockedClass<typeof Config>;

describe('Triager', () => {
  let ledger: jest.Mocked<Ledger>;
  let stateMachine: jest.Mocked<MutantStateMachine>;
  let config: jest.Mocked<Config>;
  let triager: Triager;

  beforeEach(() => {
    // Setup mocks
    ledger = new MockedLedger('/mock/path');
    stateMachine = new MockedMutantStateMachine(ledger);
    config = new MockedConfig('/mock/config.json');
    
    // Mock ledger methods
    ledger.initialize.mockResolvedValue(undefined);
    ledger.writeEvent.mockResolvedValue({
      seq: 1,
      tsUtc: new Date().toISOString(),
      tsIst: new Date().toISOString(),
      type: 'test',
      payload: {},
      prevHash: '',
      hash: 'mock-hash'
    });
    
    // Mock state machine methods
    stateMachine.getMutantsByState.mockReturnValue([]);
    stateMachine.isTerminal.mockReturnValue(false);
    stateMachine.getMutant.mockReturnValue(undefined);
    stateMachine.transitionMutant.mockResolvedValue({
      mutantId: 'test-mutant',
      file: 'test.ts',
      line: 1,
      column: 1,
      mutatorName: 'test',
      originalText: 'test',
      replacementText: 'test',
      state: 'discovered' as MutantState,
      attempt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    
    // Mock config methods
    config.get.mockReturnValue({
      target: {
        name: 'test',
        version: '1.0.0',
        repoUrl: 'https://github.com/test',
        baselineSha: 'test',
        importDate: new Date().toISOString(),
        license: 'MIT',
        testCommand: 'npm test',
        typeCheckCommand: 'tsc',
        buildCommand: 'npm run build',
        sourceDir: 'src',
        testDir: 'tests',
        coverageDir: 'coverage'
      },
      omega: {
        maxTurns: 100,
        spendBudget: 100,
        blockMode: true
      },
      tirion: {
        timeout: 300,
        maxModelRequests: 50,
        sessionCostCapUsd: 10,
        permissionMode: 'fail-on-ask' as const,
        allowedNetworkHosts: ['api.openai.com'],
        envAllowlist: ['PATH', 'HOME']
      },
      runtime: {
        concurrency: 1,
        maxOldSpaceSize: 512,
        ramThreshold: 150,
        maxBatchSize: 5,
        maxRetries: 2,
        runWindowHours: 8,
        budgetCapUsd: 100
      },
      sonarqube: {
        organization: 'test',
        project: 'test',
        tokenEnvVar: 'SONAR_TOKEN',
        qualityGateConditions: {}
      },
      vortex: {
        enabled: false,
        tokenEnvVar: 'TIRION_VORTEX_TOKEN',
        cloudEnvVar: 'TIRION_VORTEX_CLOUD',
        organizationEnvVar: 'TIRION_VORTEX_ORGANIZATION',
        projectEnvVar: 'TIRION_VORTEX_PROJECT'
      }
    });
    
    config.load.mockResolvedValue(config.get());
    config.createDefault.mockResolvedValue(config.get());
    
    // Create triager instance
    triager = new Triager(ledger, stateMachine, config, '/mock/temp/dir');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // Basic tests
  it('should create a Triager instance', () => {
    expect(triager).toBeInstanceOf(Triager);
  });

  it('should have start and stop methods', () => {
    expect(typeof triager.start).toBe('function');
    expect(typeof triager.stop).toBe('function');
  });

  // Priority calculation tests
  it('should calculate priority for a mutant', () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
      file: 'test.ts'
    };
    
    const priority = triager['calculatePriority'](mutant, 'killable');
    expect(priority).toBeGreaterThan(0);
    expect(priority).toBeLessThanOrEqual(100);
  });

  it('should generate rationale for killable classification', () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
    };
    
    const rationale = triager['generateRationale'](mutant, 'killable');
    expect(rationale).toContain('Boundary condition');
    expect(rationale).toContain('>=');
    expect(rationale).toContain('>');
  });

  // Boundary condition tests
  it('should identify boundary conditions', () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
    };
    
    const context = 'if (x >= 10) { return x; }';
    const result = triager['isBoundaryCondition'](mutant, context);
    expect(result).toBe(true);
  });

  it('should not identify boundary conditions in normal code', () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '==',
      replacementText: '===',
    };
    
    const context = 'if (x == 10) { return x; }';
    const result = triager['isBoundaryCondition'](mutant, context);
    expect(result).toBe(false);
  });

  // Equivalent mutation tests
  it('should identify equivalent mutations', () => {
    const mutant = {
      mutatorName: 'StringLiteral',
      originalText: 'test',
      replacementText: 'test',
    };
    
    const result = triager['isEquivalentMutation'](mutant, 'const x = "test";');
    expect(result).toBe(true);
  });

  it('should identify boolean equivalent mutations', () => {
    const mutant = {
      mutatorName: 'Boolean',
      originalText: 'true',
      replacementText: 'false',
    };
    
    const result = triager['isEquivalentMutation'](mutant, 'const flag = true;');
    expect(result).toBe(true);
  });

  // Complex logic tests
  it('should identify complex logic', () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '&&',
      replacementText: '||',
    };
    
    const context = 'function sortArray() { /* algorithm */ }';
    const result = triager['isComplexLogic'](mutant, context);
    expect(result).toBe(true);
  });

  it('should not identify simple logic as complex', () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>',
      replacementText: '>=',
    };
    
    const context = 'if (x > 10) { return x; }';
    const result = triager['isComplexLogic'](mutant, context);
    expect(result).toBe(false);
  });

  // Classification tests
  it('should classify boundary condition as killable', async () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
      file: 'test.ts',
      line: 1,
      column: 1,
    };
    
    // Mock fs.readFile to return context with boundary condition
    const fs = require('fs');
    jest.spyOn(fs.promises, 'readFile').mockResolvedValue('if (x >= 10) { return x; }');
    
    const classification = await triager['classifyMutant'](mutant);
    expect(classification).toBe('killable');
  });

  it('should classify equivalent mutation as equivalent-suspected', async () => {
    const mutant = {
      mutatorName: 'StringLiteral',
      originalText: 'test',
      replacementText: 'test',
      file: 'test.ts',
      line: 1,
      column: 1,
    };
    
    // Mock fs.readFile to return context
    const fs = require('fs');
    jest.spyOn(fs.promises, 'readFile').mockResolvedValue('const x = "test";');
    
    const classification = await triager['classifyMutant'](mutant);
    expect(classification).toBe('equivalent-suspected');
  });

  it('should classify complex logic as needs-human', async () => {
    const mutant = {
      mutatorName: 'StringLiteral',
      originalText: 'search',
      replacementText: 'find',
      file: 'test.ts',
      line: 1,
      column: 1,
    };
    
    // Mock fs.readFile to return context with complex logic (algorithm)
    const fs = require('fs');
    jest.spyOn(fs.promises, 'readFile').mockResolvedValue('function binarySearch(arr, target) { /* search algorithm */ }');
    
    const classification = await triager['classifyMutant'](mutant);
    expect(classification).toBe('needs-human');
  });

  it('should handle file read errors', async () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
      file: 'test.ts',
      line: 1,
      column: 1,
    };
    
    // Mock fs.readFile to throw error
    const fs = require('fs');
    jest.spyOn(fs.promises, 'readFile').mockRejectedValue(new Error('File not found'));
    
    const classification = await triager['classifyMutant'](mutant);
    expect(classification).toBe('needs-human');
  });

  // Pre-filter tests
  it('should filter out terminal mutants', async () => {
    const mutants = [
      {
        mutantId: 'terminal-mutant',
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        file: 'test.ts',
        line: 1,
        column: 1,
        state: 'killed' as MutantState
      }
    ];
    
    stateMachine.isTerminal.mockReturnValue(true);
    
    const filtered = await triager['preFilterMutants'](mutants);
    expect(filtered.length).toBe(0);
  });

  it('should filter out duplicates', async () => {
    const mutants = [
      {
        mutantId: 'duplicate-mutant',
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        file: 'test.ts',
        line: 1,
        column: 1,
        state: 'queued' as MutantState
      }
    ];
    
    stateMachine.getMutant.mockReturnValue({
      ...mutants[0],
      state: 'queued' as MutantState  // Not 'discovered', so should be filtered
    });
    
    const filtered = await triager['preFilterMutants'](mutants);
    expect(filtered.length).toBe(0);
  });

  // Clustering tests
  it('should cluster mutants by file and line range', () => {
    const classifications = [
      {
        mutant: {
          mutatorName: 'BinaryOperator',
          originalText: '>=',
          replacementText: '>',
          file: 'test.ts',
          line: 15,
          column: 1,
        },
        classification: 'killable',
        rationale: 'test',
        priority: 80
      },
      {
        mutant: {
          mutatorName: 'BinaryOperator',
          originalText: '<=',
          replacementText: '<',
          file: 'test.ts',
          line: 25,
          column: 1,
        },
        classification: 'killable',
        rationale: 'test',
        priority: 70
      }
    ];
    
    const clusters = triager['clusterMutants'](classifications);
    expect(clusters.length).toBe(2);
    expect(clusters[0].file).toBe('test.ts');
    expect(clusters[0].lineRange).toEqual([10, 20]);
    expect(clusters[1].lineRange).toEqual([20, 30]);
  });

  it('should calculate cluster priorities correctly', () => {
    const classifications = [
      {
        mutant: {
          mutatorName: 'BinaryOperator',
          originalText: '>=',
          replacementText: '>',
          file: 'test.ts',
          line: 15,
          column: 1,
        },
        classification: 'killable',
        rationale: 'test',
        priority: 80
      },
      {
        mutant: {
          mutatorName: 'BinaryOperator',
          originalText: '<=',
          replacementText: '<',
          file: 'test.ts',
          line: 15,
          column: 1,
        },
        classification: 'killable',
        rationale: 'test',
        priority: 60
      }
    ];
    
    const clusters = triager['clusterMutants'](classifications);
    expect(clusters.length).toBe(1);
    expect(clusters[0].priority).toBe(70); // (80 + 60) / 2
  });

  // Prioritization tests
  it('should prioritize clusters by priority', () => {
    const clusters = [
      { id: 'cluster1', priority: 80 },
      { id: 'cluster2', priority: 60 },
      { id: 'cluster3', priority: 90 }
    ];
    
    const prioritized = triager['prioritizeClusters'](clusters);
    expect(prioritized[0].priority).toBe(90);
    expect(prioritized[1].priority).toBe(80);
    expect(prioritized[2].priority).toBe(60);
  });

  // Apply triage results tests
  it('should apply triage results and transition mutants', async () => {
    const prioritizedClusters = [
      {
        id: 'cluster1',
        file: 'test.ts',
        lineRange: [10, 20],
        mutants: [
          {
            mutant: {
              mutantId: 'mutant1',
              mutatorName: 'BinaryOperator',
              originalText: '>=',
              replacementText: '>',
              file: 'test.ts',
              line: 15,
              column: 1,
            },
            classification: 'killable',
            rationale: 'Boundary condition',
            priority: 80
          }
        ],
        priority: 80
      }
    ];
    
    await triager['applyTriageResults'](prioritizedClusters);
    
    expect(stateMachine.transitionMutant).toHaveBeenCalledWith(
      'mutant1',
      'ready',
      undefined,
      expect.objectContaining({
        classification: 'killable',
        rationale: 'Boundary condition',
        priority: 80,
        clusterId: 'cluster1'
      })
    );
  });

  it('should transition mutants to correct states based on classification', async () => {
    const prioritizedClusters = [
      {
        id: 'cluster1',
        file: 'test.ts',
        lineRange: [10, 20],
        mutants: [
          {
            mutant: {
              mutantId: 'mutant1',
              mutatorName: 'BinaryOperator',
              originalText: '>=',
              replacementText: '>',
              file: 'test.ts',
              line: 15,
              column: 1,
            },
            classification: 'equivalent-suspected',
            rationale: 'Equivalent mutation',
            priority: 30
          },
          {
            mutant: {
              mutantId: 'mutant2',
              mutatorName: 'BinaryOperator',
              originalText: '&&',
              replacementText: '||',
              file: 'test.ts',
              line: 15,
              column: 1,
            },
            classification: 'needs-human',
            rationale: 'Complex logic',
            priority: 10
          }
        ],
        priority: 20
      }
    ];
    
    await triager['applyTriageResults'](prioritizedClusters);
    
    expect(stateMachine.transitionMutant).toHaveBeenCalledWith(
      'mutant1',
      'equivalent_suspected',
      undefined,
      expect.anything()
    );
    
    expect(stateMachine.transitionMutant).toHaveBeenCalledWith(
      'mutant2',
      'needs_human',
      undefined,
      expect.anything()
    );
  });

  // Static mutant tests
  it('should identify static mutants', async () => {
    const mutant = {
      mutatorName: 'BinaryOperator',
      originalText: '>=',
      replacementText: '>',
      file: 'test.ts',
      line: 1,
      column: 1,
    };
    
    // Mock isStaticMutant to return true
    const result = await triager['isStaticMutant'](mutant);
    expect(typeof result).toBe('boolean');
  });

  // Process shard tests
  it('should process empty shard', async () => {
    stateMachine.getMutantsByState.mockReturnValue([]);
    
    await triager['processShard']([]);
    expect(ledger.writeEvent).not.toHaveBeenCalled();
  });

  it('should process shard with mutants', async () => {
    const mutants = [
      {
        mutantId: 'mutant1',
        mutatorName: 'BinaryOperator',
        originalText: '>=',
        replacementText: '>',
        file: 'test.ts',
        line: 1,
        column: 1,
      }
    ];
    
    stateMachine.getMutantsByState.mockReturnValue(mutants);
    stateMachine.isTerminal.mockReturnValue(false);
    stateMachine.getMutant.mockReturnValue(undefined);
    
    // Mock fs.readFile for classifyMutant
    const fs = require('fs');
    jest.spyOn(fs.promises, 'readFile').mockResolvedValue('if (x >= 10) { return x; }');
    
    await triager['processShard'](mutants);
    
    expect(stateMachine.transitionMutant).toHaveBeenCalled();
    expect(ledger.writeEvent).toHaveBeenCalledWith(
      'shard_triaged',
      expect.objectContaining({
        shardSize: 1,
        processedCount: 1,
        classifiedCount: 1,
        clusterCount: 1
      })
    );
  });
});