#!/usr/bin/env node

/**
 * Omega smoke test script
 * 
 * Keyless smoke test for the Omega crew functionality with fake batches
 * and stub implementations of executeBatch/verifyBatch.
 */

import { runOmegaCrew } from '../apps/crew/src/omega-crew.mjs'
import { promises as fs } from 'fs'
import path from 'path'

console.log('🔥 Running Omega crew smoke test...')

// Fake batch data for testing
const fakeBatches = [
  {
    batchId: 'smoke-batch-001',
    mutants: [
      { id: 'mutant-001', file: 'src/Parser.ts', line: 42 },
      { id: 'mutant-002', file: 'src/Field.ts', line: 17 }
    ],
    description: 'First smoke test batch'
  },
  {
    batchId: 'smoke-batch-002', 
    mutants: [
      { id: 'mutant-003', file: 'src/Tokenizer.ts', line: 89 },
      { id: 'mutant-004', file: 'src/Validator.ts', line: 23 }
    ],
    description: 'Second smoke test batch'
  }
]

// Stub executeBatch function
async function executeBatch(batch) {
  console.log(`🔧 Executing batch ${batch.batchId}...`)
  
  // Simulate some processing time
  await new Promise(resolve => setTimeout(resolve, 1000))
  
  return {
    exitCode: 0,
    output: `Mock execution completed for ${batch.batchId}`,
    filesModified: [],
    testsGenerated: [`test-${batch.batchId}.js`]
  }
}

// Stub verifyBatch function  
async function verifyBatch(batch, result) {
  console.log(`✅ Verifying batch ${batch.batchId}...`)
  
  // Simulate verification
  await new Promise(resolve => setTimeout(resolve, 500))
  
  return {
    exitCode: 0,
    verificationPassed: true,
    message: `Verification passed for ${batch.batchId}`
  }
}

async function main() {
  try {
    const runDir = './runs'
    
    console.log('📊 Setting up test environment...')
    
    // Ensure runs directory exists
    await fs.mkdir(runDir, { recursive: true })
    await fs.mkdir(path.join(runDir, 'artifacts'), { recursive: true })
    
    console.log('🚀 Starting Omega crew processing...')
    
    // Run the Omega crew with fake data
    const result = await runOmegaCrew({
      runDir,
      batches: fakeBatches,
      executeBatch,
      verifyBatch
    })
    
    console.log('')
    console.log('🎉 Omega crew smoke test completed!')
    console.log('📊 Results summary:')
    console.log(`   - Total batches processed: ${result.receipts}`)
    console.log(`   - Successful batches: ${result.results.filter(r => r.status === 'completed').length}`)
    console.log(`   - Failed batches: ${result.results.filter(r => r.status === 'error').length}`)
    
    console.log('')
    console.log('📋 Detailed results:')
    result.results.forEach(batch => {
      console.log(`   - ${batch.batchId}: ${batch.status}`)
      if (batch.error) {
        console.log(`     Error: ${batch.error}`)
      }
    })
    
    // Verify expected results
    const allCompleted = result.results.every(r => r.status === 'completed')
    if (allCompleted && result.receipts === 2) {
      console.log('')
      console.log('✅ All tests passed!')
      process.exit(0)
    } else {
      console.log('')
      console.log('❌ Some tests failed!')
      process.exit(1)
    }
    
  } catch (error) {
    console.error('❌ Smoke test failed:', error)
    process.exit(1)
  }
}

// Handle signals gracefully
process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down...')
  process.exit(0)
})

process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down...')
  process.exit(0)
})

// Run the smoke test
main().catch(error => {
  console.error('❌ Smoke test failed:', error)
  process.exit(1)
})