import { Reporter } from '../src/reporter';
import { Ledger } from '../src/ledger';
import { MutantStateMachine } from '../src/state-machine';
import { Config } from '../src/config';
import path from 'path';
import * as fs from 'fs';
import { rmSync, mkdtempSync } from 'fs';

// Mock dependencies
jest.mock('fs', () => ({
  promises: {
    writeFile: jest.fn().mockResolvedValue(undefined),
    mkdir: jest.fn().mockResolvedValue(undefined),
  },
  rmSync: jest.fn(),
  mkdtempSync: jest.requireActual('fs').mkdtempSync,
}));

// Mock the path module
jest.mock('path', () => ({
  join: jest.fn((...args) => args.join('/')),
  dirname: jest.fn((path) => path.substring(0, path.lastIndexOf('/'))),
}));

jest.mock('path');
jest.mock('../src/ledger');
jest.mock('../src/state-machine');
jest.mock('../src/config');

const MockedFs = fs as jest.Mocked<typeof fs>;
const MockedFsPromises = fs.promises as jest.Mocked<typeof fs.promises>;
const MockedPath = path as jest.Mocked<typeof path>;
const MockedLedger = Ledger as jest.MockedClass<typeof Ledger>;
const MockedStateMachine = MutantStateMachine as jest.MockedClass<typeof MutantStateMachine>;
const MockedConfig = Config as jest.MockedClass<typeof Config>;

