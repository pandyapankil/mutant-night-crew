#!/usr/bin/env node

import fs from 'fs';
import path from 'path';

// Read command line arguments
const mutationJsonPath = process.argv[2];
const outputPath = process.argv[3];

if (!mutationJsonPath || !outputPath) {
  console.error('Usage: node extract-survivors.mjs <mutation.json> <output.json>');
  process.exit(1);
}

try {
  // Read mutation.json file
  const mutationData = JSON.parse(fs.readFileSync(mutationJsonPath, 'utf8'));
  
  // Extract surviving mutants
  const survivors = [];
  
  for (const [filePath, fileData] of Object.entries(mutationData.files)) {
    if (fileData.mutants) {
      for (const mutant of fileData.mutants) {
        if (mutant.status === 'Survived' || mutant.status === 'NoCoverage') {
          survivors.push({
            file: filePath,
            id: String(mutant.id),
            mutator: mutant.mutatorName,
            status: mutant.status,
            location: mutant.location,
            replacement: mutant.replacement
          });
        }
      }
    }
  }
  
  // Write output JSON
  fs.writeFileSync(outputPath, JSON.stringify(survivors, null, 2));
  
  // Print count
  console.log(`Extracted ${survivors.length} surviving mutants to ${outputPath}`);
  
} catch (error) {
  console.error('Error:', error.message);
  process.exit(1);
}