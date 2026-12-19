import { TirionHand } from '../src/tirion-worker';
import { Ledger } from '../src/ledger';
import { MutantStateMachine } from '../src/state-machine';
import { Config } from '../src/config';
import { spawn } from 'child_process';
import { promises as fs, mkdtempSync } from 'fs';
import path from 'path';
import { rmSync } from 'fs';

// Mock child_process
jest.mock('child_process');
const mockedSpawn = spawn as jest.MockedFunction<typeof spawn>;

// Mock process
(global as any).process = {
  kill: jest.fn(),
  cwd: jest.fn(() => '/mock/cwd'),
  env: {
    HOME: '/mock/home',
    TIRION_HOME: '/mock/tirion-home'
  }
} as any;

// Mock fs
const mockedFs = fs as jest.Mocked<typeof fs>;
mockedFs.mkdir = jest.fn();
mockedFs.writeFile = jest.fn();
mockedFs.readFile = jest.fn();
mockedFs.unlink = jest.fn();

describe('TirionHand', () => {
  let tirionHand: TirionHand;
  let ledger: Ledger;
  let stateMachine: MutantStateMachine;
  let config: Config;
  let runDir: string;

  beforeEach(async () => {
    // Create unique temp directory for each test to prevent pollution
    const tempDir = mkdtempSync(path.join(__dirname, 'temp-tirion-worker-'));
    runDir = tempDir;
    await fs.mkdir(runDir, { recursive: true });

    // Mock ledger
    ledger = {
      initialize: jest.fn(),
      writeEvent: jest.fn(),
    } as any;

    // Mock state machine
    stateMachine = {
      getBatch: jest.fn() as jest.MockedFunction<(batchId: string) => any>,
    } as any;

    // Mock config
    config = {
      getTirion: jest.fn(() => ({
        timeout: 300,
        maxModelRequests: 50,
        sessionCostCapUsd: 10,
        permissionMode: 'fail-on-ask',
        allowedNetworkHosts: [],
        envAllowlist: [],
      })),
      getVortex: () => ({ enabled: false }),
    } as any;

    tirionHand = new TirionHand(ledger, stateMachine, config, runDir);
  });

  afterEach(async () => {
    await rmSync(runDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize with provided parameters', () => {
      expect(tirionHand).toBeDefined();
      expect(ledger).toBeDefined();
      expect(stateMachine).toBeDefined();
      expect(config).toBeDefined();
      expect(runDir).toBeDefined();
    });
  });

  describe('invoke', () => {
    const batchId = 'test-batch-123';
    const workOrder = 'Test work order content';
    const mockBatch = {
      mutantIds: ['mutant-1', 'mutant-2'],
    };

    beforeEach(() => {
      (stateMachine.getBatch as jest.MockedFunction<(batchId: string) => any>).mockReturnValue(mockBatch);
    });

    it('should throw error when batch not found', async () => {
      (stateMachine.getBatch as jest.MockedFunction<(batchId: string) => any>).mockReturnValue(null);

      await expect(tirionHand.invoke(batchId, workOrder)).rejects.toThrow(
        `Batch ${batchId} not found`
      );
    });

    it('should handle command execution failure', async () => {
      const mockProcess = {
        stdout: { on: jest.fn() },
        stderr: { on: jest.fn((_, callback) => callback('Command failed')) },
        on: jest.fn((event, callback) => {
          if (event === 'close') callback(1);
        }),
      };

      mockedSpawn.mockReturnValue(mockProcess as any);

      await expect(tirionHand.invoke(batchId, workOrder)).rejects.toThrow(
        'Command failed with exit code 1'
      );

      expect(ledger.writeEvent).toHaveBeenCalledWith('tirion_finished', {
        batchId,
        exitCode: -1,
        classification: 'error',
        error: expect.stringContaining('Command failed'),
      }, 'mutant-1,mutant-2');
    });
  });

  describe('executeCommand', () => {
    it('should execute command successfully', async () => {
      const mockProcess = {
        stdout: { on: jest.fn((_, callback) => callback('output')) },
        stderr: { on: jest.fn((_, callback) => callback('error')) },
        on: jest.fn((event, callback) => {
          if (event === 'close') callback(0);
        }),
      };

      mockedSpawn.mockReturnValue(mockProcess as any);

      const result = await tirionHand['executeCommand']('test command', {}, 10);

      expect(result).toEqual({
        code: 0,
        stdout: 'output',
        stderr: 'error',
      });
    });

    it('should handle command failure', async () => {
      const mockProcess = {
        stdout: { on: jest.fn() },
        stderr: { on: jest.fn((_, callback) => callback('command failed')) },
        on: jest.fn((event, callback) => {
          if (event === 'close') callback(1);
        }),
      };

      mockedSpawn.mockReturnValue(mockProcess as any);

      await expect(tirionHand['executeCommand']('test command', {}, 10)).rejects.toThrow(
        'Command failed with exit code 1'
      );
    });

    it('should handle process spawn error', async () => {
      mockedSpawn.mockImplementation(() => {
        throw new Error('Spawn failed');
      });

      await expect(tirionHand['executeCommand']('test command', {}, 10)).rejects.toThrow(
        'Spawn failed'
      );
    });

    it.skip('should handle timeout and call process.kill when available', async () => { // TODO
      const mockProcess = {
        stdout: { on: jest.fn() },
        stderr: { on: jest.fn() },
        on: jest.fn((event, callback) => {
          // Don't call close to simulate timeout
        }),
      };

      mockedSpawn.mockReturnValue(mockProcess as any);
      
      // Mock process.kill to track if it's called
      (process as any).kill.mockImplementation(() => {});
      
      // Set a shorter timeout for testing
      const promise = tirionHand['executeCommand']('test command', {}, 1);
      
      // Wait for timeout to trigger
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      await expect(promise).rejects.toThrow('Command timed out after 1 seconds');
      expect((process as any).kill).toHaveBeenCalledWith('SIGTERM');
    });

    it.skip('should handle timeout when process.kill is not available', async () => { // TODO
      const mockProcess = {
        stdout: { on: jest.fn() },
        stderr: { on: jest.fn() },
        on: jest.fn((event, callback) => {
          // Don't call close to simulate timeout
        }),
      };

      mockedSpawn.mockReturnValue(mockProcess as any);
      
      // Mock process.kill as undefined
      (process as any).kill = undefined;
      
      // Set a shorter timeout for testing
      const promise = tirionHand['executeCommand']('test command', {}, 1);
      
      // Wait for timeout to trigger
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      await expect(promise).rejects.toThrow('Command timed out after 1 seconds');
      expect((process as any).kill).toBeUndefined();
    });
  });

  describe('parseResult', () => {
    it('should successfully parse valid result file', async () => {
      const mockResult = {
        exitCode: 0,
        classification: 'success',
      };
      mockedFs.readFile.mockResolvedValue(JSON.stringify(mockResult));

      const result = await tirionHand['parseResult']('test-result.json');

      expect(result).toEqual(mockResult);
    });

    it('should handle file read error', async () => {
      mockedFs.readFile.mockRejectedValue(new Error('File not found'));

      await expect(tirionHand['parseResult']('test-result.json')).rejects.toThrow(
        'Failed to parse Tirion result file'
      );
    });

    it('should handle JSON parse error', async () => {
      mockedFs.readFile.mockResolvedValue('invalid json');

      await expect(tirionHand['parseResult']('test-result.json')).rejects.toThrow(
        'Failed to parse Tirion result file'
      );
    });
  });

  describe('validateResult', () => {
    const batchId = 'test-batch-123';
    const mockBatch = { mutantIds: ['mutant-1'] };

    beforeEach(() => {
      (stateMachine.getBatch as jest.MockedFunction<(batchId: string) => any>).mockReturnValue(mockBatch);
    });

    it('should validate successful result', async () => {
      const result = {
        exitCode: 0,
        approval_bypass: false,
        budget_cap: false,
      };

      const validation = await tirionHand.validateResult(result, batchId);

      expect(validation.valid).toBe(true);
    });

    it('should reject non-zero exit code', async () => {
      const result = {
        exitCode: 1,
        approval_bypass: false,
        budget_cap: false,
      };

      const validation = await tirionHand.validateResult(result, batchId);

      expect(validation.valid).toBe(false);
      expect(validation.reason).toBe('Non-zero exit code: 1');
    });

    it('should reject approval bypass', async () => {
      const result = {
        exitCode: 0,
        approval_bypass: true,
        budget_cap: false,
      };

      const validation = await tirionHand.validateResult(result, batchId);

      expect(validation.valid).toBe(false);
      expect(validation.reason).toBe('Approval bypass detected');
    });

    it('should reject budget cap', async () => {
      const result = {
        exitCode: 0,
        approval_bypass: false,
        budget_cap: true,
      };

      const validation = await tirionHand.validateResult(result, batchId);

      expect(validation.valid).toBe(false);
      expect(validation.reason).toBe('Budget cap reached');
    });

    it('should handle Vortex verdict', async () => {
      const result = {
        exitCode: 0,
        approval_bypass: false,
        budget_cap: false,
        vortex: {
          guide: ['test-guide'],
          verify: ['test-verify'],
          solve: ['test-solve'],
        },
      };

      await tirionHand.validateResult(result, batchId);

      expect(ledger.writeEvent).toHaveBeenCalledWith('vortex_verdict' as any, {
        batchId,
        guide: 1,
        verify: 1,
        solve: 1,
      }, 'mutant-1');
    });

    it('should reject when batch not found', async () => {
      (stateMachine.getBatch as jest.MockedFunction<(batchId: string) => any>).mockReturnValue(null);

      const result = {
        exitCode: 0,
        approval_bypass: false,
        budget_cap: false,
      };

      const validation = await tirionHand.validateResult(result, batchId);

      expect(validation.valid).toBe(false);
      expect(validation.reason).toBe(`Batch ${batchId} not found`);
    });
  });

  describe('cleanup', () => {
    const batchId = 'test-batch-123';

    it('should cleanup files successfully', async () => {
      mockedFs.unlink.mockResolvedValue();

      await tirionHand.cleanup(batchId);

      expect(mockedFs.unlink).toHaveBeenCalledWith(
        path.join(runDir, 'artifacts', `${batchId}.work-order.md`)
      );
      expect(mockedFs.unlink).toHaveBeenCalledWith(
        path.join(runDir, 'artifacts', `${batchId}.tirion-result.json`)
      );
    });

    it('should handle cleanup errors gracefully', async () => {
      mockedFs.unlink.mockRejectedValue(new Error('File not found'));

      await expect(tirionHand.cleanup(batchId)).resolves.not.toThrow();
    });
  });

  describe('checkTirionSetup', () => {
    it('should validate successful Tirion setup', async () => {
      const executeCommandSpy = jest.fn()
        .mockResolvedValueOnce({ stdout: 'tirion 1.0.0' })
        .mockResolvedValueOnce({ stdout: 'Tirion setup is healthy' });
      tirionHand['executeCommand'] = executeCommandSpy;

      const result = await tirionHand.checkTirionSetup();

      expect(result.valid).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('should detect missing Tirion installation', async () => {
      const executeCommandSpy = jest.fn()
        .mockResolvedValueOnce({ stdout: '' })
        .mockRejectedValueOnce(new Error('Command not found'));
      tirionHand['executeCommand'] = executeCommandSpy;

      const result = await tirionHand.checkTirionSetup();

      expect(result.valid).toBe(false);
      expect(result.issues).toContain('Tirion doctor failed: Command not found');
    });

    it('should detect permission issues', async () => {
      const executeCommandSpy = jest.fn()
        .mockResolvedValueOnce({ stdout: 'tirion 1.0.0' })
        .mockResolvedValueOnce({ stdout: 'permission issues detected' });
      tirionHand['executeCommand'] = executeCommandSpy;

      const result = await tirionHand.checkTirionSetup();

      expect(result.valid).toBe(false);
      expect(result.issues).toContain('Permission issues detected in Tirion setup');
    });

    it('should detect Vortex setup issues when enabled', async () => {
      config.getVortex = () => ({
        enabled: true,
        tokenEnvVar: 'TIRION_VORTEX_TOKEN',
        cloudEnvVar: 'TIRION_VORTEX_CLOUD',
        organizationEnvVar: 'TIRION_VORTEX_ORGANIZATION',
        projectEnvVar: 'TIRION_VORTEX_PROJECT',
      });

      const executeCommandSpy = jest.fn()
        .mockResolvedValueOnce({ stdout: 'tirion 1.0.0' })
        .mockResolvedValueOnce({ stdout: 'Tirion setup is healthy' })
        .mockRejectedValueOnce(new Error('Vortex token missing'));
      tirionHand['executeCommand'] = executeCommandSpy;

      const result = await tirionHand.checkTirionSetup();

      expect(result.valid).toBe(false);
      expect(result.issues).toContain('Vortex token not found in environment variable TIRION_VORTEX_TOKEN');
    });
  });
});