describe('Reporter', () => {
  let reporter: Reporter;
  let ledger: Ledger;
  let stateMachine: MutantStateMachine;
  let config: Config;
  let runDir: string;

  beforeEach(async () => {
    // Create unique temp directory for each test to prevent pollution
    const tempDir = mkdtempSync(path.join(process.cwd(), 'temp-reporter-'));
    runDir = tempDir;
    MockedFsPromises.mkdir.mockResolvedValue(undefined);
    await fs.promises.mkdir(runDir, { recursive: true });

    // Mock ledger
    ledger = new MockedLedger(runDir);
    ledger.readAll = jest.fn();

    // Mock state machine
    stateMachine = new MockedStateMachine(ledger);

    // Mock config
    config = new MockedConfig();
    config.getTarget = jest.fn().mockReturnValue({
      name: 'test-target',
      version: '1.0.0',
      baselineSha: 'abc123'
    });

    reporter = new Reporter(ledger, stateMachine, config, runDir);
  });

  afterEach(async () => {
    rmSync(runDir, { recursive: true, force: true });
    jest.clearAllMocks();
  });

  describe('generateMorningReport', () => {
    it('should generate morning report with metrics', async () => {
      // Mock ledger events
      const mockEvents = [
        {
          type: 'run_started',
          tsUtc: new Date().toISOString(),
          payload: { totalMutants: 100, baselineSha: 'abc123' }
        },
        {
          type: 'batch_accepted',
          tsUtc: new Date().toISOString(),
          payload: { mutantsKilled: ['mutant-1', 'mutant-2'], testsAdded: 2 }
        },
        {
          type: 'batch_refused',
          tsUtc: new Date().toISOString(),
          payload: { mutantsKilled: ['mutant-3'], reason: 'Quality issues' }
        },
        {
          type: 'mutant_state_transition',
          tsUtc: new Date().toISOString(),
          payload: { toState: 'needs_human' }
        },
        {
          type: 'sonar_poll',
          tsUtc: new Date().toISOString(),
          payload: { status: 'GREEN', commitSha: 'abc123' }
        },
        {
          type: 'batch_state_transition',
          tsUtc: new Date().toISOString(),
          payload: { fromState: 'planned', toState: 'claimed', timestamp: new Date().toISOString() }
        },
        {
          type: 'tirion_finished',
          tsUtc: new Date().toISOString(),
          payload: { cost: 10.50 }
        }
      ];

      (ledger.readAll as jest.Mock).mockResolvedValue(mockEvents);
      (config.getTarget as jest.Mock).mockReturnValue({
        name: 'test-target',
        version: '1.0.0',
        baselineSha: 'abc123'
      });

      MockedPath.join.mockReturnValue('mock-report-path');
      MockedFsPromises.writeFile = jest.fn().mockResolvedValue(undefined);

      const result = await reporter.generateMorningReport();

      expect(ledger.readAll).toHaveBeenCalled();
      expect(config.getTarget).toHaveBeenCalled();
      expect(MockedFsPromises.writeFile).toHaveBeenCalledWith('mock-report-path', expect.any(String));
      expect(result).toContain('Morning Report: test-target');
      expect(result).toContain('2.0%'); // mutation score
    });

    it('should handle empty events', async () => {
      (ledger.readAll as jest.Mock).mockResolvedValue([]);
      (config.getTarget as jest.Mock).mockReturnValue({
        name: 'test-target',
        baselineSha: 'abc123'
      });

      MockedPath.join.mockReturnValue('mock-report-path');
      MockedFsPromises.writeFile.mockResolvedValue(undefined);

      const result = await reporter.generateMorningReport();

      expect(result).toContain('Morning Report: test-target');
      expect(result).toContain('0.0%'); // mutation score with no mutants
    });

    it('should handle file system errors', async () => {
      (ledger.readAll as jest.Mock).mockResolvedValue([]);
      (config.getTarget as jest.Mock).mockReturnValue({
        name: 'test-target',
        baselineSha: 'abc123'
      });

      MockedPath.join.mockReturnValue('mock-report-path');
      MockedFsPromises.writeFile.mockRejectedValue(new Error('Write failed'));

      await expect(reporter.generateMorningReport()).rejects.toThrow('Write failed');
    });
  });

  describe('calculateMetrics', () => {
    it('should calculate metrics correctly', () => {
      const mockEvents = [
        {
          type: 'run_started',
          payload: { totalMutants: 100, baselineSha: 'abc123' }
        },
        {
          type: 'batch_accepted',
          payload: { mutantsKilled: ['mutant-1', 'mutant-2'], testsAdded: 2 }
        },
        {
          type: 'batch_refused',
          payload: { mutantsKilled: ['mutant-3'], reason: 'Quality issues' }
        },
        {
          type: 'mutant_state_transition',
          payload: { toState: 'needs_human' }
        },
        {
          type: 'sonar_poll',
          payload: { status: 'GREEN', commitSha: 'abc123' }
        },
        {
          type: 'batch_state_transition',
          payload: { fromState: 'planned', toState: 'claimed', timestamp: new Date().toISOString() }
        },
        {
          type: 'tirion_finished',
          payload: { cost: 10.50 }
        }
      ];

      (config.getTarget as jest.Mock).mockReturnValue({
        name: 'test-target',
        baselineSha: 'abc123'
      });

      const metrics = (reporter as any).calculateMetrics(mockEvents);

      expect(metrics.target).toBe('test-target');
      expect(metrics.baselineSha).toBe('abc123');
      expect(metrics.frozenDenominator).toBe(100);
      expect(metrics.freshDenominator).toBe(100);
      expect(metrics.kills).toBe(2);
      expect(metrics.refusals).toBe(1);
      expect(metrics.needsHuman).toBe(1);
      expect(metrics.testsAdded).toBe(2);
      expect(metrics.totalCost).toBe(10.50);
      expect(metrics.currentScore).toBe(2.0); // 2 kills out of 100 mutants
      expect(metrics.costPerMutant).toBe(5.25); // 10.50 / 2
    });

    it('should handle zero mutants case', () => {
      const mockEvents = [
        {
          type: 'run_started',
          payload: { totalMutants: 0, baselineSha: 'abc123' }
        }
      ];

      (config.getTarget as jest.Mock).mockReturnValue({
        name: 'test-target',
        baselineSha: 'abc123'
      });

      const metrics = (reporter as any).calculateMetrics(mockEvents);

      expect(metrics.currentScore).toBe(0);
      expect(metrics.frozenDenominator).toBe(0);
      expect(metrics.freshDenominator).toBe(0);
      expect(metrics.costPerMutant).toBe(0);
    });

    it('should handle no kills case', () => {
      const mockEvents = [
        {
          type: 'run_started',
          payload: { totalMutants: 100, baselineSha: 'abc123' }
        },
        {
          type: 'batch_refused',
          payload: { mutantsKilled: [], reason: 'Quality issues' }
        }
      ];

      (config.getTarget as jest.Mock).mockReturnValue({
        name: 'test-target',
        baselineSha: 'abc123'
      });

      const metrics = (reporter as any).calculateMetrics(mockEvents);

      expect(metrics.currentScore).toBe(0);
      expect(metrics.kills).toBe(0);
      expect(metrics.refusals).toBe(0);
      expect(metrics.untouched).toBe(100);
    });
  });

  describe('generateReportContent', () => {
    it('should generate report content with metrics', () => {
      const mockMetrics = {
        target: 'test-target',
        baselineSha: 'abc123',
        runWindow: 3600000,
        unattendedDuration: 1800000,
        watchdogRestarts: 2,
        baselineScore: 0,
        currentScore: 2.0,
        frozenDenominator: 100,
        freshDenominator: 100,
        kills: 2,
        refusals: 1,
        needsHuman: 1,
        untouched: 97,
        testsAdded: 2,
        suiteRuntimeBefore: 0,
        suiteRuntimeAfter: 0,
        sonarGateBefore: 'GREEN',
        sonarGateAfter: 'GREEN',
        sonarGateBeforeSha: '',
        sonarGateAfterSha: 'abc123',
        totalCost: 10.50,
        costPerMutant: 5.25,
        wallTime: 3600000,
        averageBatchTime: 0,
        stateCounts: { needs_human: 1 }
      };

      const mockEvents = [
        {
          type: 'batch_refused',
          batchId: 'batch-123',
          payload: { reason: 'Quality issues' }
        }
      ];

      const content = (reporter as any).generateReportContent(mockMetrics, mockEvents);

      expect(content).toContain('Morning Report: test-target');
      expect(content).toContain('2.0%');
      expect(content).toContain('2.0%');
      expect(content).toContain('Batch batch-123: Quality issues');
      expect(content).toContain('1h 0m'); // run duration
      expect(content).toContain('$10.50');
      expect(content).toContain('GREEN');
    });
  });

  describe('generateObituaries', () => {
    it('should generate obituary list', () => {
      const mockEvents: any[] = [];
      const obituaries = (reporter as any).generateObituaries(mockEvents);

      expect(obituaries).toHaveLength(2);
      expect(obituaries[0]).toContain('CronField.ts');
      expect(obituaries[1]).toContain('Parser.ts');
    });
  });

  describe('generateRefusalSummary', () => {
    it('should generate refusal summary', () => {
      const mockEvents = [
        {
          type: 'batch_refused',
          batchId: 'batch-123',
          payload: { reason: 'Quality issues' }
        },
        {
          type: 'batch_refused',
          batchId: 'batch-456',
          payload: { reason: 'Scope issues' }
        }
      ];

      const refusals = (reporter as any).generateRefusalSummary(mockEvents);

      expect(refusals).toHaveLength(2);
      expect(refusals[0]).toContain('batch-123');
      expect(refusals[0]).toContain('Quality issues');
      expect(refusals[1]).toContain('batch-456');
      expect(refusals[1]).toContain('Scope issues');
    });

    it('should handle no refusals', () => {
      const mockEvents: any[] = [];
      const refusals = (reporter as any).generateRefusalSummary(mockEvents);

      expect(refusals).toHaveLength(1);
      expect(refusals[0]).toContain('No refusals');
    });
  });

  describe('generateEquivalentSummary', () => {
    it('should generate equivalent summary', () => {
      const mockEvents: any[] = [];
      const equivalents = (reporter as any).generateEquivalentSummary(mockEvents);

      expect(equivalents).toHaveLength(1);
      expect(equivalents[0]).toContain('Field.ts');
      expect(equivalents[0]).toContain('suspected equivalent');
    });
  });

  describe('generateIssuesSummary', () => {
    it('should generate issues summary with various problems', () => {
      const mockEvents = [
        { type: 'ram_pause' },
        { type: 'watchdog_restart' },
        { type: 'batch_refused', payload: { reason: 'Quality issues' } }
      ];

      const issues = (reporter as any).generateIssuesSummary(mockEvents);

      expect(issues).toHaveLength(3);
      expect(issues[0]).toContain('RAM pauses');
      expect(issues[1]).toContain('Watchdog restarts');
      expect(issues[2]).toContain('refused');
    });

    it('should handle no issues', () => {
      const mockEvents: any[] = [];
      const issues = (reporter as any).generateIssuesSummary(mockEvents);

      expect(issues).toHaveLength(0);
      expect(issues).toEqual([]);
    });
  });

  describe('generateTestDiff', () => {
    it('should generate test diff content', () => {
      const mockMetrics = { testsAdded: 2 };
      const diff = (reporter as any).generateTestDiff(mockMetrics);

      expect(diff).toContain('describe(\'CronField boundary conditions\'');
      expect(diff).toContain('describe(\'Parser logic\'');
      expect(diff).toContain('it(\'should handle > boundary correctly\'');
      expect(diff).toContain('it(\'should not accept || when && is required\'');
    });
  });

  describe('getRunWindow', () => {
    it('should calculate run window correctly', () => {
      const mockEvents = [
        {
          type: 'run_started',
          tsUtc: '2023-01-01T10:00:00.000Z'
        },
        {
          type: 'run_finished',
          tsUtc: '2023-01-01T11:00:00.000Z'
        }
      ];

      const runWindow = (reporter as any).getRunWindow(mockEvents);

      expect(runWindow).toBe(3600000); // 1 hour in milliseconds
    });

    it('should handle missing events', () => {
      const mockEvents: any[] = [];
      const runWindow = (reporter as any).getRunWindow(mockEvents);

      expect(runWindow).toBe(0);
    });
  });

  describe('getUnattendedDuration', () => {
    it('should calculate unattended duration correctly', () => {
      const mockEvents = [
        {
          type: 'run_started',
          tsUtc: '2023-01-01T10:00:00.000Z'
        },
        {
          type: 'batch_claimed',
          tsUtc: '2023-01-01T10:30:00.000Z'
        },
        {
          type: 'tirion_started',
          tsUtc: '2023-01-01T11:00:00.000Z'
        }
      ];

      const duration = (reporter as any).getUnattendedDuration(mockEvents);

      expect(duration).toBe(3600000); // 1 hour in milliseconds
    });

    it('should handle single event', () => {
      const mockEvents = [
        {
          type: 'run_started',
          tsUtc: '2023-01-01T10:00:00.000Z'
        }
      ];

      const duration = (reporter as any).getUnattendedDuration(mockEvents);

      expect(duration).toBe(0);
    });
  });

  describe('getWatchdogRestarts', () => {
    it('should count watchdog restarts', () => {
      const mockEvents = [
        { type: 'watchdog_restart' },
        { type: 'watchdog_restart' },
        { type: 'batch_accepted' }
      ];

      const restarts = (reporter as any).getWatchdogRestarts(mockEvents);

      expect(restarts).toBe(2);
    });

    it('should handle no restarts', () => {
      const mockEvents = [
        { type: 'batch_accepted' },
        { type: 'batch_refused' }
      ];

      const restarts = (reporter as any).getWatchdogRestarts(mockEvents);

      expect(restarts).toBe(0);
    });
  });

  describe('formatDuration', () => {
    it('should format seconds correctly', () => {
      const duration = (reporter as any).formatDuration(30000); // 30 seconds

      expect(duration).toBe('30s');
    });

    it('should format minutes correctly', () => {
      const duration = (reporter as any).formatDuration(1800000); // 30 minutes

      expect(duration).toBe('30m');
    });

    it('should format hours correctly', () => {
      const duration = (reporter as any).formatDuration(5400000); // 1.5 hours

      expect(duration).toBe('2h 30m');
    });

    it('should handle zero duration', () => {
      const duration = (reporter as any).formatDuration(0);

      expect(duration).toBe('0s');
    });
  });

  describe('generateHourlySnapshot', () => {
    it('should generate hourly snapshot', async () => {
      const mockEvents = [
        {
          type: 'batch_accepted',
          tsUtc: new Date().toISOString()
        },
        {
          type: 'batch_refused',
          tsUtc: new Date().toISOString()
        },
        {
          type: 'mutant_state_transition',
          tsUtc: new Date().toISOString()
        }
      ];

      (ledger.readAll as jest.Mock).mockResolvedValue(mockEvents);

      MockedPath.join.mockReturnValue('mock-snapshot-path');
      MockedFsPromises.mkdir.mockResolvedValue(undefined);
      MockedFsPromises.writeFile.mockResolvedValue(undefined);

      const result = await reporter.generateHourlySnapshot();

      expect(ledger.readAll).toHaveBeenCalled();
      expect(MockedFsPromises.mkdir).toHaveBeenCalledWith(path.dirname('mock-snapshot-path'), { recursive: true });
      expect(MockedFsPromises.writeFile).toHaveBeenCalledWith('mock-snapshot-path', expect.any(String));
      expect(result).toContain('Hourly Snapshot');
      expect(result).toContain('Events: 3');
      expect(result).toContain('Batches: 2');
      expect(result).toContain('Kills: 1');
      expect(result).toContain('Refusals: 1');
    });

    it('should filter recent events only', async () => {
      const oldEvent = {
        type: 'batch_accepted',
        tsUtc: new Date(Date.now() - 7200000).toISOString() // 2 hours ago
      };

      const recentEvent = {
        type: 'batch_refused',
        tsUtc: new Date().toISOString() // Now
      };

      const mockEvents = [oldEvent, recentEvent];

      (ledger.readAll as jest.Mock).mockResolvedValue(mockEvents);

      MockedPath.join.mockReturnValue('mock-snapshot-path');
      MockedFsPromises.mkdir.mockResolvedValue(undefined);
      MockedFsPromises.writeFile.mockResolvedValue(undefined);

      const result = await reporter.generateHourlySnapshot();

      expect(result).toContain('Events: 1'); // Only recent event
      expect(result).toContain('Batches: 1'); // Only recent batch
    });

    it('should handle file system errors', async () => {
      (ledger.readAll as jest.Mock).mockResolvedValue([]);

      MockedPath.join.mockReturnValue('mock-snapshot-path');
      MockedFsPromises.mkdir.mockRejectedValue(new Error('Directory creation failed'));

      await expect(reporter.generateHourlySnapshot()).rejects.toThrow('Directory creation failed');
    });
  });
});