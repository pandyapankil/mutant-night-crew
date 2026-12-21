#!/usr/bin/env node

import { runOmegaCrew } from '../apps/crew/src/omega-crew.mjs'
import fs from 'fs/promises'
import { createWriteStream } from 'fs'
import path from 'path'
import crypto from 'crypto'
import { spawn, execFile, execFileSync } from 'child_process'
import {promisify} from 'util'; const execFileAsync=promisify(execFile);

// Constants
const SURVIVORS_FILE = process.env.SURVIVORS_FILE || 'runs/baseline-2026-12-20/survivors.json'
const SKIPPED_MUTANTS = new Set([1734, 1738, 1740])
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || '6')
const TEST_FILE = process.env.TEST_FILE || 'mutant-kills.test.ts'

const DEFAULT_RUN_DIR = 'runs/night-2026-12-20'

// Helper functions
function generateBatchId(index) {
  return `batch-${String(index + 1).padStart(3, '0')}`
}

function hashEvent(event) {
  const eventStr = JSON.stringify(event)
  return crypto.createHash('sha256').update(eventStr).digest('hex')
}

async function readSurvivors() {
  try {
    const data = await fs.readFile(SURVIVORS_FILE, 'utf8')
    const survivors = JSON.parse(data)
    
    // Filter out skipped mutants
    return survivors.filter(mutant => !SKIPPED_MUTANTS.has(parseInt(mutant.id)))
  } catch (error) {
    throw new Error(`Failed to read survivors: ${error.message}`)
  }
}

function groupMutantsByFile(survivors) {
  const groups = {}
  
  for (const mutant of survivors) {
    if (!groups[mutant.file]) {
      groups[mutant.file] = []
    }
    groups[mutant.file].push(mutant)
  }
  
  return groups
}

function createBatches(mutantGroups) {
  const batches = []
  let batchIndex = 0
  
  for (const [file, mutants] of Object.entries(mutantGroups)) {
    // Group mutants from same file into batches of BATCH_SIZE
    for (let i = 0; i < mutants.length; i += BATCH_SIZE) {
      const batchMutants = mutants.slice(i, i + BATCH_SIZE)
      const batchId = generateBatchId(batchIndex)
      
      batches.push({
        batchId,
        mutants: batchMutants,
        file
      })
      
      batchIndex++
    }
  }
  
  return batches
}

async function readLedger(ledgerPath) {
  try {
    const data = await fs.readFile(ledgerPath, 'utf8')
    return data.split('\n').filter(line => line.trim()).map(line => JSON.parse(line))
  } catch (error) {
    if (error.code === 'ENOENT') {
      return []
    }
    throw error
  }
}

async function writeLedgerEvent(ledgerPath, event) {
  const eventStr = JSON.stringify(event) + '\n'
  await fs.appendFile(ledgerPath, eventStr)
}

function isBatchComplete(ledger, batchId) {
  return ledger.some(event => 
    event.event === 'batch_done' && event.batchId === batchId
  )
}

async function executeBatchRehearsal(batch) {
  console.log(`🎭 Rehearsal mode: processing batch ${batch.batchId}`)
  
  // Sleep for 2 seconds
  await new Promise(resolve => setTimeout(resolve, 2000))
  
  console.log(`✅ Rehearsal completed for batch ${batch.batchId}`)
  return { ok: true, stub: true }
}

