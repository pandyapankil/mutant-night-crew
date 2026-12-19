import { createHash } from 'crypto';
import { EventType } from './ledger.js';
import { Ledger, EventType } from './ledger.js';

// Mutant states from the spec
export type MutantState = 
  | 'discovered'
  | 'queued'
  | 'triaged'
  | 'equivalent_suspected'
  | 'needs_human'
  | 'ready'
  | 'claimed'
  | 'tirion_running'
  | 'candidate_written'
  | 'verifying'
  | 'killed'
  | 'survived_retry'
  | 'failed'
  | 'refused'
  | 'quarantined_flake';

// Terminal states
const TERMINAL_STATES: MutantState[] = [
  'equivalent_suspected',
  'needs_human',
  'killed',
  'survived_retry',
  'failed',
  'refused',
  'quarantined_flake'
];

// Generate mutant ID from baseline data
export function generateMutantId(
  baselineSha: string,
  file: string,
  line: number,
  column: number,
  mutatorName: string,
  originalText: string,
  replacementText: string
): string {
  const data = `${baselineSha}|${file}|${line}|${column}|${mutatorName}|${originalText}|${replacementText}`;
  return createHash('sha256').update(data).digest('hex').substring(0, 16);
}

// Mutant record
export interface MutantRecord {
  mutantId: string;
  file: string;
  line: number;
  column: number;
  mutatorName: string;
  originalText: string;
  replacementText: string;
  state: MutantState;
  batchId?: string;
  attempt: number;
  createdAt: string;
  updatedAt: string;
  triage?: {
    classification: 'killable' | 'equivalent-suspected' | 'needs-human';
    rationale: string;
    priority: number;
    clusterId?: string;
  };
  tirionResult?: {
    exitCode: number;
    classification: string;
    cost?: number;
    vortexVerdict?: any;
  };
  verification?: {
    proofA: boolean;
    proofB: boolean;
    proofC: boolean;
    proofD: boolean;
    reason?: string;
  };
}

// Batch state
export type BatchState = 
  | 'planned'
  | 'claimed'
  | 'tirion_running'
  | 'candidate_written'
  | 'verifying'
  | 'accepted'
  | 'rejected'
  | 'refused';

// Batch record
export interface BatchRecord {
  batchId: string;
  state: BatchState;
  mutantIds: string[];
  priority: number;
  estimatedRuntime: number;
  createdAt: string;
  updatedAt: string;
  claimAttempt: number;
  tirionResult?: any;
  verification?: any;
  commitSha?: string;
}

// State machine for individual mutants
export class MutantStateMachine {
  private mutants: Map<string, MutantRecord> = new Map();
  private batches: Map<string, BatchRecord> = new Map();
  private ledger: Ledger;

  constructor(ledger: Ledger) {
    this.ledger = ledger;
  }

