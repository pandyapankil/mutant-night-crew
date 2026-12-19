import { Ledger, LedgerEvent } from '../src/ledger';
import { promises as fs, mkdtempSync } from 'fs';
import path from 'path';
import { rmSync } from 'fs';

// Mock the path module for isolated modules
jest.mock('path', () => ({
  join: jest.fn((...args) => args.join('/')),
  dirname: jest.fn((path) => path.substring(0, path.lastIndexOf('/'))),
}));

describe('Ledger', () => {
  let ledger: Ledger;
  let runDir: string;

  beforeEach(async () => {
    // Create unique temp directory for each test to prevent pollution
    const tempDir = mkdtempSync(path.join(process.cwd(), 'temp-ledger-'));
    runDir = tempDir;
    // Ensure ledger directory exists before Ledger writes
    await fs.mkdir(runDir, { recursive: true });
    ledger = new Ledger(runDir);
  });

  afterEach(async () => {
    await rmSync(runDir, { recursive: true, force: true });
  });

  describe('initialize', () => {
    it('should create initial ledger file', async () => {
      await ledger.initialize();
      
      const events = await ledger.readAll();
      expect(events).toHaveLength(1);
      expect(events[0].type).toBe('run_started');
      expect(events[0].seq).toBe(1);
    });

    it('should handle existing ledger file', async () => {
      // Create a mock ledger file
      const mockEvent: LedgerEvent = {
        seq: 1,
        tsUtc: new Date().toISOString(),
        tsIst: new Date().toISOString(),
        type: 'run_started',
        payload: { target: 'test' },
        prevHash: '',
        hash: 'mock-hash',
      };
      
      await fs.appendFile(path.join(runDir, 'ledger.jsonl'), JSON.stringify(mockEvent) + '\n');
      
      await ledger.initialize();
      
      const events = await ledger.readAll();
      expect(events).toHaveLength(1);
      expect(events[0].seq).toBe(1);
      expect(ledger['currentSeq']).toBe(1);
      expect(ledger['lastHash']).toBe('mock-hash');
    });
  });

  describe('writeEvent', () => {
    beforeEach(async () => {
      await ledger.initialize();
    });

    it('should write event to ledger', async () => {
      const event = await ledger.writeEvent('run_started', { data: 'test' });
      
      expect(event.seq).toBe(2);
      expect(event.type).toBe('run_started');
      expect(event.payload).toEqual({ data: 'test' });
      expect(event.hash).toBeDefined();
      expect(event.prevHash).toBeDefined();
    });

    it('should generate unique hashes', async () => {
      const event1 = await ledger.writeEvent('queue_built', { data: 'test1' });
      const event2 = await ledger.writeEvent('tirion_finished', { data: 'test2' });
      
      expect(event1.hash).not.toBe(event2.hash);
    });

    it('should handle batchId and mutantIds', async () => {
      const event = await ledger.writeEvent('batch_claimed', { data: 'test' }, 'batch-123', ['mutant-1', 'mutant-2']);
      
      expect(event.batchId).toBe('batch-123');
      expect(event.mutantIds).toEqual(['mutant-1', 'mutant-2']);
    });
  });

  describe('readAll', () => {
    beforeEach(async () => {
      await ledger.initialize();
    });

    it('should read all events', async () => {
      await ledger.writeEvent('shard_triaged', { data: 'test1' });
      await ledger.writeEvent('tirion_started', { data: 'test2' });
      
      const events = await ledger.readAll();
      
      expect(events).toHaveLength(3); // Initial + 2 new events
      expect(events[1].type).toBe('shard_triaged');
      expect(events[2].type).toBe('tirion_started');
    });

    it('should handle empty ledger', async () => {
      const emptyLedger = new Ledger(path.join(__dirname, 'empty-ledger'));
      const events = await emptyLedger.readAll();
      
      expect(events).toEqual([]);
    });
  });

  describe('readFromSeq', () => {
    beforeEach(async () => {
      await ledger.initialize();
      await ledger.writeEvent('shard_triaged', { data: 'test1' });
      await ledger.writeEvent('tirion_started', { data: 'test2' });
    });

    it('should read events from specific sequence', async () => {
      const events = await ledger.readFromSeq(2);
      
      expect(events).toHaveLength(2); // event1 + event2
      expect(events[0].seq).toBe(2);
      expect(events[1].seq).toBe(3);
    });

    it('should handle out of range sequence', async () => {
      const events = await ledger.readFromSeq(100);
      
      expect(events).toEqual([]);
    });
  });

  describe('getLastEvent', () => {
    beforeEach(async () => {
      await ledger.initialize();
    });

    it('should return last event', async () => {
      await ledger.writeEvent('shard_triaged', { data: 'test1' });
      await ledger.writeEvent('tirion_started', { data: 'test2' });
      
      const lastEvent = await ledger.getLastEvent();
      
      expect(lastEvent).toBeDefined();
      expect(lastEvent?.type).toBe('tirion_started');
      expect(lastEvent?.seq).toBe(3);
    });

    it('should return null for empty ledger', async () => {
      const emptyLedger = new Ledger(path.join(__dirname, 'empty-ledger'));
      const lastEvent = await emptyLedger.getLastEvent();
      
      expect(lastEvent).toBeNull();
    });
  });

  describe('verifyIntegrity', () => {
    beforeEach(async () => {
      await ledger.initialize();
    });

    it('should verify valid ledger', async () => {
      await ledger.writeEvent('shard_triaged', { data: 'test1' });
      await ledger.writeEvent('tirion_started', { data: 'test2' });
      
      const isValid = await ledger.verifyIntegrity();
      
      expect(isValid).toBe(true);
    });

    it('should detect tampered ledger', async () => {
      await ledger.writeEvent('shard_triaged', { data: 'test1' });
      await ledger.writeEvent('tirion_started', { data: 'test2' });
      
      // Manually tamper with the ledger
      const events = await ledger.readAll();
      const tamperedEvent = { ...events[1], payload: { data: 'tampered' } };
      await fs.appendFile(path.join(runDir, 'ledger.jsonl'), JSON.stringify(tamperedEvent) + '\n');
      
      const isValid = await ledger.verifyIntegrity();
      
      expect(isValid).toBe(false);
    });
  });

  describe('timestamp generation', () => {
    beforeEach(async () => {
      await ledger.initialize();
    });

    it('should generate UTC timestamps', async () => {
      const event = await ledger.writeEvent('run_finished', {});
      
      expect(event.tsUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('should generate IST timestamps', async () => {
      const event = await ledger.writeEvent('run_finished', {});
      
      expect(event.tsIst).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });
  });
});