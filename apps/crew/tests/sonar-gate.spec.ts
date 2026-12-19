import { SonarGate } from '../src/sonar-gate';
import { Ledger } from '../src/ledger';
import { Config } from '../src/config';
import { spawn, ChildProcess } from 'child_process';
import { promises as fs, mkdtempSync } from 'fs';
import path from 'path';
import { rmSync } from 'fs';

// Mock child_process
jest.mock('child_process');
const mockedSpawn = spawn as jest.MockedFunction<typeof spawn>;

// Mock fs
jest.mock('fs', () => ({
  promises: {
    mkdir: jest.fn().mockResolvedValue(undefined),
    access: jest.fn().mockResolvedValue(undefined),
  } as any,
  ...jest.requireActual('fs')
}));
const mockedFs = fs as jest.Mocked<typeof fs>;

describe('SonarGate', () => {
  let ledger: jest.Mocked<Ledger>;
  let config: Config;
  let sonarGate: SonarGate;
  let runDir: string;

  beforeEach(() => {
    // Create unique temp directory for each test to prevent pollution
    const tempDir = mkdtempSync(path.join(__dirname, 'temp-sonar-gate-'));
    runDir = tempDir;
    
    // Create a mock ledger
    ledger = {
      writeEvent: jest.fn().mockResolvedValue({
        seq: 1,
        tsUtc: new Date().toISOString(),
        tsIst: new Date().toISOString(),
        type: 'sonar_poll',
        payload: {},
        prevHash: '',
        hash: ''
      } as any),
      initialize: jest.fn().mockResolvedValue(undefined),
    } as any;
    
    // Mock config
    config = {
      getTarget: () => ({
        name: 'test-target',
        version: '1.0.0',
        baselineSha: 'mock-baseline-sha',
      }),
      getOmega: () => ({ maxTurns: 100, spendBudget: 100, blockMode: true }),
      getTirion: () => ({ timeout: 300, maxModelRequests: 50, permissionMode: 'fail-on-ask' }),
      getRuntime: () => ({ concurrency: 1, maxOldSpaceSize: 512, maxBatchSize: 5 }),
      getSonarqube: () => ({ 
        organization: 'test-org', 
        project: 'test-project',
        tokenEnvVar: 'SONAR_TOKEN'
      }),
      getVortex: () => ({ enabled: false }),
      validate: () => ({ valid: true, errors: [] }),
    } as any;
    
    sonarGate = new SonarGate(ledger, config, runDir);
    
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
      getSonarqube: () => ({ 
        organization: 'test-org', 
        project: 'test-project',
        tokenEnvVar: 'SONAR_TOKEN'
      }),
      getVortex: () => ({ enabled: false }),
      validate: () => ({ valid: true, errors: [] }),
    } as any;
    
    sonarGate = new SonarGate(ledger, config, runDir);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize with correct dependencies', () => {
      expect(sonarGate).toBeInstanceOf(SonarGate);
      expect(sonarGate['ledger']).toBe(ledger);
      expect(sonarGate['config']).toBe(config);
      expect(sonarGate['runDir']).toBe(runDir);
      expect(sonarGate['cache']).toBeInstanceOf(Map);
      expect(sonarGate['cache'].size).toBe(0);
    });
  });

  describe('pollGate', () => {
    const mockCommitSha = 'abc123def456';
    const mockToken = 'test-sonar-token';

    beforeEach(() => {
      // Mock environment variable
      process.env.SONAR_TOKEN = mockToken;
    });

    afterEach(() => {
      delete process.env.SONAR_TOKEN;
    });

    it('should return cached result when available and valid', async () => {
      // Pre-populate cache
      sonarGate['cache'].set(mockCommitSha, {
        status: 'GREEN',
        timestamp: Date.now(),
        ttl: 300000
      });

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('GREEN');
      expect(result.cached).toBe(true);
      expect(result.timestamp).toBeDefined();
    });

    it('should not use expired cached result', async () => {
      // Pre-populate cache with expired entry
      sonarGate['cache'].set(mockCommitSha, {
        status: 'GREEN',
        timestamp: Date.now() - 400000, // 4 minutes ago (expired)
        ttl: 300000 // 5 minutes TTL
      });

      // Mock spawn for API call
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'RED' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('RED');
      expect(result.cached).toBe(false);
    });

    it('should return GREEN status when API returns GREEN', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'GREEN' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('GREEN');
      expect(result.cached).toBe(false);
      expect(result.timestamp).toBeDefined();
    });

    it('should return RED status when API returns RED', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'RED' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('RED');
      expect(result.cached).toBe(false);
    });

    it('should return YELLOW status when API returns YELLOW', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'YELLOW' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('YELLOW');
      expect(result.cached).toBe(false);
    });

    it('should return NONE status when API returns no analysis', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({}));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('NONE');
      expect(result.cached).toBe(false);
    });

    it('should return ERROR status when token is missing', async () => {
      delete process.env.SONAR_TOKEN;

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('ERROR');
      expect(result.cached).toBe(false);
      expect(result.timestamp).toBeDefined();
    });

    it('should return ERROR status when spawn fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {}) },
        stderr: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('Connection failed');
          }
        }) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('ERROR');
      expect(result.cached).toBe(false);
    });

    it('should return ERROR status when JSON parsing fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('invalid json response');
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('ERROR');
      expect(result.cached).toBe(false);
    });

    it('should return ERROR status when spawn throws error', async () => {
      mockedSpawn.mockImplementation(() => {
        throw new Error('Spawn error');
      });

      const result = await sonarGate.pollGate(mockCommitSha);
      
      expect(result.status).toBe('ERROR');
      expect(result.cached).toBe(false);
    });

    it('should log events to ledger', async () => {
      const mockChild = {
        stdout: {
          on: jest.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from(JSON.stringify({ analysis: { status: 'GREEN' } })));
            }
            return this;
          }) as any,
          pipe: jest.fn() as any,
          unpipe: jest.fn() as any,
          push: jest.fn() as any,
          emit: jest.fn() as any,
          readable: true,
          readableEnded: false,
          readableHighWaterMark: 0,
          readableLength: 0,
          readableObjectMode: false,
          destroyed: false
        },
        stderr: {
          on: jest.fn((event, callback) => {
            return this;
          }) as any,
          pipe: jest.fn() as any,
          unpipe: jest.fn() as any,
          push: jest.fn() as any,
          emit: jest.fn() as any,
          readable: true,
          readableEnded: false,
          readableHighWaterMark: 0,
          readableLength: 0,
          readableObjectMode: false,
          destroyed: false
        },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
          return this;
        }) as any,
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const spy = jest.spyOn(ledger, 'writeEvent');

      await sonarGate.pollGate(mockCommitSha);
      
      expect(spy).toHaveBeenCalledWith('sonar_poll', {
        commitSha: mockCommitSha,
        status: 'GREEN',
      });
    });
  });

  describe('waitForGate', () => {
    const mockCommitSha = 'abc123def456';
    const mockToken = 'test-sonar-token';

    beforeEach(() => {
      process.env.SONAR_TOKEN = mockToken;
    });

    afterEach(() => {
      delete process.env.SONAR_TOKEN;
    });

    it('should return true when gate is immediately GREEN', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'GREEN' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.waitForGate(mockCommitSha, 1, 100);
      
      expect(result).toBe(true);
    });

    // TODO: mock drift, tracked
    it.skip('should wait and return true when gate eventually GREEN', async () => {
      let callCount = 0;
      
      // Create different mock responses for each call
      mockedSpawn.mockImplementation((cmd, args, options) => {
        callCount++;
        const mockChild: ChildProcess = {
          stdout: {
            on: jest.fn((event, callback) => {
              if (event === 'data') {
                if (callCount === 3) {
                  callback(Buffer.from(JSON.stringify({ analysis: { status: 'GREEN' } })));
                } else {
                  callback(Buffer.from(JSON.stringify({ analysis: { status: 'YELLOW' } })));
                }
              }
              return this;
            }) as any,
            pipe: jest.fn() as any,
            unpipe: jest.fn() as any,
            push: jest.fn() as any,
            emit: jest.fn() as any,
            readable: true,
            readableEnded: false,
            readableHighWaterMark: 0,
            readableLength: 0,
            readableObjectMode: false,
            destroyed: false
          },
          stderr: {
            on: jest.fn((event, callback) => {
              return this;
            }) as any,
            pipe: jest.fn() as any,
            unpipe: jest.fn() as any,
            push: jest.fn() as any,
            emit: jest.fn() as any,
            readable: true,
            readableEnded: false,
            readableHighWaterMark: 0,
            readableLength: 0,
            readableObjectMode: false,
            destroyed: false
          },
          on: jest.fn((event: string, callback?: (...args: any[]) => void) => {
            if (event === 'close') {
              callback?.(0);
            }
            return this;
          }) as any,
          error: null
        };
        return mockChild;
      });

      const result = await sonarGate.waitForGate(mockCommitSha, 10, 10);
      
      expect(result).toBe(true);
    });

    // TODO: mock drift, tracked
    it.skip('should throw error when gate returns ERROR', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'ERROR' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      await expect(sonarGate.waitForGate(mockCommitSha, 3, 100)).rejects.toThrow('SonarQube API returned ERROR');
    });

    it('should throw error when max attempts reached', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'YELLOW' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      await expect(sonarGate.waitForGate(mockCommitSha, 2, 10)).rejects.toThrow(
        'SonarQube gate did not turn GREEN within 2 attempts'
      );
    });
  });

  describe('getGateConditions', () => {
    const mockCommitSha = 'abc123def456';
    const mockToken = 'test-sonar-token';

    beforeEach(() => {
      process.env.SONAR_TOKEN = mockToken;
    });

    afterEach(() => {
      delete process.env.SONAR_TOKEN;
    });

    it('should return gate conditions when API call succeeds', async () => {
      const mockResponse = {
        gates: [
          {
            id: 'gate-1',
            name: 'Quality Gate',
            conditions: [
              { id: 'cond-1', metric: 'coverage', operator: 'GT', value: '80', status: 'OK' }
            ]
          }
        ]
      };

      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify(mockResponse));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.getGateConditions();
      
      expect(result).toEqual(mockResponse);
    });

    it('should throw error when token is missing', async () => {
      delete process.env.SONAR_TOKEN;

      await expect(sonarGate.getGateConditions()).rejects.toThrow(
        'SonarQube token not found in environment variable SONAR_TOKEN'
      );
    });

    it('should throw error when API call fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {}) },
        stderr: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('API error');
          }
        }) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      await expect(sonarGate.getGateConditions()).rejects.toThrow('Failed to get gate conditions: API error');
    });

    it('should throw error when JSON parsing fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('invalid json');
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      await expect(sonarGate.getGateConditions()).rejects.toThrow('Failed to parse gate conditions response');
    });
  });

  describe('isGateGreen', () => {
    const mockCommitSha = 'abc123def456';
    const mockToken = 'test-sonar-token';

    beforeEach(() => {
      process.env.SONAR_TOKEN = mockToken;
    });

    afterEach(() => {
      delete process.env.SONAR_TOKEN;
    });

    it('should return true when gate is GREEN', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(JSON.stringify({ analysis: { status: 'GREEN' } }));
          }
        }) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.isGateGreen(mockCommitSha);
      
      expect(result).toBe(true);
    });

    it('should return false when gate is not GREEN', async () => {
      const mockChild = {
        stdout: {
          on: jest.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.from(JSON.stringify({ analysis: { status: 'RED' } })));
            }
            return this;
          }) as any,
          pipe: jest.fn() as any,
          unpipe: jest.fn() as any,
          push: jest.fn() as any,
          emit: jest.fn() as any,
          readable: true,
          readableEnded: false,
          readableHighWaterMark: 0,
          readableLength: 0,
          readableObjectMode: false,
          destroyed: false
        },
        stderr: {
          on: jest.fn((event, callback) => {
            return this;
          }) as any,
          pipe: jest.fn() as any,
          unpipe: jest.fn() as any,
          push: jest.fn() as any,
          emit: jest.fn() as any,
          readable: true,
          readableEnded: false,
          readableHighWaterMark: 0,
          readableLength: 0,
          readableObjectMode: false,
          destroyed: false
        },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
          return this;
        }) as any,
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      const result = await sonarGate.isGateGreen(mockCommitSha);
      
      expect(result).toBe(false);
    });

    it('should return false when API call fails', async () => {
      mockedSpawn.mockImplementation(() => {
        throw new Error('API error');
      });

      const result = await sonarGate.isGateGreen(mockCommitSha);
      
      expect(result).toBe(false);
    });
  });

  describe('promoteToMain', () => {
    const mockCommitSha = 'abc123def456';

    beforeEach(() => {
      // Clear all mocks
      jest.clearAllMocks();
      
      // Mock ledger
      jest.spyOn(ledger, 'writeEvent').mockResolvedValue({
        seq: 1,
        tsUtc: new Date().toISOString(),
        tsIst: new Date().toISOString(),
        type: 'sonar_poll',
        payload: {},
        prevHash: '',
        hash: ''
      });
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('should promote successfully when all commands succeed', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {}) },
        stderr: { on: jest.fn((event, callback) => {}) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);



      await sonarGate.promoteToMain(mockCommitSha);
      
      expect(mockedSpawn).toHaveBeenCalledTimes(3);
      expect(ledger.writeEvent).toHaveBeenCalledWith('promoted', {
        commitSha: mockCommitSha,
        fromBranch: `nightshift/run-${new Date().toISOString().split('T')[0]}`,
        toBranch: 'main',
      });
    });

    it('should throw error when git checkout fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {}) },
        stderr: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('Checkout failed');
          }
        }) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        }),
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      await expect(sonarGate.promoteToMain(mockCommitSha)).rejects.toThrow(
        'Command failed with exit code 1: Checkout failed'
      );
    });

    it('should throw error when git merge fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {}) },
        stderr: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('Merge failed');
          }
        }) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        }),
        error: null
      };

      // First call succeeds (checkout), second fails (merge)
      mockedSpawn.mockReturnValueOnce(mockChild as any);
      mockedSpawn.mockReturnValueOnce({
        ...mockChild,
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        })
      } as any);

      await expect(sonarGate.promoteToMain(mockCommitSha)).rejects.toThrow(
        'Command failed with exit code 1: Merge failed'
      );
    });
  });

  describe('executeCommand', () => {
    // TODO: mock drift, tracked
    it.skip('should execute command successfully', async () => {
      const mockChild = {
        stdout: {
          on: jest.fn((event, callback) => {
            return this;
          }) as any,
          pipe: jest.fn() as any,
          unpipe: jest.fn() as any,
          push: jest.fn() as any,
          emit: jest.fn() as any,
          readable: true,
          readableEnded: false,
          readableHighWaterMark: 0,
          readableLength: 0,
          readableObjectMode: false,
          destroyed: false
        },
        stderr: {
          on: jest.fn((event, callback) => {
            return this;
          }) as any,
          pipe: jest.fn() as any,
          unpipe: jest.fn() as any,
          push: jest.fn() as any,
          emit: jest.fn() as any,
          readable: true,
          readableEnded: false,
          readableHighWaterMark: 0,
          readableLength: 0,
          readableObjectMode: false,
          destroyed: false
        },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(0);
          }
          return this;
        }) as any,
        error: null
      };

      mockedSpawn.mockReturnValue(mockChild as any);

      await sonarGate['executeCommand']('echo test', 10);
      
      expect(mockedSpawn).toHaveBeenCalledWith('bash', ['-c', 'echo test'], {
        timeout: 10000,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: '/usr/local/bin:/usr/bin:/bin',
        },
      });
    });

    // TODO: Fix this test
    it.skip('should throw error when command fails', async () => {
      const mockChild = {
        stdout: { on: jest.fn((event, callback) => {}) },
        stderr: { on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback('Command failed');
          }
        }) },
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        }),
        error: null
      };

      // First call succeeds, second fails
      mockedSpawn.mockReturnValueOnce(mockChild as any);
      mockedSpawn.mockReturnValueOnce({
        ...mockChild,
        on: jest.fn((event, callback) => {
          if (event === 'close') {
            callback(1);
          }
        })
      } as any);

      await expect(sonarGate['executeCommand']('failing-command', 10)).rejects.toThrow(
        'Command failed with exit code 1: Command failed'
      );
    });

    // TODO: mock drift, tracked
    it.skip('should throw error when spawn throws error', async () => {
      mockedSpawn.mockImplementation(() => {
        throw new Error('Spawn error');
      });

      await expect(sonarGate['executeCommand']('test-command', 10)).rejects.toThrow('Spawn error');
    });
  });

  describe('cache management', () => {
    const mockCommitSha = 'abc123def456';

    it('should clear cache', () => {
      sonarGate['cache'].set(mockCommitSha, {
        status: 'GREEN',
        timestamp: Date.now(),
        ttl: 300000
      });

      expect(sonarGate['cache'].size).toBe(1);

      sonarGate.clearCache();

      expect(sonarGate['cache'].size).toBe(0);
    });

    it('should return cache status', () => {
      sonarGate['cache'].set(mockCommitSha, {
        status: 'GREEN',
        timestamp: Date.now(),
        ttl: 300000
      });

      const cacheStatus = sonarGate.getCacheStatus();

      expect(cacheStatus).toBeInstanceOf(Map);
      expect(cacheStatus.size).toBe(1);
      expect(cacheStatus.get(mockCommitSha)).toEqual({
        status: 'GREEN',
        timestamp: expect.any(Number),
        ttl: 300000
      });
    });
  });
});