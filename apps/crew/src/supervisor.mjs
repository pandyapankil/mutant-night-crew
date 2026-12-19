#!/usr/bin/env node

import { Config } from './config.js';
import { Ledger } from './ledger.js';
import { MutantStateMachine } from './state-machine.js';
import { promises as fs } from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { EventEmitter } from 'events';

export class Supervisor extends EventEmitter {
  constructor(runDir) {
    super();
    this.runDir = runDir;
    this.ledger = new Ledger(runDir);
    this.stateMachine = new MutantStateMachine(this.ledger);
    this.config = null;
    this.childProcess = null;
    this.heartbeatInterval = null;
    this.ramCheckInterval = null;
    this.isRunning = false;
    this.ramPaused = false;
    this.restartCount = 0;
    this.maxRestarts = 10;
    this.restartBackoff = 30000; // 30 seconds initial backoff
  }

  async initialize() {
    try {
      this.config = await Config.loadFromEnv();
      
      // Validate config
      const validation = this.config.validate();
      if (!validation.valid) {
        throw new Error(`Config validation failed: ${validation.errors.join(', ')}`);
      }

      // Initialize ledger
      await this.ledger.initialize();

      // Set up environment with Node heap cap
      process.env.NODE_OPTIONS = '--max-old-space-size=' + this.config.getRuntime().maxOldSpaceSize;
      process.env.TZ = 'UTC';

      console.log('Supervisor initialized successfully');
      return true;
    } catch (error) {
      console.error('Failed to initialize supervisor:', error);
      return false;
    }
  }

  async start() {
    if (this.isRunning) {
      console.log('Supervisor is already running');
      return;
    }

    this.isRunning = true;
    
    // Write run start event
    await this.ledger.writeEvent('run_started', {
      target: this.config.getTarget().name,
      baselineSha: this.config.getTarget().baselineSha,
      totalMutants: this.stateMachine.getAllMutants().length,
      startTime: new Date().toISOString(),
    });

    // Start heartbeat
    this.startHeartbeat();

    // Start RAM monitoring
    this.startRamMonitoring();

    // Start worker process
    await this.startWorker();

    console.log('Supervisor started successfully');
  }

  async stop() {
    if (!this.isRunning) {
      return;
    }

    this.isRunning = false;

    // Stop intervals
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    if (this.ramCheckInterval) {
      clearInterval(this.ramCheckInterval);
    }

    // Stop child process
    if (this.childProcess) {
      this.childProcess.kill('SIGTERM');
      try {
        await new Promise((resolve, reject) => {
          this.childProcess.once('exit', (code) => {
            console.log(`Worker process exited with code ${code}`);
            resolve();
          });
          this.childProcess.once('error', reject);
          
          // Force kill if it doesn't exit
          setTimeout(() => {
            this.childProcess.kill('SIGKILL');
            resolve();
          }, 5000);
        });
      } catch (error) {
        console.error('Error stopping worker process:', error);
      }
    }

    // Write run finish event
    await this.ledger.writeEvent('run_finished', {
      endTime: new Date().toISOString(),
      totalBatches: this.stateMachine.getAllBatches().length,
      restarts: this.restartCount,
    });

    console.log('Supervisor stopped');
  }

  async restart() {
    console.log(`Restarting worker (attempt ${this.restartCount + 1})`);
    
    // Stop current worker
    if (this.childProcess) {
      this.childProcess.kill('SIGTERM');
    }

    // Exponential backoff
    const backoffTime = Math.min(this.restartBackoff * Math.pow(2, this.restartCount), 300000); // Max 5 min
    console.log(`Waiting ${backoffTime}ms before restart...`);
    
    await new Promise(resolve => setTimeout(resolve, backoffTime));
    
    this.restartCount++;
    
    // Log restart event
    await this.ledger.writeEvent('watchdog_restart', {
      restartCount: this.restartCount,
      backoffTime: backoffTime,
    });

    // Start new worker
    await this.startWorker();
  }

