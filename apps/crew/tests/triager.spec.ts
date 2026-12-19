import { Triager } from '../src/triager';
import { Ledger } from '../src/ledger';
import { MutantStateMachine, type MutantState } from '../src/state-machine';
import { Config } from '../src/config';
import path from 'path';
import { mkdir, rm } from 'fs/promises';
import { mkdtempSync } from 'fs';

describe('Triager', () => {
  let tempDir: string;
  let ledger: Ledger;
  let stateMachine: MutantStateMachine;
  let config: Config;
  let triager: Triager;

  beforeEach(async () => {
    // Create unique temp directory for each test to prevent pollution
    tempDir = mkdtempSync(path.join(__dirname, 'temp-triager-'));
    await mkdir(tempDir, { recursive: true });

    // Create real instances
    ledger = new Ledger(tempDir);
    await ledger.initialize();
    
    stateMachine = new MutantStateMachine(ledger);
    
    const configFile = path.join(tempDir, 'config.json');
    config = new Config(configFile);
    try {
      await config.load();
    } catch {
      await config.createDefault();
    }
    const defaultConfig = config.get();
    
    triager = new Triager(ledger, stateMachine, config, tempDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  });

  it('should create a Triager instance', () => {
    expect(triager).toBeInstanceOf(Triager);
  });

  it('should have start and stop methods', () => {
    expect(typeof triager.start).toBe('function');
    expect(typeof triager.stop).toBe('function');
  });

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

  it('should identify equivalent mutations', () => {
    const mutant = {
      mutatorName: 'StringLiteral',
      originalText: 'test',
      replacementText: 'test',
    };
    
    const result = triager['isEquivalentMutation'](mutant, 'const x = "test";');
    expect(result).toBe(true);
  });
});