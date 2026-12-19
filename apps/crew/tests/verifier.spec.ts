// Simple test for verifier.ts to achieve good coverage
import { Verifier } from '../src/verifier';
import { BatchState } from '../src/state-machine';

// Mock all dependencies
jest.mock('../src/ledger');
jest.mock('../src/state-machine');
jest.mock('../src/config');
jest.mock('child_process');
jest.mock('fs');

import { Ledger } from '../src/ledger';
import { MutantStateMachine } from '../src/state-machine';
import { Config } from '../src/config';
import { spawn } from 'child_process';

const MockedLedger = Ledger as jest.MockedClass<typeof Ledger>;
const MockedStateMachine = MutantStateMachine as jest.MockedClass<typeof MutantStateMachine>;
const MockedConfig = Config as jest.MockedClass<typeof Config>;
const MockedSpawn = spawn as jest.MockedFunction<typeof spawn>;

describe('Verifier', () => {
  let verifier: Verifier;
  let ledger: jest.Mocked<Ledger>;
  let stateMachine: jest.Mocked<MutantStateMachine>;
  let config: jest.Mocked<Config>;
  let runDir: string;

  beforeEach(() => {
    // Create unique temp directory for each test to prevent pollution
    const tempDir = require('fs').mkdtempSync(require('path').join(__dirname, 'temp-verifier-'));
    runDir = tempDir;
    
    // Create mock instances
    ledger = new MockedLedger(runDir) as jest.Mocked<Ledger>;
    stateMachine = new MockedStateMachine(ledger) as jest.Mocked<MutantStateMachine>;
    config = new MockedConfig() as jest.Mocked<Config>;
    
    // Mock config methods with minimal required properties
    config.getTarget.mockReturnValue({
      name: 'test-target',
      version: '1.0.0',
      baselineSha: 'mock-sha',
      testCommand: 'npm test',
      repoUrl: 'https://example.com/repo',
      importDate: '2024-01-01',
      license: 'MIT',
      typeCheckCommand: 'tsc',
      buildCommand: 'npm run build',
      sourceDir: 'src',
      testDir: 'test',
      coverageDir: 'coverage'
    });

    verifier = new Verifier(ledger, stateMachine, config, runDir);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('verifyBatch', () => {
    it('should throw error when batch not found', async () => {
      stateMachine.getBatch.mockReturnValue(undefined);

      await expect(verifier.verifyBatch('non-existent-batch', 'mock-patch'))
        .rejects.toThrow('Batch non-existent-batch not found');
    });

    it('should handle verification errors gracefully', async () => {
      const mockBatch = {
        batchId: 'test-batch-1',
        mutantIds: ['mutant-1'],
        state: 'discovered' as const,
        priority: 1,
        estimatedRuntime: 1000,
        createdAt: new Date(),
        updatedAt: new Date(),
        claimAttempt: 0
      };
      
      stateMachine.getBatch.mockReturnValue(mockBatch);
      
      // Mock private method to throw error
      const originalProofA = jest.spyOn(verifier as any, 'proofA');
      originalProofA.mockRejectedValue(new Error('Test error'));

      const result = await verifier.verifyBatch('test-batch-1', 'mock-patch');

      expect(result.verdict).toBe('refused');
      expect(result.proofA).toBe(false);
      expect(result.proofB).toBe(false);
      expect(result.proofC).toBe(false);
      expect(result.proofD).toBe(false);
      expect(result.reason).toBe('Test error');
    });
  });

  describe('proofA', () => {
    it('should handle command execution errors', async () => {
      const mockBatch = {
        batchId: 'test-batch-1',
        mutantIds: ['mutant-1'],
        state: 'discovered' as const,
        priority: 1,
        estimatedRuntime: 1000,
        createdAt: new Date(),
        updatedAt: new Date(),
        claimAttempt: 0
      };
      
      MockedSpawn.mockImplementation(() => {
        throw new Error('Command failed');
      });

      const result = await (verifier as any).proofA(mockBatch);
      expect(result).toBe(false);
    });
  });

  describe('proofB', () => {
    it('should fail when mutant not found', async () => {
      const mockBatch = {
        batchId: 'test-batch-1',
        mutantIds: ['mutant-1'],
        state: 'discovered' as const,
        priority: 1,
        estimatedRuntime: 1000,
        createdAt: new Date(),
        updatedAt: new Date(),
        claimAttempt: 0
      };
      
      stateMachine.getMutant.mockReturnValue(undefined);
      const result = await (verifier as any).proofB(mockBatch);
      expect(result).toBe(false);
    });
  });

  describe('proofD', () => {
    it('should handle errors in SonarQube polling', async () => {
      const mockBatch = {
        batchId: 'test-batch-1',
        mutantIds: ['mutant-1'],
        state: 'discovered' as const,
        priority: 1,
        estimatedRuntime: 1000,
        createdAt: new Date(),
        updatedAt: new Date(),
        claimAttempt: 0
      };
      
      jest.spyOn(verifier as any, 'getCurrentCommitSha').mockResolvedValue('mock-sha');
      jest.spyOn(verifier as any, 'pollSonarGate').mockRejectedValue(new Error('API error'));

      const result = await (verifier as any).proofD(mockBatch);
      expect(result).toBe(false);
    });
  });

  describe('utility methods', () => {
    it('should escape regex special characters', () => {
      const result = (verifier as any).escapeRegExp('a.b*c+d?e^f$g(h)i[j]k\\l');
      expect(result).toBe('a\\.b\\*c\\+d\\?e\\^f\\$g\\(h\\)i\\[j\\]k\\\\l');
    });

    it('should escape regex when no special characters', () => {
      const result = (verifier as any).escapeRegExp('simple');
      expect(result).toBe('simple');
    });
  });

  // Integration tests for main verification workflow
  describe('Integration tests', () => {
    const mockBatch = {
      batchId: 'test-batch-1',
      mutantIds: ['mutant-1', 'mutant-2'],
      state: 'discovered' as const,
      priority: 1,
      estimatedRuntime: 1000,
      createdAt: new Date(),
      updatedAt: new Date(),
      claimAttempt: 0
    };

    const mockMutant = {
      mutantId: 'mutant-1',
      file: 'test.ts',
      line: 10,
      column: 5,
      mutatorName: 'BinaryOperator',
      originalText: '>',
      replacementText: '>=',
      state: 'discovered' as const,
      attempt: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    beforeEach(() => {
      stateMachine.getBatch.mockReturnValue(mockBatch);
      stateMachine.getMutant.mockReturnValue(mockMutant);
      stateMachine.transitionBatch.mockResolvedValue(undefined);
      
      (ledger.writeEvent as jest.Mock).mockResolvedValue(undefined as any);
    });

    it('should complete verification workflow with all proofs passing', async () => {
      // Mock all private methods to return success
      jest.spyOn(verifier as any, 'proofA').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofB').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofC').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofD').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'checkRefusalConditions').mockResolvedValue(false);
      jest.spyOn(verifier as any, 'commitBatch').mockResolvedValue(undefined);

      const result = await verifier.verifyBatch('test-batch-1', 'mock-patch');

      expect(result.verdict).toBe('accepted');
      expect(result.proofA).toBe(true);
      expect(result.proofB).toBe(true);
      expect(result.proofC).toBe(true);
      expect(result.proofD).toBe(true);
      expect(result.reason).toBeUndefined();
      
      // Verify state transitions
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('test-batch-1', 'verifying');
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('test-batch-1', 'accepted');
    });

    it('should complete verification workflow with proof failure', async () => {
      // Mock proof B to fail
      jest.spyOn(verifier as any, 'proofA').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofB').mockResolvedValue(false);
      jest.spyOn(verifier as any, 'proofC').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofD').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'checkRefusalConditions').mockResolvedValue(false);

      const result = await verifier.verifyBatch('test-batch-1', 'mock-patch');

      expect(result.verdict).toBe('rejected');
      expect(result.proofA).toBe(true);
      expect(result.proofB).toBe(false);
      expect(result.proofC).toBe(true);
      expect(result.proofD).toBe(true);
      expect(result.reason).toContain('Proof failed');
      
      // Verify state transitions
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('test-batch-1', 'verifying');
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('test-batch-1', 'rejected');
    });

    it('should complete verification workflow with refusal conditions', async () => {
      // Mock refusal conditions met
      jest.spyOn(verifier as any, 'proofA').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofB').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofC').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'proofD').mockResolvedValue(true);
      jest.spyOn(verifier as any, 'checkRefusalConditions').mockResolvedValue(true);

      const result = await verifier.verifyBatch('test-batch-1', 'mock-patch');

      expect(result.verdict).toBe('refused');
      expect(result.reason).toBe('Refusal conditions met');
      
      // Verify state transitions
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('test-batch-1', 'verifying');
      expect(stateMachine.transitionBatch).toHaveBeenCalledWith('test-batch-1', 'refused');
    });
  });
});