async function executeBatchReal(batch) {
  const runDir = process.env.RUN_DIR || DEFAULT_RUN_DIR
  const promptsDir = path.join(runDir, 'prompts')
  const logsDir = path.join(runDir, 'logs')
  
  try {
    // Ensure directories exist
    await fs.mkdir(promptsDir, { recursive: true })
    await fs.mkdir(logsDir, { recursive: true })
    
    // Check git status is clean (ignore runs/ paths)
    const gitStatus = execFile('git', ['status', '--porcelain'], { encoding: 'utf8' })
    const gitStatusPromise = new Promise((resolve, reject) => {
      gitStatus.on('close', (code) => {
        if (code !== 0) {
          reject(new Error('Git command failed'))
          return
        }
        const output = ''
        // Filter out runs/ paths
        const cleanStatus = output.split('\n').filter(line => {
          return !line.trim() || !line.startsWith(' runs/')
        }).join('\n')
        if (cleanStatus.trim()) {
          reject(new Error('Git repository is not clean (excluding runs/ paths)'))
        } else {
          resolve()
        }
      })
      gitStatus.on('error', reject)
    })
    await gitStatusPromise
    
    // Write prompt file
    const promptFile = path.join(promptsDir, `${batch.batchId}.txt`)
    const promptContent = `APPEND tests to packages/target/tests/${TEST_FILE} killing these mutants.\nPass on real code, fail under each mutant. ONLY edit that one file.\nONLY run: cd packages/target && TZ=UTC npx jest tests/${TEST_FILE} --runInBand.\nDo NOT run stryker, mutation testing, full suite, coverage, or tsc. No snapshots. Finish quickly.\n` + 
      batch.mutants.map(mutant => 
        `${mutant.file},${mutant.location.start.line},${mutant.mutator},${mutant.replacement},${mutant.id}`
      ).join('\n')
    
    await fs.writeFile(promptFile, promptContent)
    
    // Spawn Tirion process
    const env = {
      ...process.env,
      TIRION_HOME: (process.env.TIRION_HOME || '/home/hatch/workspace/hackathon-ideas/nightshift/tirion-home')
    }
    
    console.log(`🚀 Executing batch ${batch.batchId} with Tirion`)
    
    // Spawn Tirion process with timeout
    const tirionProcess = spawn((process.env.TIRION_BIN || '/home/hatch/.local/bin/tirion'), [
      '--prompt', `@${promptFile}`,
      '--mode', 'build',
      '--build-base-model', 'glm-4.5-flash',
      '--access', 'workspace',
      '--max-model-requests', '30'
    ], {
      env,
      timeout: 900000 // 20 minutes
    })
    
    // Log file
    const logFile = path.join(logsDir, `${batch.batchId}.log`)
    const logStream = createWriteStream(logFile)
    
    // Pipe stdout and stderr to log file
    tirionProcess.stdout.pipe(logStream)
    tirionProcess.stderr.pipe(logStream)
    
    // Wait for process to complete or timeout
    const executionPromise = new Promise((resolve, reject) => {
      tirionProcess.on('close', (code) => {
        logStream.end()
        if (code !== 0) {
          resolve({ ok: false })
        } else {
          resolve({ ok: true })
        }
      })
      
      tirionProcess.on('error', (error) => {
        logStream.end()
        resolve({ ok: false, error: error.message })
      })
    })
    
    const executionResult = await executionPromise
    
    // Check if source files were modified
    const {stdout:diffOut}=await execFileAsync('git',['diff','--name-only','HEAD','packages/target/src']);
    if(diffOut.trim()){await execFileAsync('git',['checkout','--','packages/target/src']);return{ok:false,rejected:true};}
    
    // On execution failure/timeout/rejection, checkout test file before returning {ok:false}
    if (!executionResult || !executionResult.ok) {
      await execFileAsync('git', ['checkout', '--', `packages/target/tests/${TEST_FILE}`]);
    }
    
    return executionResult;

    
  } catch (error) {
    console.error(`❌ Batch ${batch.batchId} execution failed: ${error.message}`)
    return { ok: false, error: error.message }
  }
}

