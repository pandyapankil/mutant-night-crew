#!/usr/bin/env node

import { defineHarness } from '@future-agi/omega-core'

/**
 * Omega Crew for mutation testing overnight operations
 * 
 * This module implements a durable Omega crew that processes mutation testing
 * batches through specialized agents working in sequence using the REAL Omega API.
 */

export async function runOmegaCrew({ runDir, batches, executeBatch, verifyBatch }) {
  console.log('🚀 Starting Omega crew processing...')
  
  // Define harness with REAL Omega API
  const harness = await defineHarness({
    name: 'mutant-night-crew',
    rootDir: runDir + '/.omega', 
    sandbox: 'local'
  }).start()
  
  // Define society with specific members
  const society = harness.defineSociety({
    name: 'night-crew', 
    members: [
      {name: 'foreman', duty: 'pace queue, budget', capacity: 50},
      {name: 'triager', duty: 'classify mutants', capacity: 50},
      {name: 'tirion-hand', duty: 'run Tirion CLI batches', capacity: 50},
      {name: 'verifier', duty: 'kill proof + gate', capacity: 50},
      {name: 'reporter', duty: 'morning report artifacts', capacity: 50}
    ]
  })
  
  const results = []
  
  try {
    // Process each batch sequentially (concurrency 1)
    for (const batch of batches) {
      console.log(`Processing batch ${batch.batchId}`)
      
      // Assign work to society and capture the result for completion
      const assignResult = society.assign({id: batch.batchId, description: 'batch ' + batch.batchId})
      
      let batchResult
      let verificationOk = false
      
      try {
        // Define and start triager process for this batch
        const triager = harness.defineAgentProcess({
          name: 'triager',
          societyId: 'night-crew',
          budget: {maxTokens: 100000},
          main: async (ctx) => {
            ctx.log('classify', {batchId: batch.batchId})
            ctx.recordSpend({tokens: 1000})
            return {classification: 'killable'}
          }
        })
        
        const triagerProcess = await triager.start()
        const triagerResult = await triagerProcess
        
        // Define and start tirion-hand process for this batch
        const tirionHand = harness.defineAgentProcess({
          name: 'tirion-hand',
          societyId: 'night-crew',
          budget: {maxTokens: 100000},
          main: async (ctx) => {
            ctx.log('executing batch', {batchId: batch.batchId})
            ctx.recordSpend({tokens: 2000})
            
            // Call the real executeBatch function
            const result = await executeBatch(batch)
            
            // Capture SDK AgentProcessResult value field
            return result
          }
        })
        
        const tirionHandProcess = await tirionHand.start()
        const tirionResult = await tirionHandProcess
        
        // Log OMEGA_EXEC message after tirion-hand
        console.log(`OMEGA_EXEC ${batch.batchId} ok=${tirionResult.value.ok}`)
        
        // Define and start verifier process for this batch
        const verifier = harness.defineAgentProcess({
          name: 'verifier',
          societyId: 'night-crew',
          budget: {maxTokens: 100000},
          main: async (ctx) => {
            ctx.log('verifying batch', {batchId: batch.batchId})
            
            // Use verifyBatch with the tirion-hand result
            const v = await verifyBatch(batch, tirionResult.value)
            const verificationPassed = v && v.ok
            const receipt = await ctx.verify([
              process.execPath,
              '-e',
              verificationPassed ? 'process.exit(0)' : 'process.exit(1)'
            ])
            
            ctx.recordSpend({tokens: 1500})
            
            return {
              ok: verificationPassed,
              receiptStatus: receipt.status
            }
          }
        })
        
        const verifierProcess = await verifier.start()
        const verifierResult = await verifierProcess
        
        verificationOk = verifierResult.value && verifierResult.value.ok
        
        // Complete the batch regardless of verification status
        try {
          // Use the work item id from assign result if available, otherwise use batchId
          const workItemId = assignResult?.workItemId || batch.batchId
          society.complete(workItemId)
          console.log(`OMEGA_COMPLETE ${batch.batchId}`)
        } catch (error) {
          console.error(`OMEGA_COMPLETE ${batch.batchId} failed:`, error.message)
        }
        
        // Only define and start reporter process if verification passed
        if (verificationOk) {
          // Define and start reporter process for this batch
          const reporter = harness.defineAgentProcess({
            name: 'reporter',
            societyId: 'night-crew',
            budget: {maxTokens: 100000},
            main: async (ctx) => {
              ctx.log('reporting batch artifacts', {batchId: batch.batchId})
              
              const report = {
                batchId: batch.batchId,
                ts: new Date().toISOString(),
                ok: true
              }
              
              // Use ctx.artifacts.put to store the report
              await ctx.artifacts.put(JSON.stringify(report, null, 2), {
                kind: 'json',
                label: batch.batchId
              })
              
              ctx.recordSpend({tokens: 500})
              return {reportStored: true}
            }
          })
          
          const reporterProcess = await reporter.start()
          await reporterProcess
        }
        
        batchResult = {batchId: batch.batchId, ok: verificationOk}
        results.push(batchResult)
        
        // Log OMEGA_BATCH message
        console.log(`OMEGA_BATCH ${batch.batchId} ok=${verificationOk}`)
        
      } catch (error) {
        console.error(`Error processing batch ${batch.batchId}:`, error.message)
        batchResult = {batchId: batch.batchId, ok: false}
        results.push(batchResult)
        
        // Log OMEGA_BATCH message for failure
        console.log(`OMEGA_BATCH ${batch.batchId} ok=false`)
        
        // Continue with next batch, don't stop
      }
    }
  } finally {
    // Stop the harness
    await harness.stop()
  }
  
  // Print success indicator as specified
  console.log('OMEGA_CREW_OK')
  
  return {results}
}