  async startWorker() {
    const workerScript = path.join(__dirname, 'worker.mjs');
    
    this.childProcess = spawn('node', [workerScript], {
      env: {
        ...process.env,
        RUN_DIR: this.runDir,
        CONFIG_PATH: './config.json',
        PATH: '/usr/local/bin:/usr/bin:/bin',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: false,
    });

    // Handle process output
    this.childProcess.stdout.on('data', (data) => {
      console.log(`[Worker] ${data.toString().trim()}`);
      this.emit('worker-output', data.toString().trim());
    });

    this.childProcess.stderr.on('data', (data) => {
      console.error(`[Worker Error] ${data.toString().trim()}`);
      this.emit('worker-error', data.toString().trim());
    });

    this.childProcess.on('exit', (code, signal) => {
      console.log(`Worker process exited with code ${code}, signal ${signal}`);
      
      if (this.isRunning && code !== 0) {
        console.log('Worker crashed, restarting...');
        this.restart().catch(error => {
          console.error('Error during worker restart:', error);
        });
      }
    });

    this.childProcess.on('error', (error) => {
      console.error('Worker process error:', error);
      if (this.isRunning) {
        this.restart().catch(restartError => {
          console.error('Error during worker restart:', restartError);
        });
      }
    });

    // Write worker start event
    await this.ledger.writeEvent('worker_started', {
      pid: this.childProcess.pid,
      startTime: new Date().toISOString(),
    });
  }

  startHeartbeat() {
    const heartbeatFile = path.join(this.runDir, 'heartbeat.json');
    
    this.heartbeatInterval = setInterval(async () => {
      try {
        // Get memory info
        const memInfo = await this.getMemoryInfo();
        
        const heartbeat = {
          timestamp: new Date().toISOString(),
          sequence: Date.now(),
          currentBatch: 'unknown', // Would be populated by worker
          pid: process.pid,
          memAvailable: memInfo.available,
          memUsed: memInfo.used,
          ramPaused: this.ramPaused,
          restartCount: this.restartCount,
        };

        await fs.writeFile(heartbeatFile, JSON.stringify(heartbeat, null, 2));
        
        // Log heartbeat event
        await this.ledger.writeEvent('heartbeat', heartbeat);

        // Emit heartbeat event
        this.emit('heartbeat', heartbeat);

      } catch (error) {
        console.error('Error writing heartbeat:', error);
      }
    }, 60000); // Every minute
  }

  startRamMonitoring() {
    this.ramCheckInterval = setInterval(async () => {
      try {
        const memInfo = await this.getMemoryInfo();
        const threshold = this.config.getRuntime().ramThreshold * 1024 * 1024; // Convert MB to bytes

        if (memInfo.available < threshold && !this.ramPaused) {
          console.log(`RAM available below threshold (${memInfo.available} < ${threshold}), pausing new batches`);
          this.ramPaused = true;
          await this.ledger.writeEvent('ram_pause', {
            available: memInfo.available,
            threshold: threshold,
          });
          this.emit('ram-pause');
        } else if (memInfo.available >= threshold && this.ramPaused) {
          console.log(`RAM available above threshold, resuming batches`);
          this.ramPaused = false;
          await this.ledger.writeEvent('ram_resume', {
            available: memInfo.available,
            threshold: threshold,
          });
          this.emit('ram-resume');
        }
      } catch (error) {
        console.error('Error checking RAM:', error);
      }
    }, 30000); // Every 30 seconds
  }

  async getMemoryInfo() {
    try {
      const meminfo = await fs.readFile('/proc/meminfo', 'utf-8');
      const lines = meminfo.split('\n');
      
      const memAvailable = parseInt(lines.find(l => l.startsWith('MemAvailable:'))?.split(/\s+/)[1] || '0') * 1024;
      const memTotal = parseInt(lines.find(l => l.startsWith('MemTotal:'))?.split(/\s+/)[1] || '0') * 1024;
      const memUsed = memTotal - memAvailable;
      
      return {
        total: memTotal,
        available: memAvailable,
        used: memUsed,
      };
    } catch (error) {
      // Fallback to process memory usage
      const usage = process.memoryUsage();
      return {
        total: 0,
        available: 0,
        used: usage.heapUsed,
      };
    }
  }

  async getStatus() {
    const memInfo = await this.getMemoryInfo();
    
    return {
      isRunning: this.isRunning,
      ramPaused: this.ramPaused,
      restartCount: this.restartCount,
      memory: memInfo,
      uptime: process.uptime(),
      childProcess: this.childProcess ? {
        pid: this.childProcess.pid,
        killed: this.childProcess.killed,
        exitCode: this.childProcess.exitCode,
      } : null,
    };
  }
}

// Main execution
if (import.meta.url === `file://${process.argv[1]}`) {
  const runDir = process.env.RUN_DIR || './runs';
  const supervisor = new Supervisor(runDir);
  
  // Handle signals
  process.on('SIGINT', async () => {
    console.log('Received SIGINT, shutting down...');
    await supervisor.stop();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('Received SIGTERM, shutting down...');
    await supervisor.stop();
    process.exit(0);
  });

  // Start supervisor
  supervisor.initialize().then(() => {
    supervisor.start().catch(error => {
      console.error('Failed to start supervisor:', error);
      process.exit(1);
    });
  }).catch(error => {
    console.error('Failed to initialize supervisor:', error);
    process.exit(1);
  });
}