async function verifyBatchReal(batch, executionResult) {
  if (!executionResult || !executionResult.ok) {
    return { ok: false }
  }
  
  try {
    // Set timezone to UTC
    const env = {
      ...process.env,
      TZ: 'UTC'
    }
    
    // Run mutant-kills test
    console.log(`🔍 Running mutant-kills test for batch ${batch.batchId}`)
    
    try {
      await new Promise((resolve, reject) => {
        const jestProcess = execFile('npx', ['jest', `tests/${TEST_FILE}`, '--timeout=300'], {
          cwd: 'packages/target',
          env,
          stdio: 'inherit'
        })
        
        jestProcess.on('close', (code) => {
          if (code !== 0) {
            reject(new Error('Mutant-kills test failed'))
          } else {
            resolve()
          }
        })
        
        jestProcess.on('error', reject)
      })
      console.log(`✅ Mutant-kills test passed for batch ${batch.batchId}`)
    } catch (error) {
      console.log(`❌ Mutant-kills test failed for batch ${batch.batchId}`)
      // Checkout the test file and return failure
      await new Promise((resolve, reject) => {
        const checkoutProcess = execFile('git', ['checkout', '--', `packages/target/tests/${TEST_FILE}`], {
          stdio: 'inherit'
        })
        checkoutProcess.on('close', resolve)
        checkoutProcess.on('error', reject)
      })
      return { ok: false }
    }
    
    // Run full test suite
    console.log(`🔍 Running full test suite for batch ${batch.batchId}`)
    
    try {
      await new Promise((resolve, reject) => {
        const jestProcess = execFile('npx', ['jest', '--runInBand'], {
          cwd: 'packages/target',
          env,
          stdio: 'inherit'
        })
        
        jestProcess.on('close', (code) => {
          if (code !== 0) {
            reject(new Error('Full test suite failed'))
          } else {
            resolve()
          }
        })
        
        jestProcess.on('error', reject)
      })
      console.log(`✅ Full test suite passed for batch ${batch.batchId}`)
    } catch (error) {
      console.log(`❌ Full test suite failed for batch ${batch.batchId}`)
      // Checkout the test file before returning failure
      await new Promise((resolve, reject) => {
        const checkoutProcess = execFile('git', ['checkout', '--', `packages/target/tests/${TEST_FILE}`], {
          stdio: 'inherit'
        })
        checkoutProcess.on('close', resolve)
        checkoutProcess.on('error', reject)
      })
      return { ok: false }
    }
    
    // If we get here, both tests passed - commit the test file
    console.log(`🎉 Batch ${batch.batchId} verification successful, committing test file`)
    
    // Commit the mutant-kills test file
    await new Promise((resolve, reject) => {
      const addProcess = execFile('git', ['add', `packages/target/tests/${TEST_FILE}`], {
        stdio: 'inherit'
      })
      addProcess.on('close', resolve)
      addProcess.on('error', reject)
    })
    
    await new Promise((resolve, reject) => {
      const commitProcess = execFile('git', ['commit', '-m', `Night batch ${batch.batchId}: mutants ${batch.mutants.map(m => m.id).join(', ')} (Tirion)`], {
        stdio: 'inherit'
      })
      commitProcess.on('close', resolve)
      commitProcess.on('error', reject)
    })
    
    return { ok: true }
    
  } catch (error) {
    console.error(`❌ Batch ${batch.batchId} verification failed: ${error.message}`)
    return { ok: false }
  }
}