  // Initialize mutant from baseline data
  initializeMutant(
    mutantId: string,
    file: string,
    line: number,
    column: number,
    mutatorName: string,
    originalText: string,
    replacementText: string
  ): MutantRecord {
    const mutant: MutantRecord = {
      mutantId,
      file,
      line,
      column,
      mutatorName,
      originalText,
      replacementText,
      state: 'discovered',
      attempt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.mutants.set(mutantId, mutant);
    return mutant;
  }

  // Transition mutant to new state
  async transitionMutant(
    mutantId: string,
    newState: MutantState,
    batchId?: string,
    data?: any
  ): Promise<MutantRecord> {
    const mutant = this.mutants.get(mutantId);
    if (!mutant) {
      throw new Error(`Mutant ${mutantId} not found`);
    }

    // Validate transition
    this.validateTransition(mutant.state, newState);

    // Update mutant
    const oldState = mutant.state;
    mutant.state = newState;
    mutant.updatedAt = new Date().toISOString();
    
    if (batchId) {
      mutant.batchId = batchId;
    }

    if (data) {
      if (newState === 'triaged' && data.triage) {
        mutant.triage = data.triage;
      } else if (newState.includes('tirion') && data.tirionResult) {
        mutant.tirionResult = data.tirionResult;
        mutant.attempt++;
      } else if (newState === 'verifying' && data.verification) {
        mutant.verification = data.verification;
      }
    }

    this.mutants.set(mutantId, mutant);

    // Log transition to ledger
    await this.ledger.writeEvent('mutant_state_transition' as EventType, {
      mutantId,
      fromState: oldState,
      toState: newState,
      batchId,
      data,
    }, undefined, [mutantId]);

    return mutant;
  }

  // Create batch
  createBatch(
    batchId: string,
    mutantIds: string[],
    priority: number,
    estimatedRuntime: number
  ): BatchRecord {
    const batch: BatchRecord = {
      batchId,
      state: 'planned',
      mutantIds,
      priority,
      estimatedRuntime,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      claimAttempt: 0,
    };

    this.batches.set(batchId, batch);
    return batch;
  }

  // Transition batch state
  async transitionBatch(
    batchId: string,
    newState: BatchState,
    data?: any
  ): Promise<BatchRecord> {
    const batch = this.batches.get(batchId);
    if (!batch) {
      throw new Error(`Batch ${batchId} not found`);
    }

    // Validate transition
    this.validateBatchTransition(batch.state, newState);

    // Update batch
    const oldState = batch.state;
    batch.state = newState;
    batch.updatedAt = new Date().toISOString();

    if (data) {
      if (newState.includes('tirion') && data.tirionResult) {
        batch.tirionResult = data.tirionResult;
      } else if (newState === 'verifying' && data.verification) {
        batch.verification = data.verification;
      } else if (newState === 'accepted' && data.commitSha) {
        batch.commitSha = data.commitSha;
      }
    }

    this.batches.set(batchId, batch);

    // Log transition to ledger
    await this.ledger.writeEvent('batch_state_transition' as EventType, {
      batchId,
      fromState: oldState,
      toState: newState,
      data,
    }, batchId);

    return batch;
  }

  // Get mutants by state
  getMutantsByState(state: MutantState): MutantRecord[] {
    return Array.from(this.mutants.values()).filter(m => m.state === state);
  }

  // Get batches by state
  getBatchesByState(state: BatchState): BatchRecord[] {
    return Array.from(this.batches.values()).filter(b => b.state === state);
  }

  // Get mutant by ID
  getMutant(mutantId: string): MutantRecord | undefined {
    return this.mutants.get(mutantId);
  }

  // Get batch by ID
  getBatch(batchId: string): BatchRecord | undefined {
    return this.batches.get(batchId);
  }

  // Check if mutant is terminal
  isTerminal(mutantId: string): boolean {
    const mutant = this.mutants.get(mutantId);
    return mutant ? TERMINAL_STATES.includes(mutant.state) : false;
  }

  // Check if batch is terminal
  isTerminalBatch(batchId: string): boolean {
    const batch = this.batches.get(batchId);
    return batch ? ['accepted', 'rejected', 'refused'].includes(batch.state) : false;
  }

  // Get all mutants
  getAllMutants(): MutantRecord[] {
    return Array.from(this.mutants.values());
  }

  // Get all batches
  getAllBatches(): BatchRecord[] {
    return Array.from(this.batches.values());
  }

  // Validate state transition
  private validateTransition(fromState: MutantState, toState: MutantState): void {
    const transitions: Record<MutantState, MutantState[]> = {
      discovered: ['queued'],
      queued: ['triaged'],
      triaged: ['equivalent_suspected', 'needs_human', 'ready'],
      equivalent_suspected: [], // Terminal
      needs_human: [], // Terminal
      ready: ['claimed'],
      claimed: ['tirion_running'],
      tirion_running: ['candidate_written'],
      candidate_written: ['verifying'],
      verifying: ['killed', 'survived_retry', 'failed', 'refused', 'quarantined_flake'],
      killed: [], // Terminal
      survived_retry: ['claimed'], // Can retry
      failed: [], // Terminal
      refused: [], // Terminal
      quarantined_flake: [], // Terminal
    };

    const validTransitions = transitions[fromState];
    if (!validTransitions.includes(toState)) {
      throw new Error(`Invalid transition from ${fromState} to ${toState}`);
    }
  }

  // Validate batch state transition
  private validateBatchTransition(fromState: BatchState, toState: BatchState): void {
    const transitions: Record<BatchState, BatchState[]> = {
      planned: ['claimed'],
      claimed: ['tirion_running'],
      tirion_running: ['candidate_written'],
      candidate_written: ['verifying'],
      verifying: ['accepted', 'rejected', 'refused'],
      accepted: [],
      rejected: [],
      refused: [],
    };

    const validTransitions = transitions[fromState];
    if (!validTransitions.includes(toState)) {
      throw new Error(`Invalid transition from ${fromState} to ${toState}`);
    }
  }

  // Reconstruct state from ledger (for resume)
  async reconstructFromLedger(): Promise<void> {
    // This would be implemented to rebuild state from ledger events
    // For now, it's a placeholder
  }
}