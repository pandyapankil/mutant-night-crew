import { createHash } from 'crypto';
// Terminal states
const TERMINAL_STATES = [
    'equivalent_suspected',
    'needs_human',
    'killed',
    'survived_retry',
    'failed',
    'refused',
    'quarantined_flake'
];
// Generate mutant ID from baseline data
export function generateMutantId(baselineSha, file, line, column, mutatorName, originalText, replacementText) {
    const data = `${baselineSha}|${file}|${line}|${column}|${mutatorName}|${originalText}|${replacementText}`;
    return createHash('sha256').update(data).digest('hex').substring(0, 16);
}
// State machine for individual mutants
export class MutantStateMachine {
    mutants = new Map();
    batches = new Map();
    ledger;
    constructor(ledger) {
        this.ledger = ledger;
    }
    // Initialize mutant from baseline data
    initializeMutant(mutantId, file, line, column, mutatorName, originalText, replacementText) {
        const mutant = {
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
    async transitionMutant(mutantId, newState, batchId, data) {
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
            }
            else if (newState.includes('tirion') && data.tirionResult) {
                mutant.tirionResult = data.tirionResult;
                mutant.attempt++;
            }
            else if (newState === 'verifying' && data.verification) {
                mutant.verification = data.verification;
            }
        }
        this.mutants.set(mutantId, mutant);
        // Log transition to ledger
        await this.ledger.writeEvent('mutant_state_transition', {
            mutantId,
            fromState: oldState,
            toState: newState,
            batchId,
            data,
        }, undefined, [mutantId]);
        return mutant;
    }
    // Create batch
    createBatch(batchId, mutantIds, priority, estimatedRuntime) {
        const batch = {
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
    async transitionBatch(batchId, newState, data) {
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
            }
            else if (newState === 'verifying' && data.verification) {
                batch.verification = data.verification;
            }
            else if (newState === 'accepted' && data.commitSha) {
                batch.commitSha = data.commitSha;
            }
        }
        this.batches.set(batchId, batch);
        // Log transition to ledger
        await this.ledger.writeEvent('batch_state_transition', {
            batchId,
            fromState: oldState,
            toState: newState,
            data,
        }, batchId);
        return batch;
    }
    // Get mutants by state
    getMutantsByState(state) {
        return Array.from(this.mutants.values()).filter(m => m.state === state);
    }
    // Get batches by state
    getBatchesByState(state) {
        return Array.from(this.batches.values()).filter(b => b.state === state);
    }
    // Get mutant by ID
    getMutant(mutantId) {
        return this.mutants.get(mutantId);
    }
    // Get batch by ID
    getBatch(batchId) {
        return this.batches.get(batchId);
    }
    // Check if mutant is terminal
    isTerminal(mutantId) {
        const mutant = this.mutants.get(mutantId);
        return mutant ? TERMINAL_STATES.includes(mutant.state) : false;
    }
    // Check if batch is terminal
    isTerminalBatch(batchId) {
        const batch = this.batches.get(batchId);
        return batch ? ['accepted', 'rejected', 'refused'].includes(batch.state) : false;
    }
    // Get all mutants
    getAllMutants() {
        return Array.from(this.mutants.values());
    }
    // Get all batches
    getAllBatches() {
        return Array.from(this.batches.values());
    }
    // Validate state transition
    validateTransition(fromState, toState) {
        const transitions = {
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
    validateBatchTransition(fromState, toState) {
        const transitions = {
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
    async reconstructFromLedger() {
        // This would be implemented to rebuild state from ledger events
        // For now, it's a placeholder
    }
}
