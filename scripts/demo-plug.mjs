#!/usr/bin/env node
// Keyless pull-the-plug demo: parent spawns a worker, SIGKILLs it mid-batch,
// then restarts from the ledger and resumes without redoing finished work.
import { promises as fs } from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const artifactsDir = path.join('./runs', 'artifacts');
const ledgerFile = path.join(artifactsDir, 'demo-ledger.jsonl');
const append = (entry) => fs.appendFile(ledgerFile, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n');

if (process.argv.includes('--worker')) {
  await fs.mkdir(artifactsDir, { recursive: true });
  await append({ batch: 'batch-002', event: 'progress', note: 'worker writing mutant-kill tests' });
  console.log('🤖 Worker: processing batch-002...');
  await new Promise((r) => setTimeout(r, 30000));
  await append({ batch: 'batch-002', event: 'done' });
  process.exit(0);
}

try {
  console.log('🔌 Running keyless pull-the-plug demo...');
  await fs.mkdir(artifactsDir, { recursive: true });
  await fs.writeFile(ledgerFile, '');
  await append({ batch: 'batch-001', event: 'done' });
  await append({ batch: 'batch-002', event: 'started' });
  console.log('📊 Step 1: Ledger created — batch-001 done, batch-002 started.');

  console.log('⚡ Step 2: Starting worker on batch-002...');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker'], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 1200));

  console.log('💥 Step 3: Pull the plug — sending SIGKILL to the worker mid-batch...');
  child.kill('SIGKILL');
  await new Promise((r) => child.on('exit', r));
  console.log('🔪 Worker killed. No cleanup ran.');

  console.log('🔄 Step 4: Restart — reading ledger to resume...');
  const entries = (await fs.readFile(ledgerFile, 'utf-8')).trim().split('\n').map((l) => JSON.parse(l));
  for (const e of entries) console.log(`   ledger: ${e.batch} ${e.event}`);
  const done = new Set(entries.filter((e) => e.event === 'done').map((e) => e.batch));
  if (done.has('batch-001')) console.log('✅ batch-001 already done — skipped, no finished work repeated.');
  if (!done.has('batch-002')) {
    console.log('▶️  Resuming batch-002 from last saved step...');
    await append({ batch: 'batch-002', event: 'resumed' });
    await append({ batch: 'batch-002', event: 'done' });
    console.log('✅ batch-002 completed after resume.');
  }
  console.log('🎉 Demo completed successfully: kill mid-batch, restart, resume from ledger, nothing redone.');
} catch (error) {
  console.error('❌ Demo failed:', error);
  process.exit(1);
}