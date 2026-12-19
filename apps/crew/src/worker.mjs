#!/usr/bin/env node

/**
 * Worker process for the Mutant Night Crew
 * This process handles the actual work of processing batches
 */

import { Config } from './config.js';
import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { Foreman } from './foreman.js';
import { Triager } from './triager.js';
import { TirionHand } from './tirion-worker.js';
import { Verifier } from './verifier.js';
import { Reporter } from './reporter.js';
import { SonarGate } from './sonar-gate.js';
import { promises as fs } from 'fs';
import path from 'path';

class Worker {
  constructor() {
    this.runDir = process.env.RUN_DIR || './runs';
    this.configPath = process.env.CONFIG_PATH || './config.json';
    this.config = null;
    this.ledger = null;
    this.stateMachine = null;
    this.foreman = null;
    this.triager = null;
    this.tirionHand = null;
    this.verifier = null;
    this.reporter = null;
    this.sonarGate = null;
    this.isRunning = false;
  }

  async initialize() {
    try {
      console.log('Initializing worker...');

      // Load configuration
      this.config = await Config.loadFromEnv();
      
      // Validate configuration
      const validation = this.config.validate();
      if (!validation.valid) {
        throw new Error(`Config validation failed: ${validation.errors.join(', ')}`);
      }

      // Initialize ledger
      this.ledger = new Ledger(this.runDir);
      await this.ledger.initialize();

      // Initialize state machine
      this.stateMachine = new MutantStateMachine(this.ledger);

      // Initialize agents
      this.foreman = new Foreman(this.ledger, this.stateMachine, this.config, this.runDir);
      this.triager = new Triager(this.ledger, this.stateMachine, this.config, this.runDir);
      this.tirionHand = new TirionHand(this.ledger, this.stateMachine, this.config, this.runDir);
      this.verifier = new Verifier(this.ledger, this.stateMachine, this.config, this.runDir);
      this.reporter = new Reporter(this.ledger, this.stateMachine, this.config, this.runDir);
      this.sonarGate = new SonarGate(this.ledger, this.config, this.runDir);

      console.log('Worker initialized successfully');
      return true;
    } catch (error) {
      console.error('Failed to initialize worker:', error);
      return false;
    }
  }

  async start() {
    if (this.isRunning) {
      console.log('Worker is already running');
      return;
    }

    this.isRunning = true;
    console.log('Starting worker...');

    try {
      // Start all agents
      await this.foreman.start();
      await this.triager.start();

      console.log('Worker started successfully');
      
      // Keep worker alive
      await this.keepAlive();
    } catch (error) {
      console.error('Error in worker:', error);
      this.isRunning = false;
      throw error;
    }
  }

  async stop() {
    if (!this.isRunning) {
      return;
    }

    console.log('Stopping worker...');
    this.isRunning = false;

    try {
      // Stop all agents
      await this.foreman.stop();
      await this.triager.stop();

      console.log('Worker stopped successfully');
    } catch (error) {
      console.error('Error stopping worker:', error);
      throw error;
    }
  }

  async keepAlive() {
    while (this.isRunning) {
      try {
        // Check if we need to generate a morning report
        const lastEvent = await this.ledger.getLastEvent();
        if (lastEvent?.type === 'run_finished') {
          console.log('Run finished, generating morning report...');
          await this.reporter.generateMorningReport();
          break;
        }

        // Check if we need to poll SonarQube
        const batches = this.stateMachine.getBatchesByState('accepted');
        for (const batch of batches) {
          if (!batch.commitSha) {
            continue;
          }

          const gateStatus = await this.sonarGate.pollGate(batch.commitSha);
          if (gateStatus.status === 'GREEN') {
            console.log(`SonarQube gate is GREEN for ${batch.commitSha}, promoting to main...`);
            await this.sonarGate.promoteToMain(batch.commitSha);
          }
        }

        // Sleep for a while before next check
        await new Promise(resolve => setTimeout(resolve, 30000)); // 30 seconds
      } catch (error) {
        console.error('Error in keep-alive loop:', error);
        await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds before retry
      }
    }
  }

  async getStatus() {
    return {
      isRunning: this.isRunning,
      runDir: this.runDir,
      configPath: this.configPath,
      config: this.config ? {
        target: this.config.getTarget().name,
        runtime: this.config.getRuntime(),
      } : null,
      ledger: {
        totalEvents: (await this.ledger.readAll()).length,
      },
      stateMachine: {
        totalMutants: this.stateMachine.getAllMutants().length,
        totalBatches: this.stateMachine.getAllBatches().length,
        mutantsByState: this.getStateCounts(),
        batchesByState: this.getBatchStateCounts(),
      },
    };
  }

  async getStateCounts() {
    const states = ['discovered', 'queued', 'triaged', 'equivalent_suspected', 'needs_human', 'ready', 'claimed', 'tirion_running', 'candidate_written', 'verifying', 'killed', 'survived_retry', 'failed', 'refused', 'quarantined_flake'];
    const counts = {};
    
    for (const state of states) {
      counts[state] = this.stateMachine.getMutantsByState(state).length;
    }
    
    return counts;
  }

  async getBatchStateCounts() {
    const states = ['planned', 'claimed', 'tirion_running', 'candidate_written', 'verifying', 'accepted', 'rejected', 'refused'];
    const counts = {};
    
    for (const state of states) {
      counts[state] = this.stateMachine.getBatchesByState(state).length;
    }
    
    return counts;
  }
}

// Handle signals
process.on('SIGINT', async () => {
  console.log('Received SIGINT, shutting down worker...');
  if (global.worker) {
    await global.worker.stop();
  }
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down worker...');
  if (global.worker) {
    await global.worker.stop();
  }
  process.exit(0);
});

// Main execution
if (import.meta.url === `file://${process.argv[1]}`) {
  const worker = new Worker();
  global.worker = worker;

  // Initialize and start worker
  worker.initialize().then(() => {
    worker.start().catch(error => {
      console.error('Failed to start worker:', error);
      process.exit(1);
    });
  }).catch(error => {
    console.error('Failed to initialize worker:', error);
    process.exit(1);
  });
}