import { Config } from '../src/config';
import { promises as fs, mkdtempSync } from 'fs';
import path from 'path';
import { rmSync, realpathSync } from 'fs';

// Mock the path module for isolated modules
jest.mock('path', () => ({
  join: jest.fn((...args) => args.join('/')),
  dirname: jest.fn((path) => path.substring(0, path.lastIndexOf('/'))),
}));

describe('Config', () => {
  let config: Config;
  let configPath: string;

  beforeEach(async () => {
    // Create unique temp directory for each test to prevent pollution
    const tempDir = mkdtempSync(path.join(process.cwd(), 'temp-config-'));
    configPath = path.join(tempDir, 'config.json');
    config = new Config(configPath);
  });

  afterEach(async () => {
    // Clean up the entire temp directory
    try {
      const dirPath = path.dirname(configPath);
      await rmSync(dirPath, { recursive: true, force: true });
    } catch (error) {
      // Directory might not exist, ignore cleanup errors
    }
  });

  describe('createDefault', () => {
    it('should create default configuration', async () => {
      const defaultConfig = await config.createDefault();
      
      expect(defaultConfig.target.name).toBe('cron-parser');
      expect(defaultConfig.target.version).toBe('1.0.0');
      expect(defaultConfig.omega.maxTurns).toBe(100);
      expect(defaultConfig.runtime.concurrency).toBe(1);
      expect(defaultConfig.runtime.maxOldSpaceSize).toBe(512);
    });

    it('should save default config to file', async () => {
      await config.createDefault();
      
      const fileExists = await fs.access(configPath).then(() => true).catch(() => false);
      expect(fileExists).toBe(true);
    });
  });

  describe('load', () => {
    beforeEach(async () => {
      const testConfig = {
        target: {
          name: 'test-target',
          version: '2.0.0',
          repoUrl: 'https://github.com/test/repo',
          baselineSha: 'test-sha',
          importDate: new Date().toISOString(),
          license: 'MIT',
          testCommand: 'npm test',
          typeCheckCommand: 'tsc --noEmit',
          buildCommand: 'npm run build',
          sourceDir: 'src',
          testDir: 'tests',
          coverageDir: 'coverage',
        },
        omega: {
          maxTurns: 50,
          spendBudget: 50,
          blockMode: false,
        },
        tirion: {
          timeout: 300,
          maxModelRequests: 50,
          sessionCostCapUsd: 10,
          permissionMode: 'fail-on-ask',
          allowedNetworkHosts: [],
          envAllowlist: [],
        },
        runtime: {
          concurrency: 1,
          maxOldSpaceSize: 256,
          ramThreshold: 512,
          maxBatchSize: 5,
          maxRetries: 3,
          runWindowHours: 24,
          budgetCapUsd: 100,
        },
        sonarqube: {
          organization: 'test-org',
          project: 'test-project',
          tokenEnvVar: 'SONAR_TOKEN',
          qualityGateConditions: {},
        },
        vortex: {
          enabled: false,
          tokenEnvVar: 'TIRION_VORTEX_TOKEN',
          cloudEnvVar: 'TIRION_CLOUD',
          organizationEnvVar: 'TIRION_ORG',
          projectEnvVar: 'TIRION_PROJECT',
        },
      };
      
      await fs.writeFile(configPath, JSON.stringify(testConfig, null, 2));
    });

    it('should load existing configuration', async () => {
      await config.load();
      
      expect(config.getTarget().name).toBe('test-target');
      expect(config.getTarget().version).toBe('2.0.0');
      expect(config.getOmega().maxTurns).toBe(50);
    });

    it('should throw error for invalid config', async () => {
      const invalidConfig = { invalid: 'config' };
      await fs.writeFile(configPath, JSON.stringify(invalidConfig, null, 2));
      
      await expect(config.load()).rejects.toThrow('Failed to load config');
    });
  });

  describe('validate', () => {
    beforeEach(async () => {
      await config.createDefault();
    });

    it('should validate correct configuration', () => {
      const validation = config.validate();
      
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should detect invalid concurrency', async () => {
      const invalidConfig = {
        ...config.get(),
        runtime: {
          ...config.getRuntime(),
          concurrency: 2, // Should be 1
        },
      };
      
      await fs.writeFile(configPath, JSON.stringify(invalidConfig, null, 2));
      await config.load();
      
      const validation = config.validate();
      
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain('Concurrency must be 1');
    });

    it('should detect invalid maxOldSpaceSize', async () => {
      const invalidConfig = {
        ...config.get(),
        runtime: {
          ...config.getRuntime(),
          maxOldSpaceSize: 1024, // Should be <= 512
        },
      };
      
      await fs.writeFile(configPath, JSON.stringify(invalidConfig, null, 2));
      await config.load();
      
      const validation = config.validate();
      
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain('maxOldSpaceSize must be <= 512MB');
    });
  });

  describe('getters', () => {
    beforeEach(async () => {
      await config.createDefault();
    });

    it('should return target configuration', () => {
      const target = config.getTarget();
      
      expect(target.name).toBe('cron-parser');
      expect(target.version).toBe('1.0.0');
      expect(target.baselineSha).toBe('pending');
    });

    it('should return omega configuration', () => {
      const omega = config.getOmega();
      
      expect(omega.maxTurns).toBe(100);
      expect(omega.spendBudget).toBe(100);
      expect(omega.blockMode).toBe(true);
    });

    it('should return runtime configuration', () => {
      const runtime = config.getRuntime();
      
      expect(runtime.concurrency).toBe(1);
      expect(runtime.maxOldSpaceSize).toBe(512);
      expect(runtime.maxBatchSize).toBe(5);
    });

    it('should return tirion configuration', () => {
      const tirion = config.getTirion();
      
      expect(tirion.timeout).toBe(300);
      expect(tirion.maxModelRequests).toBe(50);
      expect(tirion.permissionMode).toBe('fail-on-ask');
    });

    it('should return sonarqube configuration', () => {
      const sonarqube = config.getSonarqube();
      
      expect(sonarqube.organization).toBe('your-org');
      expect(sonarqube.project).toBe('mutant-night-crew');
      expect(sonarqube.tokenEnvVar).toBe('SONAR_TOKEN');
    });

    it('should return vortex configuration', () => {
      const vortex = config.getVortex();
      
      expect(vortex.enabled).toBe(false);
      expect(vortex.tokenEnvVar).toBe('TIRION_VORTEX_TOKEN');
    });
  });

  describe('save', () => {
    beforeEach(async () => {
      await config.createDefault();
    });

    it('should save configuration to file', async () => {
      const updatedConfig = {
        ...config.get(),
        target: {
          ...config.getTarget(),
          name: 'updated-name',
        },
      };
      
      config = new Config(configPath);
      (config as any).config = updatedConfig;
      
      await config.save();
      
      // Read back the file
      const fileContent = await fs.readFile(configPath, 'utf-8');
      const savedConfig = JSON.parse(fileContent);
      
      expect(savedConfig.target.name).toBe('updated-name');
    });
  });
});