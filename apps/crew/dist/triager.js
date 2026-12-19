import path from 'path';
import { promises as fs } from 'fs';
export class Triager {
    ledger;
    stateMachine;
    config;
    runDir;
    isRunning = false;
    constructor(ledger, stateMachine, config, runDir) {
        this.ledger = ledger;
        this.stateMachine = stateMachine;
        this.config = config;
        this.runDir = runDir;
    }
    async start() {
        if (this.isRunning) {
            console.log('Triager is already running');
            return;
        }
        this.isRunning = true;
        console.log('Triager started');
        // Start processing loop
        this.processLoop().catch(error => {
            console.error('Error in processing loop:', error);
        });
    }
    async stop() {
        this.isRunning = false;
        console.log('Triager stopped');
    }
    async processLoop() {
        while (this.isRunning) {
            try {
                // Get queued mutants
                const queuedMutants = this.stateMachine.getMutantsByState('queued');
                if (queuedMutants.length === 0) {
                    // Wait a bit before checking again
                    await new Promise(resolve => setTimeout(resolve, 5000));
                    continue;
                }
                // Process shard of queued mutants
                const shardSize = 16; // Max 16 KiB payload as per spec
                const shard = queuedMutants.slice(0, shardSize);
                await this.processShard(shard);
            }
            catch (error) {
                console.error('Error in triager loop:', error);
                await new Promise(resolve => setTimeout(resolve, 5000));
            }
        }
    }
    async processShard(shard) {
        console.log(`Processing shard of ${shard.length} mutants`);
        // Pre-filter: remove already-terminal mutants and duplicates
        const filteredMutants = await this.preFilterMutants(shard);
        if (filteredMutants.length === 0) {
            console.log('No mutants to triage after pre-filtering');
            return;
        }
        // Classify each mutant
        const classifications = await this.classifyMutants(filteredMutants);
        // Cluster mutants by file/function
        const clusters = this.clusterMutants(classifications);
        // Prioritize clusters
        const prioritizedClusters = this.prioritizeClusters(clusters);
        // Update mutant states with triage results
        await this.applyTriageResults(prioritizedClusters);
        // Log shard triage
        await this.ledger.writeEvent('shard_triaged', {
            shardSize: shard.length,
            processedCount: filteredMutants.length,
            classifiedCount: classifications.length,
            clusterCount: clusters.length,
        });
    }
    async preFilterMutants(mutants) {
        const filtered = [];
        for (const mutant of mutants) {
            // Skip if already terminal (shouldn't happen for queued mutants, but just in case)
            if (this.stateMachine.isTerminal(mutant.mutantId)) {
                continue;
            }
            // Skip duplicates (same mutant ID)
            const existing = this.stateMachine.getMutant(mutant.mutantId);
            if (existing && existing.state !== 'discovered') {
                continue;
            }
            // Skip static mutants (would be determined by Stryker ignoreStatic)
            // For now, we'll assume all mutants are potentially killable
            if (await this.isStaticMutant(mutant)) {
                console.log(`Skipping static mutant: ${mutant.mutantId}`);
                continue;
            }
            filtered.push(mutant);
        }
        return filtered;
    }
    async classifyMutants(mutants) {
        const classifications = [];
        for (const mutant of mutants) {
            const classification = await this.classifyMutant(mutant);
            classifications.push({
                mutant,
                classification,
                rationale: this.generateRationale(mutant, classification),
                priority: this.calculatePriority(mutant, classification),
            });
        }
        return classifications;
    }
    async classifyMutant(mutant) {
        // Read the source file to understand the context
        const sourceFile = path.join(process.cwd(), 'packages/target', mutant.file);
        let sourceContent = '';
        try {
            sourceContent = await fs.readFile(sourceFile, 'utf-8');
        }
        catch (error) {
            console.warn(`Could not read source file ${sourceFile}:`, error);
            return 'needs-human';
        }
        // Extract surrounding context
        const lines = sourceContent.split('\n');
        const contextStart = Math.max(0, mutant.line - 3);
        const contextEnd = Math.min(lines.length, mutant.line + 3);
        const context = lines.slice(contextStart, contextEnd).join('\n');
        // Classification logic based on mutation type and context
        const { mutatorName, originalText, replacementText } = mutant;
        // Simple classification rules (would be more sophisticated in real implementation)
        if (this.isBoundaryCondition(mutant, context)) {
            return 'killable';
        }
        if (this.isEquivalentMutation(mutant, context)) {
            return 'equivalent-suspected';
        }
        if (this.isComplexLogic(mutant, context)) {
            return 'needs-human';
        }
        // Default: killable
        return 'killable';
    }
    isBoundaryCondition(mutant, context) {
        // Check if this is a boundary condition (e.g., >= vs >, min/max values)
        const boundaryPatterns = [
            />=|<=|>|</,
            /min|max/,
            /boundary|limit|threshold/,
            /first|last|beginning|end/,
        ];
        return boundaryPatterns.some(pattern => pattern.test(context));
    }
    isEquivalentMutation(mutant, context) {
        // Check if this is likely an equivalent mutation
        const equivalentPatterns = [
            /&&|\|\|/, // Logical operators might be equivalent in some contexts
            /true|false/, // Boolean constants
            /0|1/, // Numeric constants
            /null|undefined/, // Nullish values
        ];
        // Also check if the change is semantically equivalent
        if (mutant.mutatorName === 'StringLiteral' && mutant.originalText === mutant.replacementText) {
            return true; // Same string value
        }
        return equivalentPatterns.some(pattern => pattern.test(context));
    }
    isComplexLogic(mutant, context) {
        // Check if this involves complex logic that might need human judgment
        const complexPatterns = [
            /recursion|loop/,
            /callback|promise|async/,
            /regex|pattern/,
            /algorithm|sort|search/,
        ];
        return complexPatterns.some(pattern => pattern.test(context));
    }
    isStaticMutant(mutant) {
        // Check if this is a static mutant (determined by Stryker ignoreStatic)
        // For now, return false (all mutants are potentially killable)
        return Promise.resolve(false);
    }
    generateRationale(mutant, classification) {
        const { mutatorName, originalText, replacementText } = mutant;
        switch (classification) {
            case 'killable':
                return `Boundary condition: changing ${originalText} to ${replacementText} affects edge cases`;
            case 'equivalent-suspected':
                return `Semantically equivalent: ${mutatorName} mutation likely preserves behavior`;
            case 'needs-human':
                return `Complex logic: ${mutatorName} requires human judgment to determine impact`;
            default:
                return 'Unknown classification';
        }
    }
    calculatePriority(mutant, classification) {
        let priority = 50; // Base priority
        // Higher priority for boundary conditions
        if (classification === 'killable') {
            priority += 30;
        }
        // Lower priority for suspected equivalents
        if (classification === 'equivalent-suspected') {
            priority -= 20;
        }
        // Lower priority for human-review needed
        if (classification === 'needs-human') {
            priority -= 40;
        }
        // Boost priority based on file complexity (would use SonarQube data in real implementation)
        if (mutant.file.includes('parser') || mutant.file.includes('field')) {
            priority += 20;
        }
        return Math.max(1, Math.min(100, priority));
    }
    clusterMutants(classifications) {
        const clusters = new Map();
        for (const classification of classifications) {
            const { mutant } = classification;
            const clusterKey = `${path.basename(mutant.file)}-${Math.floor(mutant.line / 10) * 10}`;
            if (!clusters.has(clusterKey)) {
                clusters.set(clusterKey, {
                    id: clusterKey,
                    file: mutant.file,
                    lineRange: [Math.floor(mutant.line / 10) * 10, (Math.floor(mutant.line / 10) + 1) * 10],
                    mutants: [],
                    priority: 0,
                });
            }
            clusters.get(clusterKey).mutants.push(classification);
        }
        // Calculate cluster priorities
        const clusterArray = Array.from(clusters.values());
        for (const cluster of clusterArray) {
            cluster.priority = cluster.mutants.reduce((sum, m) => sum + m.priority, 0) / cluster.mutants.length;
        }
        return clusterArray;
    }
    prioritizeClusters(clusters) {
        // Sort clusters by priority (descending)
        return clusters.sort((a, b) => b.priority - a.priority);
    }
    async applyTriageResults(prioritizedClusters) {
        for (const cluster of prioritizedClusters) {
            for (const classification of cluster.mutants) {
                const { mutant, classification: cls, rationale, priority } = classification;
                // Update mutant with triage information
                const triageData = {
                    classification: cls,
                    rationale,
                    priority,
                    clusterId: cluster.id,
                };
                // Transition mutant based on classification
                let newState;
                switch (cls) {
                    case 'killable':
                        newState = 'ready';
                        break;
                    case 'equivalent-suspected':
                        newState = 'equivalent_suspected';
                        break;
                    case 'needs-human':
                        newState = 'needs_human';
                        break;
                    default:
                        newState = 'ready';
                }
                await this.stateMachine.transitionMutant(mutant.mutantId, newState, undefined, triageData);
                console.log(`Triaged mutant ${mutant.mutantId}: ${cls} - ${rationale}`);
            }
        }
    }
    // Method to get SonarQube data for prioritization (would be implemented in real system)
    async getSonarData() {
        // Mock implementation
        return {
            coverage: {},
            complexity: {},
            issues: {},
        };
    }
    // Method to recall prior batch outcomes from Omega Memory (would be implemented in real system)
    async recallPriorOutcomes() {
        // Mock implementation
        return {
            difficultMutators: [],
            successPatterns: [],
        };
    }
}
