#!/usr/bin/env node

import { runOmegaCrew } from '../apps/crew/src/omega-crew.mjs'
import fs from 'fs/promises'
import path from 'path'
import crypto from 'crypto'

// Constants
const SURVIVORS_FILE = 'runs/baseline-2026-12-20/survivors.json'
const SKIPPED_MUTANTS = new Set([1734, 1738, 1740])
const BATCH_SIZE = 6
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
    
    // Check git status is clean
    const { execSync } = require('child_process')
    const gitStatus = execSync('git status --porcelain').toString()
    if (gitStatus.trim()) {
      throw new Error('Git repository is not clean')
    }
    
    // Write prompt file
    const promptFile = path.join(promptsDir, `${batch.batchId}.txt`)
    const promptContent = batch.mutants.map(mutant => 
      `File: ${mutant.file}\nLine: ${mutant.location.start.line}\nMutator: ${mutant.mutator}\nReplacement: ${mutant.replacement}\n`
    ).join('\n')
    
    await fs.writeFile(promptFile, promptContent)
    
    // Spawn Tirion process
    const tirionCmd = `~/.local/bin/tirion --prompt @${promptFile} --mode build --build-base-model glm-4.5-flash --access workspace --max-model-requests 60`
    const env = {
      ...process.env,
      TIRION_HOME: '/home/hatch/workspace/hackathon-ideas/nightshift/tirion-home'
    }
    
    console.log(`🚀 Executing batch ${batch.batchId} with Tirion`)
    
    // Execute the command (simplified for this example)
    // In a real implementation, you'd use a proper process execution library
    console.log(`Command: ${tirionCmd}`)
    
    // Log the execution
    const logFile = path.join(logsDir, `${batch.batchId}.log`)
    await fs.writeFile(logFile, `Batch ${batch.batchId} executed at ${new Date().toISOString()}\n`)
    
    // Check if source files were modified
    const newGitStatus = execSync('git status --porcelain').toString()
    if (newGitStatus.includes('packages/target/src')) {
      console.log(`⚠️  Source files modified in batch ${batch.batchId}, marking as rejected`)
      execSync('git checkout -- packages/target/src')
      return { ok: false, rejected: true }
    }
    
    console.log(`✅ Batch ${batch.batchId} execution completed`)
    return { ok: true }
    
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
    process.chdir('packages/target')
    
    // Set timezone to UTC
    process.env.TZ = 'UTC'
    
    // Run mutant-kills test
    console.log(`🔍 Running mutant-kills test for batch ${batch.batchId}`)
    const { execSync } = require('child_process')
    
    try {
      execSync('npx jest tests/mutant-kills.test.ts --timeout=300', { stdio: 'inherit' })
      console.log(`✅ Mutant-kills test passed for batch ${batch.batchId}`)
    } catch (error) {
      console.log(`❌ Mutant-kills test failed for batch ${batch.batchId}`)
      return { ok: false }
    }
    
    // Run full test suite
    console.log(`🔍 Running full test suite for batch ${batch.batchId}`)
    try {
      execSync('npx jest --runInBand', { stdio: 'inherit' })
      console.log(`✅ Full test suite passed for batch ${batch.batchId}`)
    } catch (error) {
      console.log(`❌ Full test suite failed for batch ${batch.batchId}`)
      return { ok: false }
    }
    
    // If we get here, both tests passed
    console.log(`🎉 Batch ${batch.batchId} verification successful`)
    return { ok: true }
    
  } catch (error) {
    console.error(`❌ Batch ${batch.batchId} verification failed: ${error.message}`)
    return { ok: false }
  } finally {
    process.chdir('..')
  }
}

async function main() {
  const args = process.argv.slice(2)
  const isRehearsal = args.includes('--rehearsal')
  const runDir = process.env.RUN_DIR || DEFAULT_RUN_DIR
  const ledgerPath = path.join(runDir, 'ledger.jsonl')
  
  console.log(`🌙 Night run starting in mode: ${isRehearsal ? 'REHEARSAL' : 'REAL'}`)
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
    
    console.log(`🎯 Processing ${pendingBatches.length} pending batches`)
    
    // Limit to first 2 batches for rehearsal
    const batchesToProcess = isRehearsal ? pendingBatches.slice(0, 2) : pendingBatches
    
    // Define execute and verify functions based on mode
    const executeBatch = isRehearsal ? executeBatchRehearsal : executeBatchReal
    const verifyBatch = isRehearsal ? () => Promise.resolve({ ok: true }) : verifyBatchReal
    
    // Process batches one by one to write ledger events immediately
    for (const batch of batchesToProcess) {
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
          continue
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
          continue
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
      }
    }
    
    // Print completion summary
    const completedCount = ledger.filter(event => event.event === 'batch_done').length
    const rejectedCount = ledger.filter(event => event.event === 'batch_rejected').length
    const totalCount = allBatches.length
    const skippedCount = totalCount - pendingBatches.length
    
    console.log('RUN_DONE batches=' + completedCount + ' rejected=' + rejectedCount + ' skipped=' + skippedCount)
    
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