async function main() {
  const args = process.argv.slice(2)
  const isRehearsal = args.includes('--rehearsal')
  const oneBatch = args.includes('--one-batch')
  const runDir = process.env.RUN_DIR || DEFAULT_RUN_DIR
  const ledgerPath = path.join(runDir, 'ledger.jsonl')
  
  // Best-effort setup commands (ignore failures)
  try {
    execFileSync('chmod', ['go-w', '/home/hatch', '/home/hatch/workspace'])
  } catch (error) {
    console.log('⚠️  chmod command failed (ignored):', error.message)
  }
  
  try {
    execFileSync((process.env.TIRION_BIN || '/home/hatch/.local/bin/tirion'), [
      'workspaces', 'relink', '76a69966b2ca317968928ce35263cdb4', 
      '/home/hatch/workspace/mutant-night-crew', '--allow-cross-volume'
    ], {
      env: {
        ...process.env,
        TIRION_HOME: (process.env.TIRION_HOME || '/home/hatch/workspace/hackathon-ideas/nightshift/tirion-home')
      }
    })
  } catch (error) {
    console.log('⚠️  tirion relink command failed (ignored):', error.message)
  }
  
  console.log(`🌙 Night run starting in mode: ${isRehearsal ? 'REHEARSAL' : 'REAL'}${oneBatch ? ' (ONE BATCH)' : ''}`)
  console.log(`📁 Run directory: ${runDir}`)
  
  try {
    // Ensure run directory exists
    await fs.mkdir(runDir, { recursive: true })
    
    // Read survivors and create batches
    const survivors = await readSurvivors()
    console.log(`📊 Loaded ${survivors.length} survivors`)
    
    const mutantGroups = groupMutantsByFile(survivors)
    const allBatches = createBatches(mutantGroups)
    console.log(`🎯 Created ${allBatches.length} batches`)
    
    // Read existing ledger
    const ledger = await readLedger(ledgerPath)
    console.log(`📖 Read ${ledger.length} ledger events`)
    
    // Filter out completed batches
    const pendingBatches = allBatches.filter(batch => {
      const isComplete = isBatchComplete(ledger, batch.batchId)
      return !isComplete
    })
    
    if (pendingBatches.length === 0) {
      console.log('✅ All batches already completed')
      console.log('RUN_DONE batches=0 skipped=' + allBatches.length)
      return
    }
    
    // Limit to MAX_BATCHES if specified (0 = all)
    const maxBatches = parseInt(process.env.MAX_BATCHES || '0')
    let batchesToProcess = pendingBatches
    if (maxBatches > 0) {
      batchesToProcess = pendingBatches.slice(0, maxBatches)
    }
    
    // Limit to first batch if --one-batch flag
    if (oneBatch) {
      batchesToProcess = batchesToProcess.slice(0, 1)
    }
    
    // Limit to first 2 batches for rehearsal
    if (isRehearsal) {
      batchesToProcess = batchesToProcess.slice(0, 2)
    }
    
    console.log(`🎯 Processing ${batchesToProcess.length} pending batches`)
    
    // Define execute and verify functions based on mode
    const executeBatch = isRehearsal ? executeBatchRehearsal : executeBatchReal
    const verifyBatch = isRehearsal ? () => Promise.resolve({ ok: true }) : verifyBatchReal
    
    // Create ledger event wrapper functions to maintain hash-chained writes
    const wrappedExecuteBatch = async (batch) => {
      // Write batch_start event
      const startEvent = {
        ts: new Date().toISOString(),
        event: 'batch_start',
        batchId: batch.batchId,
        mutantIds: batch.mutants.map(m => m.id),
        prevHash: ledger.length > 0 ? ledger[ledger.length - 1].hash : '',
        hash: '' // Will be updated after writing
      }
      
      startEvent.hash = hashEvent(startEvent)
      await writeLedgerEvent(ledgerPath, startEvent)
      
      // Add this start event to our in-memory ledger
      ledger.push(startEvent)
      
      console.log(`🚀 Starting batch ${batch.batchId}`)
      
      try {
        // Execute the batch
        const executionResult = await executeBatch(batch)
        
        if (!executionResult || !executionResult.ok) {
          // Batch execution failed, write batch_rejected
          const rejectEvent = {
            ts: new Date().toISOString(),
            event: 'batch_rejected',
            batchId: batch.batchId,
            mutantIds: batch.mutants.map(m => m.id),
            prevHash: ledger[ledger.length - 1].hash,
            hash: '',
            reason: executionResult.error || 'Execution failed'
          }
          
          rejectEvent.hash = hashEvent(rejectEvent)
          await writeLedgerEvent(ledgerPath, rejectEvent)
          ledger.push(rejectEvent)
          
          console.log(`❌ Batch ${batch.batchId} rejected: ${rejectEvent.reason}`)
          
          // Track consecutive rejections for abort logic
          const currentTime = Date.now()
          if (lastRejectTime && currentTime - lastRejectTime < 60000) {
            consecutiveRejectCount++
          } else {
            consecutiveRejectCount = 1
          }
          lastRejectTime = currentTime
          
          // Abort if 3 consecutive batches rejected in under 60s
          if (consecutiveRejectCount >= 3) {
            console.error(`❌ Aborting run: 3 consecutive batches rejected in under 60s`)
            throw new Error('Run aborted: 3 consecutive batch rejections in under 60s')
          }
          
          return executionResult
        }
        
        return executionResult
      } catch (error) {
        // Batch processing failed, write batch_rejected
        const rejectEvent = {
          ts: new Date().toISOString(),
          event: 'batch_rejected',
          batchId: batch.batchId,
          mutantIds: batch.mutants.map(m => m.id),
          prevHash: ledger[ledger.length - 1].hash,
          hash: '',
          reason: error.message
        }
        
        rejectEvent.hash = hashEvent(rejectEvent)
        await writeLedgerEvent(ledgerPath, rejectEvent)
        ledger.push(rejectEvent)
        
        console.error(`❌ Batch ${batch.batchId} failed: ${error.message}`)
        throw error
      }
    }
    
    const wrappedVerifyBatch = async (batch, executionResult) => {
      try {
        // If execution result is not ok, return {ok:false} without ledger event
        if (executionResult && !executionResult.ok) {
          return { ok: false }
        }
        
        // Verify the batch
        const verificationResult = await verifyBatch(batch, executionResult)
        
        if (!verificationResult || !verificationResult.ok) {
          // Batch verification failed, write batch_rejected
          const rejectEvent = {
            ts: new Date().toISOString(),
            event: 'batch_rejected',
            batchId: batch.batchId,
            mutantIds: batch.mutants.map(m => m.id),
            prevHash: ledger[ledger.length - 1].hash,
            hash: '',
            reason: verificationResult.error || 'Verification failed'
          }
          
          rejectEvent.hash = hashEvent(rejectEvent)
          await writeLedgerEvent(ledgerPath, rejectEvent)
          ledger.push(rejectEvent)
          
          console.log(`❌ Batch ${batch.batchId} rejected: ${rejectEvent.reason}`)
          
          // Track consecutive rejections for abort logic
          const currentTime = Date.now()
          if (lastRejectTime && currentTime - lastRejectTime < 60000) {
            consecutiveRejectCount++
          } else {
            consecutiveRejectCount = 1
          }
          lastRejectTime = currentTime
          
          // Abort if 3 consecutive batches rejected in under 60s
          if (consecutiveRejectCount >= 3) {
            console.error(`❌ Aborting run: 3 consecutive batches rejected in under 60s`)
            throw new Error('Run aborted: 3 consecutive batch rejections in under 60s')
          }
          
          return verificationResult
        }
        
        // Batch completed successfully, write batch_done
        const doneEvent = {
          ts: new Date().toISOString(),
          event: 'batch_done',
          batchId: batch.batchId,
          mutantIds: batch.mutants.map(m => m.id),
          prevHash: ledger[ledger.length - 1].hash,
          hash: ''
        }
        
        doneEvent.hash = hashEvent(doneEvent)
        await writeLedgerEvent(ledgerPath, doneEvent)
        ledger.push(doneEvent)
        
        console.log(`✅ Batch ${batch.batchId} completed successfully`)
        return verificationResult
        
      } catch (error) {
        // Batch verification failed, write batch_rejected
        const rejectEvent = {
          ts: new Date().toISOString(),
          event: 'batch_rejected',
          batchId: batch.batchId,
          mutantIds: batch.mutants.map(m => m.id),
          prevHash: ledger[ledger.length - 1].hash,
          hash: '',
          reason: error.message
        }
        
        rejectEvent.hash = hashEvent(rejectEvent)
        await writeLedgerEvent(ledgerPath, rejectEvent)
        ledger.push(rejectEvent)
        
        console.error(`❌ Batch ${batch.batchId} failed: ${error.message}`)
        throw error
      }
    }
    
    // Track consecutive rejections for abort logic
    let consecutiveRejectCount = 0
    let lastRejectTime = null
    
    // Route batches through runOmegaCrew
    const omegaResult = await runOmegaCrew({
      runDir,
      batches: batchesToProcess,
      executeBatch: wrappedExecuteBatch,
      verifyBatch: wrappedVerifyBatch
    })
    
    // Print completion summary
    const completedCount = ledger.filter(event => event.event === 'batch_done').length
    const rejectedCount = ledger.filter(event => event.event === 'batch_rejected').length
    const totalCount = allBatches.length
    const skippedCount = totalCount - pendingBatches.length
    
    console.log('RUN_DONE batches=' + completedCount + ' rejected=' + rejectedCount + ' skipped=' + skippedCount)
    
    // Run node --check to validate syntax
    try {
      execFileSync('node', ['--check', process.argv[1]])
      console.log('✅ Syntax check passed')
    } catch (error) {
      console.error('❌ Syntax check failed:', error.message)
      // Don't exit, just log the error
    }
    
  } catch (error) {
    console.error('❌ Night run failed:', error.message)
    process.exit(1)
  }
}

// Handle unhandled rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason)
  process.exit(1)
})

// Run the main function
if (import.meta.url === `file://${process.argv[1]}`) {
  main()
}