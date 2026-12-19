import { createHash, createHmac } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { z } from 'zod';

// Event types from the spec
export type EventType = 
  | 'run_started'
  | 'queue_built'
  | 'shard_triaged'
  | 'batch_claimed'
  | 'tirion_started'
  | 'tirion_finished'
  | 'candidate_written'
  | 'verify_started'
  | 'verify_verdict'
  | 'batch_accepted'
  | 'batch_refused'
  | 'sonar_poll'
  | 'promoted'
  | 'ram_pause'
  | 'ram_resume'
  | 'watchdog_restart'
  | 'resume_reconciled'
  | 'budget_warning'
  | 'run_finished';

// Base ledger event schema
const baseEventSchema = z.object({
  seq: z.number(),
  tsUtc: z.string(),
  tsIst: z.string(),
  type: z.string(),
  batchId: z.string().optional(),
  mutantIds: z.array(z.string()).optional(),
  payload: z.record(z.string(), z.unknown()),
  prevHash: z.string(),
  hash: z.string(),
});

// Type-safe ledger event
export interface LedgerEvent extends z.infer<typeof baseEventSchema> {}

// Event-specific schemas
export const eventSchemas = {
  run_started: z.object({
    target: z.string(),
    baselineSha: z.string(),
    totalMutants: z.number(),
    startTime: z.string(),
  }),
  batch_claimed: z.object({
    batchId: z.string(),
    mutantIds: z.array(z.string()),
    priority: z.number(),
    estimatedRuntime: z.number(),
  }),
  tirion_started: z.object({
    batchId: z.string(),
    workOrder: z.string(),
    timeout: z.number(),
    maxRequests: z.number(),
  }),
  tirion_finished: z.object({
    batchId: z.string(),
    exitCode: z.number(),
    classification: z.string(),
    duration: z.number(),
    cost: z.number().optional(),
    vortexVerdict: z.record(z.string(), z.unknown()).optional(),
  }),
  verify_started: z.object({
    batchId: z.string(),
    candidatePatch: z.string(),
  }),
  verify_verdict: z.object({
    batchId: z.string(),
    verdict: z.enum(['accepted', 'rejected', 'refused']),
    proofA: z.boolean(),
    proofB: z.boolean(),
    proofC: z.boolean(),
    proofD: z.boolean(),
    suiteRuntime: z.number().optional(),
    suiteDamage: z.boolean().optional(),
    reason: z.string().optional(),
  }),
  batch_accepted: z.object({
    batchId: z.string(),
    commitSha: z.string(),
    mutantsKilled: z.array(z.string()),
    testsAdded: z.number(),
  }),
  batch_refused: z.object({
    batchId: z.string(),
    reason: z.string(),
    classification: z.string(),
    vortexVerdict: z.record(z.string(), z.unknown()).optional(),
  }),
  sonar_poll: z.object({
    commitSha: z.string(),
    status: z.enum(['GREEN', 'RED', 'YELLOW', 'NONE', 'ERROR']),
    gateConditions: z.record(z.string(), z.unknown()).optional(),
  }),
  promoted: z.object({
    commitSha: z.string(),
    fromBranch: z.string(),
    toBranch: z.string(),
  }),
};

export class Ledger {
  private filePath: string;
  private currentSeq: number = 0;
  private lastHash: string = '';

  constructor(runDir: string) {
    this.filePath = path.join(runDir, 'ledger.jsonl');
  }

  async initialize(): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    
    try {
      await fs.access(this.filePath);
      // Load existing ledger to get last sequence and hash
      const events = await this.readAll();
      if (events.length > 0) {
        this.currentSeq = events[events.length - 1].seq;
        this.lastHash = events[events.length - 1].hash;
      }
    } catch (error) {
      // File doesn't exist, start fresh
      await this.writeEvent('run_started', {
        initialized: true,
      }, undefined, undefined);
    }
  }

  async writeEvent(type: EventType, payload: any = {}, batchId?: string, mutantIds?: string[]): Promise<LedgerEvent> {
    this.currentSeq++;
    
    const event: LedgerEvent = {
      seq: this.currentSeq,
      tsUtc: new Date().toISOString(),
      tsIst: this.getIstTime(),
      type,
      batchId,
      mutantIds,
      payload,
      prevHash: this.lastHash,
      hash: '', // Will be computed below
    };

    // Compute hash
    const eventString = JSON.stringify({
      ...event,
      hash: undefined, // Exclude the hash field from hash computation
    });
    event.hash = createHash('sha256').update(eventString).digest('hex');

    // Append to ledger file
    await fs.appendFile(this.filePath, JSON.stringify(event) + '\n');
    
    // Update last hash for next event
    this.lastHash = event.hash;
    
    return event;
  }

  async readAll(): Promise<LedgerEvent[]> {
    try {
      const content = await fs.readFile(this.filePath, 'utf-8');
      const lines = content.trim().split('\n');
      return lines.map(line => JSON.parse(line));
    } catch (error) {
      return [];
    }
  }

  async readFromSeq(seq: number): Promise<LedgerEvent[]> {
    const events = await this.readAll();
    return events.filter(event => event.seq >= seq);
  }

  async getLastEvent(): Promise<LedgerEvent | null> {
    const events = await this.readAll();
    return events.length > 0 ? events[events.length - 1] : null;
  }

  async verifyIntegrity(): Promise<boolean> {
    const events = await this.readAll();
    let expectedHash = '';
    
    for (const event of events) {
      const eventString = JSON.stringify({
        ...event,
        hash: undefined,
      });
      const computedHash = createHash('sha256').update(eventString).digest('hex');
      
      if (event.seq === 1) {
        expectedHash = ''; // First event has no prevHash
      } else {
        expectedHash = events[events.indexOf(event) - 1].hash;
      }
      
      if (event.prevHash !== expectedHash || event.hash !== computedHash) {
        return false;
      }
    }
    
    return true;
  }

  private getIstTime(): string {
    const now = new Date();
    const istOffset = 5.5 * 60 * 60 * 1000; // IST is UTC+5:30
    const istTime = new Date(now.getTime() + istOffset);
    return istTime.toISOString();
  }
}