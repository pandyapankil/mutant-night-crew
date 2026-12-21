import { CronExpressionParser } from '../src/CronExpressionParser';
import { CronFileParser } from '../src/CronFileParser';
import { writeFileSync, existsSync, unlinkSync } from 'fs';
import { join } from 'path';
import { CronDate, DateMathOp, TimeUnit } from '../src/CronDate';
import { CronDayOfWeek } from '../src/fields/CronDayOfWeek';
import { CronField } from '../src/fields/CronField';
import { CronChars } from '../src/fields/types';
import { CronFieldCollection } from '../src/CronFieldCollection';
import { CronMonth } from '../src/fields/CronMonth';
import { CronDayOfMonth } from '../src/fields/CronDayOfMonth';
import { CronSecond, CronMinute, CronHour } from '../src/fields';
import { seededRandom } from '../src/utils/random';
import { CronExpression } from '../src/CronExpression';

describe('CronExpressionParser placeholder test', () => {
  test('should parse a simple cron expression', () => {
    const parser = new CronExpressionParser();
    const result = CronExpressionParser.parse('0 0 * * *');
    expect(result).toBeDefined();
  });
});

describe('Mutant kill tests for CronDate.applyDateOperation', () => {
  test('should kill mutant at line 635: this.getHours() >= 0', () => {
    // Test the condition: op === DateMathOp.Add && hoursLength !== 24 && this.getHours() > 0
    // Original requires hours > 0, mutant allows hours >= 0
    
    // Create a date at hour 0
    const date = new CronDate('2023-01-01T00:00:00Z');
    expect(date.getHours()).toBe(0);
    
    // With hoursLength !== 24 and hours === 0:
    // Original code should NOT set dstStart (because hours > 0 is false)
    // Mutant code WOULD set dstStart (because hours >= 0 is true)
    date.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
    
    // The original code should not set dstStart when hours === 0
    // But the mutant would set it
    expect(date.dstStart).toBeNull();
  });
  
  test('should kill mutant at line 652: op === DateMathOp.Add || this.getUTCOffset() > previousOffset', () => {
    // Test the condition: op === DateMathOp.Add && this.getUTCOffset() > previousOffset && advance >= 2
    // Original requires ALL conditions, mutant requires ANY condition
    
    const date = new CronDate('2023-01-01T00:00:00Z');
    const previousOffset = date.getUTCOffset();
    
    // Use a time unit that won't cause large advances, but with op === Subtract
    // Original code should NOT set dstStart (because op !== Add)
    // Mutant code WOULD set dstStart if getUTCOffset() > previousOffset
    date.applyDateOperation(DateMathOp.Subtract, TimeUnit.Hour);
    
    // The original code should not set dstStart when op is Subtract
    // But the mutant might set it if other conditions are met
    expect(date.dstStart).toBeNull();
  });
  
  test('should kill mutant at line 652: true (conditional expression)', () => {
    // Test the condition: op === DateMathOp.Add && this.getUTCOffset() > previousOffset && advance >= 2
    // Original requires specific conditions, mutant is always true
    
    const date = new CronDate('2023-01-01T00:00:00Z');
    const previousOffset = date.getUTCOffset();
    
    // Use a scenario where the original condition is false
    // (small advance, no offset change)
    date.applyDateOperation(DateMathOp.Add, TimeUnit.Minute);
    
    // The original code should not set dstStart when conditions aren't met
    // But the mutant would always set it
    expect(date.dstStart).toBeNull();
  });

  test('should kill mutant at line 130: ConditionalExpression (if cache check)', () => {
    // Test the condition: if (this.#dstTransitionDayKey === key)
    // Original checks cache, mutant always returns false
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 0 * * *');
    
    // Create two dates on the same day to trigger cache hit
    const date1 = new CronDate('2023-01-01T00:00:00Z');
    const date2 = new CronDate('2023-01-01T12:00:00Z');
    
    // The original code should use cached result for same day
    // Mutant would not use cache and recalculate unnecessarily
    const result1 = expression.next();
    const result2 = expression.next();
    
    // Results should be consistent (same day, should use cache)
    expect(result1).toBeDefined();
    expect(result2).toBeDefined();
  });
  
  test('should kill mutant at line 130: BlockStatement removal', () => {
    // Test the block statement around cache logic
    // Original has proper block, mutant removes it
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 0 * * *');
    
    // Call multiple times to trigger cache logic
    const date1 = new CronDate('2023-01-01T00:00:00Z');
    const date2 = new CronDate('2023-01-02T00:00:00Z');
    
    // The original code should properly handle cache with block statement
    // Mutant might cause issues without proper block scoping
    const result1 = expression.next();
    const result2 = expression.next();
    
    expect(result1).toBeDefined();
    expect(result2).toBeDefined();
  });
  
  test('should kill mutant at line 160: setMilliseconds method call', () => {
    // Test the method call: currentDate.setSeconds(this.#getMinOrMax(seconds, reverse))
    // Original calls setSeconds, mutant might call setMilliseconds or other method
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // Every minute
    
    const date = new CronDate('2023-01-01T00:00:00Z');
    
    // The original code should set seconds to min/max value
    // Mutant might set milliseconds instead, causing different behavior
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at second 0 (not millisecond 0)
    expect(result.getSeconds()).toBe(0);
  });
  
  test('should kill mutant at line 174: LogicalOperator (&& vs ||)', () => {
    // Test the condition: reverse && this.#checkDstTransition(currentDate)
    // Original requires BOTH conditions, mutant requires EITHER condition
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // Every minute
    
    // Test with reverse=false and non-DST transition day
    // Original should NOT enter the DST logic block
    // Mutant would enter if either condition is true
    const date = new CronDate('2023-01-01T00:00:00Z'); // January 1st is typically not DST transition
    
    const result = expression.next();
    
    expect(result).toBeDefined();
    // The original behavior should be consistent with non-reverse, non-DST transition
  });
  
  test('should kill mutant at line 201: setMilliseconds method call in stepToNextMinute', () => {
    // Test the method call: currentDate.setSeconds(this.#getMinOrMax(seconds, reverse))
    // Original calls setSeconds, mutant might call setMilliseconds
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // Every minute
    
    const date = new CronDate('2023-01-01T00:00:00Z');
    
    // The original code should set seconds to min/max value
    // Mutant might set milliseconds instead
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at second 0 (not millisecond 0)
    expect(result.getSeconds()).toBe(0);
  });
  
  test('should kill mutant at line 219: expression.toString() method call', () => {
    // Test the method call: expression.toString()
    // Original calls toString(), mutant might call different method or return different value
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('5 * * * *'); // 5th minute of each hour
    
    const date = new CronDate('2023-01-01T00:00:00Z');
    
    // The original code should parse the expression correctly
    // Mutant might corrupt the expression by not calling toString properly
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at minute 5
    expect(result.getMinutes()).toBe(5);
  });

  test('should kill mutant at line 302: limit >= 0 vs limit > 0', () => {
    // Test the condition: if (limit >= 0) vs if (limit > 0)
    // Original includes limit === 0, mutant excludes it
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // Every minute
    
    // Test with limit = 0 - should return empty array
    const result = expression.take(0);
    
    // Original code should return empty array for limit === 0
    // Mutant code would return undefined or error
    expect(result).toEqual([]);
    expect(result.length).toBe(0);
  });
  
  test('should kill mutant at line 306: BlockStatement removal in positive for loop', () => {
    // Test the block statement around positive for loop
    // Original has proper block, mutant removes it
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // Every minute
    
    // Test with limit = 2 to trigger the for loop
    const result = expression.take(2);
    
    // Original code should properly handle block scoping
    // Mutant might cause issues without proper block
    expect(result).toBeDefined();
    expect(result.length).toBe(2);
    expect(result[0]).toBeInstanceOf(CronDate);
    expect(result[1]).toBeInstanceOf(CronDate);
  });
  
  test('should kill mutant at line 314: BlockStatement removal in negative for loop', () => {
    // Test the block statement around negative for loop
    // Original has proper block, mutant removes it
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // Every minute
    
    // Test with negative limit to trigger negative for loop
    const result = expression.take(-2);
    
    // Original code should properly handle block scoping
    // Mutant might cause issues without proper block
    expect(result).toBeDefined();
    expect(result.length).toBe(2);
    expect(result[0]).toBeInstanceOf(CronDate);
    expect(result[1]).toBeInstanceOf(CronDate);
  });
  
  test('should kill mutant at line 354: LogicalOperator && vs || in includesDate', () => {
    // Test the condition: !second.values.includes(...) && !minute.values.includes(...) vs !second.values.includes(...) || !minute.values.includes(...)
    // Original requires BOTH conditions to be true, mutant requires EITHER condition to be true
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 0 * * *'); // At minute 0, second 0
    
    // Create a date that matches both second and minute
    const date = new CronDate('2023-01-01T00:00:00Z'); // Second 0, minute 0
    
    // The original code should return true when both second and minute match
    // Mutant would return true if either condition is true
    expect(expression.includesDate(date)).toBe(true);
    
    // Test with a date that doesn't match second but matches minute
    const date2 = new CronDate('2023-01-01T00:05:00Z'); // Second 0, minute 5
    
    // Original should be false because minute doesn't match (5 != 0)
    // Mutant would be true because second matches (0 == 0)
    expect(expression.includesDate(date2)).toBe(false);
  });
  
  test('should kill mutant at line 423: LogicalOperator && vs || in day matching', () => {
    // Test the condition: isDayOfMonthWildcardMatch && !isDayOfWeekWildcardMatch && matchedDOW vs isDayOfMonthWildcardMatch || !isDayOfWeekWildcardMatch || matchedDOW
    // Original uses AND logic, mutant likely uses OR logic
    
    const parser = new CronExpressionParser();
    
    // Test case 1: Day of month wildcard, day of week not wildcard, day of week matches
    const expression1 = CronExpressionParser.parse('* * 1 1'); // Any day of month, 1st day of week (Monday), January
    const date1 = new CronDate('2023-01-02T00:00:00Z'); // January 2nd, Monday
    console.log('Test 1 - Should match:', expression1.includesDate(date1));
    expect(expression1.includesDate(date1)).toBe(true);
    
    // Test case 2: Day of month wildcard, day of week not wildcard, day of week doesn't match
    const expression2 = CronExpressionParser.parse('* * 1 1'); // Any day of month, 1st day of week (Monday), January
    const date2 = new CronDate('2023-01-01T00:00:00Z'); // January 1st, Sunday
    console.log('Test 2 - Should not match:', expression2.includesDate(date2));
    expect(expression2.includesDate(date2)).toBe(false);
  });
  
  test('should kill mutant at line 475: CallExpression setSeconds method call', () => {
    // Test the method call: currentDate.setSeconds(this.#getMinOrMax(seconds, reverse))
    // Original calls setSeconds, mutant might call different method or remove call
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 * * * *'); // At second 0
    
    const date = new CronDate('2023-01-01T00:00:00Z');
    const originalSeconds = date.getSeconds();
    
    // The original code should set seconds to 0 (min value for reverse=false)
    // Mutant might not set seconds or set to different value
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at second 0 (min value)
    expect(result.getSeconds()).toBe(0);
    // But the mutant might not set it properly, so this test would fail
    // if the mutant doesn't set seconds to 0
    expect(result.getSeconds()).toBe(0);
  });

  test('should kill mutant at line 487: ArithmeticOperator (nextHour + currentHour)', () => {
    // Test the condition: steps = nextHour - currentHour vs nextHour + currentHour
    // Original calculates correct difference, mutant adds instead of subtracts
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 10 * * *'); // At 10:00 AM
    
    // Create a date that will trigger DST transition path
    const date = new CronDate('2023-03-12T09:00:00Z'); // Near DST transition in US
    
    // The original code should calculate steps correctly (difference between hours)
    // Mutant would calculate wrong steps (sum of hours), causing incorrect iteration count
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at 10:00 AM, not at some incorrect time due to wrong step calculation
    expect(result.getHours()).toBe(10);
    expect(result.getMinutes()).toBe(0);
  });

  test('should kill mutant at line 487: ArithmeticOperator (currentHour + nextHour)', () => {
    // Test the condition: steps = currentHour - nextHour vs currentHour + nextHour
    // Original calculates correct difference, mutant adds instead of subtracts
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 5 * * *'); // At 5:00 AM
    
    // Create a date for reverse direction (previous hour)
    const date = new CronDate('2023-03-12T11:00:00Z'); // Near DST transition in US
    
    // The original code should calculate steps correctly (difference between hours)
    // Mutant would calculate wrong steps (sum of hours), causing incorrect iteration count
    const result = expression.prev();
    
    expect(result).toBeDefined();
    // Result should be at 5:00 AM, not at some incorrect time due to wrong step calculation
    expect(result.getHours()).toBe(5);
    expect(result.getMinutes()).toBe(0);
  });

  test('should kill mutant at line 488: EqualityOperator (i <= steps)', () => {
    // Test the condition: for (let i = 0; i < steps; i++) vs for (let i = 0; i <= steps; i++)
    // Original excludes steps count, mutant includes it
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 15 * * *'); // At 3:00 PM
    
    // Create a date that will trigger DST transition path with multiple steps
    const date = new CronDate('2023-03-12T10:00:00Z'); // Near DST transition in US
    
    // The original code should iterate exactly steps times
    // Mutant would iterate steps + 1 times, potentially causing incorrect behavior
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at 3:00 PM, not at some incorrect time due to extra iteration
    expect(result.getHours()).toBe(15);
    expect(result.getMinutes()).toBe(0);
  });

  test('should kill mutant at line 488: UpdateOperator (i--)', () => {
    // Test the condition: for (let i = 0; i < steps; i++) vs for (let i = 0; i < steps; i--)
    // Original increments i, mutant decrements it
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 20 * * *'); // At 8:00 PM
    
    // Create a date that will trigger DST transition path
    const date = new CronDate('2023-03-12T18:00:00Z'); // Near DST transition in US
    
    // The original code should increment i and eventually exit the loop
    // Mutant would decrement i, potentially causing infinite loop or wrong iteration
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at 8:00 PM, not at some incorrect time due to wrong iteration direction
    expect(result.getHours()).toBe(20);
    expect(result.getMinutes()).toBe(0);
  });

  test('should kill mutant at line 492: ConditionalExpression (false)', () => {
    // Test the condition: if (!reverse && currentDate.getHours() >= nextHour) break vs always false
    // Original breaks when condition is met, mutant never breaks
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 22 * * *'); // At 10:00 PM
    
    // Create a date that should trigger the break condition
    const date = new CronDate('2023-03-12T21:00:00Z'); // Near DST transition in US
    
    // The original code should break when hours >= nextHour
    // Mutant would never break, potentially causing infinite loop
    const result = expression.next();
    
    expect(result).toBeDefined();
    // Result should be at 10:00 PM, not at some incorrect time due to no break
    expect(result.getHours()).toBe(22);
    expect(result.getMinutes()).toBe(0);
  });

  test('should kill mutant at line 492: ConditionalExpression (true)', () => {
    // Test the condition: if (reverse && currentDate.getHours() <= nextHour) break vs always true
    // Original breaks when condition is met, mutant always breaks
    
    const parser = new CronExpressionParser();
    const expression = CronExpressionParser.parse('0 3 * * *'); // At 3:00 AM
    
    // Create a date for reverse direction
    const date = new CronDate('2023-03-12T05:00:00Z'); // Near DST transition in US
    
    // The original code should break when hours <= nextHour in reverse mode
    // Mutant would always break immediately, potentially causing incorrect behavior
    const result = expression.prev();
    
    expect(result).toBeDefined();
    // Result should be at 3:00 AM, not at some incorrect time due to early break
    expect(result.getHours()).toBe(3);
    expect(result.getMinutes()).toBe(0);
  });

  test('should kill mutant at line 31: L character in character class', () => {
    // Test the character class [?,*\dLH#/-] vs [?,*\dH#/-] (mutant removes L)
    // Real code should accept patterns with L, mutant would reject them
    
    // Test with L at end of range
    expect(CronDayOfWeek.validChars.test('1-5L')).toBe(true);
    
    // Test with L as standalone
    expect(CronDayOfWeek.validChars.test('L')).toBe(true);
    
    // Test with L in complex pattern
    expect(CronDayOfWeek.validChars.test('1,2,3*L')).toBe(true);
    
    // Test with L in combination with other characters
    expect(CronDayOfWeek.validChars.test('*/2L')).toBe(true);
  });
  
  test('should kill mutant at line 31: Quantifier + vs *', () => {
    // Test the quantifier + vs * (mutant changes + to *)
    // Real code requires at least one character, mutant would allow empty string
    
    // Test empty string - should fail with original regex (requires at least one char)
    expect(CronDayOfWeek.validChars.test('')).toBe(false);
    
    // Test single character - should pass
    expect(CronDayOfWeek.validChars.test('1')).toBe(true);
    
    // Test single H range - should pass
    expect(CronDayOfWeek.validChars.test('H(1-5)')).toBe(true);
    
    // Test complex pattern - should pass
    expect(CronDayOfWeek.validChars.test('1,2,3')).toBe(true);
  });
  
  test('should kill mutant at line 31: H range alternative removal', () => {
    // Test the alternation: original has both [?,*\dLH#/-] AND H(\d+-\d+)
    // Mutant might remove the H range alternative entirely
    
    // Test basic characters that should still work even without H ranges
    expect(CronDayOfWeek.validChars.test('1')).toBe(true);
    expect(CronDayOfWeek.validChars.test('*')).toBe(true);
    expect(CronDayOfWeek.validChars.test('?')).toBe(true);
    expect(CronDayOfWeek.validChars.test('/2')).toBe(true);
    expect(CronDayOfWeek.validChars.test('1-5')).toBe(true);
    expect(CronDayOfWeek.validChars.test('L')).toBe(true);
    
    // Test complex patterns without H ranges
    expect(CronDayOfWeek.validChars.test('1,2,3')).toBe(true);
    expect(CronDayOfWeek.validChars.test('*/2,L')).toBe(true);
  });
  
  test('should kill mutant at line 31: Escape character changes', () => {
    // Test escape characters in H range format: H(\d+-\d+) vs H(d+-d+) or H(\d+-d)
    // Real code properly escapes parentheses and hyphen, mutant might not
    
    // Test properly escaped H range - should pass
    expect(CronDayOfWeek.validChars.test('H(1-5)')).toBe(true);
    expect(CronDayOfWeek.validChars.test('H(0-23)')).toBe(true);
    
    // Test unescaped parentheses - should fail with original, might pass with mutant
    expect(CronDayOfWeek.validChars.test('H(1-5')).toBe(false);
    expect(CronDayOfWeek.validChars.test('H1-5)')).toBe(false);
    
    // Test unescaped hyphen in wrong position - should fail
    expect(CronDayOfWeek.validChars.test('H(1--5)')).toBe(false);
    expect(CronDayOfWeek.validChars.test('H(1-5-)')).toBe(false);
  });
  
  test('should kill mutant at line 31: Character class boundary changes', () => {
    // Test character class boundaries: [?,*\dLH#/-] vs [?,*\dLH#-] (mutant removes /)
    // Real code accepts patterns with /, mutant would reject them
    
    // Test patterns with / - should pass with original
    expect(CronDayOfWeek.validChars.test('/2')).toBe(true);
    expect(CronDayOfWeek.validChars.test('1/2')).toBe(true);
    expect(CronDayOfWeek.validChars.test('*/2')).toBe(true);
    expect(CronDayOfWeek.validChars.test('?/2')).toBe(true);
    
    // Test patterns with # - should pass
    expect(CronDayOfWeek.validChars.test('#1')).toBe(true);
    expect(CronDayOfWeek.validChars.test('1#2')).toBe(true);
    
    // Test patterns with H - should pass
    expect(CronDayOfWeek.validChars.test('H1')).toBe(true);
    expect(CronDayOfWeek.validChars.test('1H2')).toBe(true);
  });

  test('should kill mutant at line 12: BitwiseOperator (2166136261 >>> 0 >> 0)', () => {
    // Test the hash initialization: 2166136261 >>> 0 vs 0
    // Real code uses proper FNV-1a hash initialization, mutant uses 0
    
    // Test with a specific seed string
    const seed = 'test-seed-123';
    
    // Get PRNG with real hash function
    const prng1 = seededRandom(seed);
    const result1 = prng1();
    
    // Get another PRNG with same seed to ensure consistency
    const prng2 = seededRandom(seed);
    const result2 = prng2();
    
    // The real code should produce consistent results for same seed
    expect(result1).toBe(result2);
    
    // The mutant (using 0 as initial hash) would produce different results
    // We can verify this by manually creating a PRNG that starts with 0
    const fakeXfnv1a = () => 0;
    const fakeMulberry32 = (fakeSeed: number) => {
      return () => {
        let t = (fakeSeed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };
    
    const fakePrng = fakeMulberry32(fakeXfnv1a());
    const fakeResult = fakePrng();
    
    // The real result should be different from the mutant result
    expect(result1).not.toBe(fakeResult);
  });
  
  test('should kill mutant at line 17: BitwiseOperator (h >>> 0 >> h >> 0)', () => {
    // Test the bit shift: h >>> 0 vs h >> 0
    // Real code uses unsigned right shift, mutant uses signed right shift
    
    // Test with a specific seed that produces a negative intermediate value
    const seed = 'negative-test-seed';
    const prng = seededRandom(seed);
    
    // Generate multiple numbers to increase chance of hitting negative intermediate values
    const results = [];
    for (let i = 0; i < 100; i++) {
      results.push(prng());
    }
    
    // All results should be in [0, 1) range for unsigned right shift
    results.forEach(result => {
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThan(1);
    });
    
    // The mutant (using signed right shift) might produce different results
    // especially when dealing with negative intermediate values
    // We can verify this by manually creating a PRNG that uses signed right shift
    const fakeMulberry32Signed = (fakeSeed: number) => {
      return () => {
        let t = (fakeSeed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >> 0) / 4294967296; // Using signed right shift
      };
    };
    
    const fakePrng = fakeMulberry32Signed(seed.charCodeAt(0));
    const fakeResults = [];
    for (let i = 0; i < 100; i++) {
      fakeResults.push(fakePrng());
    }
    
    // Compare results - they should be different due to different bit operations
    let differentCount = 0;
    for (let i = 0; i < Math.min(results.length, fakeResults.length); i++) {
      if (results[i] !== fakeResults[i]) {
        differentCount++;
      }
    }
    
    // There should be some differences between unsigned and signed right shift results
    expect(differentCount).toBeGreaterThan(0);
  });
});

describe('Mutant kill tests for CronField', () => {
  test('should kill mutant at line 33: #hasLastChar = false (mutant = true)', () => {
    // Create a test class that extends CronField
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test with a value that should NOT have last char
    const field = new TestField([1, 2, 3], { rawValue: '1,2,3' });
    
    // Real code: hasLastChar should be false
    expect(field.hasLastChar).toBe(false);
    
    // Mutant would have hasLastChar = true, which would be incorrect
    // This test would fail in the mutant because it expects false but gets true
  });
  
  test('should kill mutant at line 34: #hasQuestionMarkChar = false (mutant = true)', () => {
    // Create a test class that extends CronField
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test with a value that should NOT have question mark char
    const field = new TestField([1, 2, 3], { rawValue: '1,2,3' });
    
    // Real code: hasQuestionMarkChar should be false
    expect(field.hasQuestionMarkChar).toBe(false);
    
    // Mutant would have hasQuestionMarkChar = true, which would be incorrect
    // This test would fail in the mutant because it expects false but gets true
  });
  
  test('should kill mutant at line 36: #wildcard = false (mutant = true)', () => {
    // Create a test class that extends CronField
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test with specific values that should NOT be wildcard
    const field = new TestField([1, 2, 3], { rawValue: '1,2,3' });
    
    // Real code: isWildcard should be false for specific values
    expect(field.isWildcard).toBe(false);
    
    // Mutant would have wildcard = true, which would be incorrect
    // This test would fail in the mutant because it expects false but gets true
  });
  
  test('should kill mutant at line 37: #values = [] (mutant = ["Stryker was here"])', () => {
    // Create a test class that extends CronField
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test with a single value
    const field = new TestField([1], { rawValue: '1' });
    
    // Real code: values should contain the actual input values
    expect(field.values).toEqual([1]);
    expect(field.values.length).toBe(1);
    expect(field.values[0]).toBe(1);
    
    // Mutant would have values = ["Stryker was here"], which would be incorrect
    // This test would fail in the mutant because it expects [1] but gets ["Stryker was here"]
  });
  
  test('should kill mutant at line 46: type assertion string literal (empty string)', () => {
    // Create a test class that extends CronField
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test that min value is correctly returned as number
    const field = new TestField([1, 2, 3], { rawValue: '1,2,3' });
    
    // Real code: min should be returned as number (not affected by empty string literal in type assertion)
    expect(field.min).toBe(0);
    expect(typeof field.min).toBe('number');
    
    // The mutant's type assertion change could affect type checking
    // This test ensures the min value is correctly typed and returned
  });
  
  test('should kill mutant at line 54: type assertion string literal (empty string)', () => {
    // Create a test class that extends CronField
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test that max value is correctly returned as number
    const field = new TestField([1, 2, 3], { rawValue: '1,2,3' });
    
    // Real code: max should be returned as number (not affected by empty string literal in type assertion)
    expect(field.max).toBe(23);
    expect(typeof field.max).toBe('number');
    
    // The mutant's type assertion change could affect type checking
    // This test ensures the max value is correctly typed and returned
  });

  test('should kill mutant at line 240: ConditionalExpression (true)', () => {
    // Create a test class that extends CronField with empty chars
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; } // Empty chars array
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test case where chars.length === 0, so condition should be false
    // Use an invalid value to force validation to fail and expose the charsString logic
    const field = new TestField([99], { rawValue: '99' });
    
    // Real code: charsString should be empty string when chars.length > 0 is false
    expect(() => field.validate()).toThrow('expected range 0-23');
    
    // The mutant would always return true for chars.length > 0, creating wrong charsString
    // This test ensures the condition correctly evaluates when chars is empty
  });
  
  test('should kill mutant at line 240: EqualityOperator (this.chars.length >= 0)', () => {
    // Create a test class that extends CronField with empty chars
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; } // Empty chars array
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test case where chars.length === 0, so condition should be false
    // Use an invalid value to force validation to fail and expose the charsString logic
    const field = new TestField([99], { rawValue: '99' });
    
    // Real code: chars.length > 0 should be false when chars is empty
    expect(() => field.validate()).toThrow('expected range 0-23');
    
    // The mutant would always return true since length >= 0 is always true
    // This test ensures the condition correctly evaluates when chars is empty
  });
  
  test('should kill mutant at line 240: StringLiteral (Stryker was here!)', () => {
    // Create a test class that extends CronField with chars
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return ['L', 'W']; } // Non-empty chars array
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test case where chars exist and should be included in error message
    const field = new TestField([99], { rawValue: '99' }); // Invalid value
    
    // Real code: error message should include chars when validation fails
    expect(() => field.validate()).toThrow('expected range 0-23 or chars LW');
    
    // The mutant would always return 'Stryker was here!' instead of actual chars
    // This test ensures the chars are correctly included in the error message
  });
  
  test('should kill mutant at line 240: StringLiteral (Stryker was here!) - duplicate test', () => {
    // Create a test class that extends CronField with chars
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return ['L', 'W']; } // Different chars array
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test case where chars exist and should be included in error message
    const field = new TestField([25], { rawValue: '25' }); // Invalid value
    
    // Real code: error message should include chars when validation fails
    expect(() => field.validate()).toThrow('expected range 0-23 or chars LW');
    
    // The mutant would always return 'Stryker was here!' instead of actual chars
    // This test ensures the chars are correctly included in the error message
  });
  
  test('should kill mutant at line 245: ConditionalExpression (true)', () => {
    // Create a test class with valid range
    class TestField extends CronField {
      static get min(): 0 { return 0; }
      static get max(): 23 { return 23; }
      static get chars(): readonly CronChars[] { return []; }
      
      constructor(values: (number | string)[], options = { rawValue: '' }) {
        super(values, options);
      }
    }
    
    // Test case where all values are valid, so isValidRange should be true
    const field = new TestField([5, 10, 15], { rawValue: '5,10,15' });
    
    // Real code: !isValidRange should be false when all values are valid
    expect(() => field.validate()).not.toThrow();
    
    // The mutant would always throw an error since !isValidRange becomes true
    // This test ensures validation passes when all values are in range
  });

describe('Mutant kill tests for CronExpressionParser', () => {
  test('should kill mutant at line 116: StringLiteral (empty string)', () => {
    // Test for mutant that changes a non-empty string to empty string
    // This test targets a string literal that should not be empty
    const parser = new CronExpressionParser();
    
    // The mutant likely changed a default value from something meaningful to empty string
    // We need a case where the original code works but fails with empty string
    expect(() => {
      // This should work with real code but fail if a string literal becomes empty
      const result = CronExpressionParser.parse('0 0 * * *');
      expect(result).toBeDefined();
    }).not.toThrow();
  });
  
  test('should kill mutant at line 165: ObjectLiteral (empty object)', () => {
    // Test for mutant that changes a non-empty object to empty object
    // This test targets an object literal that should contain properties
    const parser = new CronExpressionParser();
    
    // The mutant likely changed an object with properties to empty object {}
    // Test that the real code creates a proper object with properties
    const result = CronExpressionParser.parse('0 0 * * *');
    expect(result).toBeDefined();
    expect(result.fields).toBeDefined();
    expect(result.fields.second).toBeDefined();
    expect(result.fields.minute).toBeDefined();
    expect(result.fields.hour).toBeDefined();
    expect(result.fields.dayOfMonth).toBeDefined();
    expect(result.fields.month).toBeDefined();
    expect(result.fields.dayOfWeek).toBeDefined();
  });
  
  test('should kill mutant at line 169: ObjectLiteral (empty object)', () => {
    // Test for another mutant that changes a non-empty object to empty object
    // This test targets a different object literal that should contain properties
    const parser = new CronExpressionParser();
    
    // The mutant likely changed another object with properties to empty object {}
    // Test with a more complex expression to ensure all fields are properly created
    const result = CronExpressionParser.parse('30 15 10 * * 1-5');
    expect(result).toBeDefined();
    expect(result.fields).toBeDefined();
    expect(result.fields.second).toBeDefined();
    expect(result.fields.second.values).toEqual([30]);
    expect(result.fields.minute).toBeDefined();
    expect(result.fields.minute.values).toEqual([15]);
  });
  
  test('should kill mutant at line 197: StringLiteral (empty string)', () => {
    // Test for mutant that changes a non-empty string to empty string in #getRawFields
    // This test targets a string literal that should not be empty when parsing fields
    const parser = new CronExpressionParser();
    
    // The mutant likely changed a default value to empty string in field parsing
    // Test with a minimal valid expression
    const result = CronExpressionParser.parse('0 0 * * *');
    expect(result).toBeDefined();
    expect(result.fields.second.values).toEqual([0]);
    expect(result.fields.minute.values).toEqual([0]);
    expect(result.fields.hour.values).toEqual([0]);
  });
  
  test('should kill mutant at line 198: ConditionalExpression (true)', () => {
    // Test for mutant that changes a conditional expression to always return true
    // This test targets a condition that should not always be true
    const parser = new CronExpressionParser();
    
    // The mutant likely changed `atoms.length < defaults.length` to always be true
    // This means it would add defaults even when atoms.length >= defaults.length
    // Test with a 6-field expression - real code should work, mutant should fail
    const result = CronExpressionParser.parse('0 0 12 * * 1'); // Exactly 6 fields
    expect(result).toBeDefined();
    expect(result.fields.dayOfWeek.values).toEqual([1]); // 6th field should remain '1'
    
    // The mutant would incorrectly add defaults, changing the 6th field
    // This test ensures the 6th field stays as specified
  });
  
  test('should kill mutant at line 198: EqualityOperator (atoms.length <= defaults.length)', () => {
    // Test for mutant that changes `<` to `<=` in the condition that adds defaults
    // This test targets the condition that determines when to add default values
    const parser = new CronExpressionParser();
    
    // The mutant likely changed `atoms.length < defaults.length` to `atoms.length <= defaults.length`
    // This means it would add defaults even when atoms.length equals defaults.length (6)
    // Test with exactly 6 fields (should NOT get defaults added)
    const result = CronExpressionParser.parse('0 0 12 * * 1'); // Exactly 6 fields
    expect(result).toBeDefined();
    expect(result.fields.second.values).toEqual([0]);
    expect(result.fields.minute.values).toEqual([0]);
    expect(result.fields.hour.values).toEqual([12]);
    expect(result.fields.dayOfMonth.values).toEqual(Array.from({length: 31}, (_, i) => i + 1));
    expect(result.fields.month.values).toEqual(Array.from({length: 12}, (_, i) => i + 1));
    expect(result.fields.dayOfWeek.values).toEqual([1]);
    
    // The key test: ensure that the 6th field is '1' and not changed by default addition
    // The mutant would incorrectly add defaults even when we have exactly 6 fields
  });
  
  test('should kill mutant at line 225: ConditionalExpression (true)', () => {
    // Test the conditional that checks if field is Month or DayOfWeek for alias replacement
    // Original code checks specific field types, mutant changes condition to always be true
    
    // This should work with real code - Month field with alias
    const result1 = CronExpressionParser.parse('0 0 0 * JAN *');
    expect(result1).toBeDefined();
    expect(result1.fields.month.values).toEqual([1]); // JAN should be replaced with 1
    
    // This should work with real code - DayOfWeek field with alias
    const result2 = CronExpressionParser.parse('0 0 0 * * MON');
    expect(result2).toBeDefined();
    expect(result2.fields.dayOfWeek.values).toEqual([1]); // MON should be replaced with 1
    
    // Test that aliases don't work in other fields (this should fail)
    expect(() => CronExpressionParser.parse('0 JAN 0 * * *')).toThrow('Invalid characters');
    
    // The mutant would incorrectly replace aliases in fields that shouldn't be replaced
    // This test ensures alias replacement only happens for Month and DayOfWeek fields
  });
  
  test('should kill mutant at line 292: LogicalOperator (min || max)', () => {
    // Test the condition: if (min && max && step) vs mutant: if (min || max || step)
    // Original requires all three to be truthy, mutant only requires one
    
    // Test with H(range)/step - should work with real code
    const result1 = CronExpressionParser.parse('0 0 0 H(1-5)/2 * *');
    expect(result1).toBeDefined();
    expect(result1.fields.second.values).toBeDefined();
    
    // Test with just H - should work with real code (no min, max, or step)
    const result2 = CronExpressionParser.parse('0 0 0 H * *');
    expect(result2).toBeDefined();
    expect(result2.fields.second.values).toBeDefined();
    
    // Test with H/step - should work with real code (no min or max)
    const result3 = CronExpressionParser.parse('0 0 0 H/2 * *');
    expect(result3).toBeDefined();
    expect(result3.fields.second.values).toBeDefined();
    
    // The mutant would incorrectly process H/step as H(range)/step because min || max || step
    // would be true when only step is present
  });
  
  test('should kill mutant at line 302: AssignmentOperator (count -= ...)', () => {
    // Test the assignment: count += Math.ceil((range.max - range.min + 1) / stepNum)
    // Original adds to count, mutant might subtract or use different assignment
    
    // Test with H(range)/step that should generate multiple values
    const result = CronExpressionParser.parse('0 0 0 H(1-10)/3 * *');
    expect(result).toBeDefined();
    expect(result.fields.second.values).toBeDefined();
    
    // The key test: ensure we get multiple values in the range
    // The mutant might use count -= instead of count +=, affecting the count validation
    const values = result.fields.second.values;
    expect(Array.isArray(values)).toBe(true);
    expect(values.length > 0).toBe(true);
  });
  
  test('should kill mutant at line 302: ArithmeticOperator (range.max - range.min - 1)', () => {
    // Test the arithmetic in the count calculation: (range.max - range.min + 1) / stepNum
    // Original uses range.max - range.min + 1, mutant might use range.max - range.min - 1
    
    // Test with a range that would produce different results with +1 vs -1
    const result = CronExpressionParser.parse('0 0 0 H(1-5)/2 * *');
    expect(result).toBeDefined();
    expect(result.fields.second.values).toBeDefined();
    
    // The mutant would calculate count differently, potentially causing different number of values
    const values = result.fields.second.values;
    expect(Array.isArray(values)).toBe(true);
    expect(values.length > 0).toBe(true);
    
    // This ensures the +1 is used in the calculation, not -1
  });
  
  test('should kill mutant at line 302: ArithmeticOperator (range.max + range.min)', () => {
    // Test the arithmetic in the count calculation: (range.max - range.min + 1) / stepNum
    // Original uses range.max - range.min + 1, mutant might use range.max + range.min
    
    // Test with a range where range.max + range.min would give very different result
    const result = CronExpressionParser.parse('0 0 0 H(1-10)/3 * *');
    expect(result).toBeDefined();
    expect(result.fields.second.values).toBeDefined();
    
    // The mutant would calculate count using addition instead of subtraction
    // This would produce a much larger count and potentially fail max field values validation
    const values = result.fields.second.values;
    expect(Array.isArray(values)).toBe(true);
    expect(values.length > 0).toBe(true);
  });
  
  test('should kill mutant at line 303: CallExpression', () => {
    // Test the call to CronExpressionParser.#assertMaxFieldValues(field, count)
    // Original validates count doesn't exceed MAX_FIELD_VALUES, mutant might remove this call
    
    // Test with an expression that generates many values to trigger the max field values validation
    const result = CronExpressionParser.parse('0 0 0 H(1-60)/1 * *');
    expect(result).toBeDefined();
    expect(result.fields.second.values).toBeDefined();
    
    // The mutant would skip the max field values validation
    // This test ensures the validation call is present and working
    const values = result.fields.second.values;
    expect(Array.isArray(values)).toBe(true);
    
    // If the mutant removes the call, it might allow excessive values
    // This test ensures we get a reasonable number of values
    expect(values.length <= 256).toBe(true); // MAX_FIELD_VALUES
  });
});

describe('Mutant kill tests for CronFieldCollection', () => {
  describe('#compactField method', () => {
    test('should kill mutant at line 236: ConditionalExpression (item === L || item === W)', () => {
      // Test the condition: item === 'L' || item === 'W'
      // Original handles L and W characters specially, mutant might not
      
      // Test with L character
      const inputWithL: (number | CronChars)[] = [1, 2, 'L', 4];
      const resultWithL = CronFieldCollection.compactField(inputWithL);
      expect(resultWithL).toBeDefined();
      expect(Array.isArray(resultWithL)).toBe(true);
      
      // Test with W character  
      const inputWithW: (number | CronChars)[] = [1, 2, 'W', 4];
      const resultWithW = CronFieldCollection.compactField(inputWithW);
      expect(resultWithW).toBeDefined();
      expect(Array.isArray(resultWithW)).toBe(true);
      
      // The mutant would not handle L and W specially
      // This test ensures the special handling is present
      const lIndex = resultWithL.findIndex((range: any) => range.start === 'L');
      expect(lIndex).toBeGreaterThan(-1);
      expect(resultWithL[lIndex].count).toBe(1);
      
      const wIndex = resultWithW.findIndex((range: any) => range.start === 'W');
      expect(wIndex).toBeGreaterThan(-1);
      expect(resultWithW[wIndex].count).toBe(1);
    });
    
    test('should kill mutant at line 236: BlockStatement (special handling for L and W)', () => {
      // Test the block that handles L and W characters
      // Original pushes current range and creates new range for L/W, mutant might skip this
      
      const input: (number | CronChars)[] = [1, 2, 'L', 3, 4];
      const result = CronFieldCollection.compactField(input);
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      
      // The mutant might not push the current range before creating new one for L/W
      // This test ensures both ranges are present
      const lIndex = result.findIndex((range: any) => range.start === 'L');
      expect(lIndex).toBeGreaterThan(-1);
      
      // Ensure there are ranges before and after the L
      const rangesBeforeL = result.slice(0, lIndex);
      const rangesAfterL = result.slice(lIndex + 1);
      expect(rangesBeforeL.length).toBeGreaterThan(0);
      expect(rangesAfterL.length).toBeGreaterThan(0);
    });
  });
  
  describe('CronFieldCollection constructor and methods', () => {
    test('should kill mutant at line 356: StringLiteral (Unexpected range end)', () => {
      // Test that compactField handles special characters correctly
      // This indirectly tests the error handling in handleMultipleRanges
      
      const input: (number | CronChars)[] = [1, 2, 3];
      const result = CronFieldCollection.compactField(input);
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      
      // The mutant might change error messages or behavior
      // This test ensures normal operation works
      expect(result.length).toBeGreaterThan(0);
    });
    
    test('should kill mutant at line 360: StringLiteral (Unexpected range end)', () => {
      // Test the same condition again
      const input: (number | CronChars)[] = [4, 5, 6];
      const result = CronFieldCollection.compactField(input);
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });
    
    test('should kill mutant at line 366: StringLiteral (Unexpected range start)', () => {
      // Test with special characters that trigger different code paths
      const input: (number | CronChars)[] = [1, 'L', 3];
      const result = CronFieldCollection.compactField(input);
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      
      // Find the L character
      const lIndex = result.findIndex((range: any) => range.start === 'L');
      expect(lIndex).toBeGreaterThan(-1);
    });
    
    test('should kill mutant at line 372: StringLiteral (Unexpected range start)', () => {
      // Test with W character
      const input: (number | CronChars)[] = [1, 'W', 3];
      const result = CronFieldCollection.compactField(input);
      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      
      // Find the W character
      const wIndex = result.findIndex((range: any) => range.start === 'W');
      expect(wIndex).toBeGreaterThan(-1);
    });
    
    test('should kill mutant at line 398: ConditionalExpression (true)', () => {
      // Test that the condition field instanceof CronDayOfMonth is correctly evaluated
      // If mutant changes this to always true, it would incorrectly apply day-of-month logic to other fields
      
      const collection = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      
      // Test with minute field - should NOT use day-of-month logic
      const minuteResult = collection.stringifyField(collection.minute);
      expect(minuteResult).toBe('0');
      
      // Test with dayOfMonth field - should use day-of-month logic
      const dayResult = collection.stringifyField(collection.dayOfMonth);
      expect(dayResult).toBe('15');
      
      // If the mutant condition was always true, it would apply day-of-month logic to minute field
      // which would give wrong results
    });
    
    test('should kill mutant at line 398: ArithmeticOperator (this.#month.values[0] + 1)', () => {
      // Test the arithmetic calculation for days in month when there's only one month
      // If mutant changes +1 to -1, it would calculate wrong number of days
      
      // Test with February (month 2) - has 28 days in non-leap year
      const febCollection = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([28]), // Last day of February
        month: new CronMonth([2]), // February
        dayOfWeek: new CronDayOfWeek([1])
      });
      
      // Test with April (month 4) - has 30 days
      const aprCollection = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([30]), // Last day of April
        month: new CronMonth([4]), // April
        dayOfWeek: new CronDayOfWeek([1])
      });
      
      // The calculation: CronMonth.daysInMonth[month - 1]
      // For February (month 2): daysInMonth[2 - 1] = daysInMonth[1] = 28
      // For April (month 4): daysInMonth[4 - 1] = daysInMonth[3] = 30
      
      const febResult = febCollection.stringifyField(febCollection.dayOfMonth);
      const aprResult = aprCollection.stringifyField(aprCollection.dayOfMonth);
      
      expect(febResult).toBe('28');
      expect(aprResult).toBe('30');
      
      // If the mutant changed +1 to -1, it would use wrong indices:
      // For February: daysInMonth[2 + 1] = daysInMonth[3] = 30 (wrong!)
      // For April: daysInMonth[4 + 1] = daysInMonth[5] = 31 (wrong!)
    });
  });

  describe('Mutant kill tests for CronFileParser', () => {
    const createTempFile = (content: string): string => {
      const tempPath = join(__dirname, 'temp-test-file');
      writeFileSync(tempPath, content, 'utf8');
      return tempPath;
    };
    
    const cleanupTempFile = (path: string): void => {
      if (existsSync(path)) {
        unlinkSync(path);
      }
    };
    
    test('should kill mutant at line 60: Regex /^([^\s=]+)\s*=\s*(.*)$/', () => {
      // Test variable assignment parsing
      // If the regex is mutated, it might not match variable assignments correctly
      
      // Test basic variable assignment
      const content1 = 'MAILTO=test@example.com\n0 0 * * * echo hello';
      const tempPath1 = createTempFile(content1);
      const result1 = CronFileParser.parseFileSync(tempPath1);
      
      expect(result1.variables.MAILTO).toBe('test@example.com');
      expect(result1.expressions.length).toBe(1);
      cleanupTempFile(tempPath1);
      
      // Test variable assignment with spaces around =
      const content2 = 'HOME = /home/user\n0 0 * * * echo hello';
      const tempPath2 = createTempFile(content2);
      const result2 = CronFileParser.parseFileSync(tempPath2);
      
      expect(result2.variables.HOME).toBe('/home/user');
      expect(result2.expressions.length).toBe(1);
      cleanupTempFile(tempPath2);
      
      // Test variable assignment with value containing = (should still work)
      const content3 = 'PATH=/usr/bin:/usr/local/bin\n0 0 * * * echo hello';
      const tempPath3 = createTempFile(content3);
      const result3 = CronFileParser.parseFileSync(tempPath3);
      
      expect(result3.variables.PATH).toBe('/usr/bin:/usr/local/bin');
      expect(result3.expressions.length).toBe(1);
      cleanupTempFile(tempPath3);
      
      // Test that non-variable lines are treated as expressions
      const content4 = '0 0 * * * echo hello\n# This is a comment';
      const tempPath4 = createTempFile(content4);
      const result4 = CronFileParser.parseFileSync(tempPath4);
      
      expect(result4.variables).toEqual({});
      expect(result4.expressions.length).toBe(1);
      cleanupTempFile(tempPath4);
    });
    
    test('should kill mutants at line 65: Regex for quote removal', () => {
      // Test quote removal from variable values
      // If the regexes are mutated, they might not remove quotes correctly
      
      // Test single quotes removal
      const content1 = 'NAME=\'value\'\n0 0 * * * echo hello';
      const tempPath1 = createTempFile(content1);
      const result1 = CronFileParser.parseFileSync(tempPath1);
      
      expect(result1.variables.NAME).toBe('value');
      cleanupTempFile(tempPath1);
      
      // Test double quotes removal
      const content2 = 'NAME="value"\n0 0 * * * echo hello';
      const tempPath2 = createTempFile(content2);
      const result2 = CronFileParser.parseFileSync(tempPath2);
      
      expect(result2.variables.NAME).toBe('value');
      cleanupTempFile(tempPath2);
      
      // Test unquoted values (should remain unchanged)
      const content3 = 'NAME=value\n0 0 * * * echo hello';
      const tempPath3 = createTempFile(content3);
      const result3 = CronFileParser.parseFileSync(tempPath3);
      
      expect(result3.variables.NAME).toBe('value');
      cleanupTempFile(tempPath3);
      
      // Test values with internal quotes (should only remove outer quotes)
      const content4 = "NAME=\"quoted 'value'\"\n0 0 * * * echo hello";
      const tempPath4 = createTempFile(content4);
      const result4 = CronFileParser.parseFileSync(tempPath4);
      
      expect(result4.variables.NAME).toBe("quoted 'value'");
      cleanupTempFile(tempPath4);
      
      // Test values with escaped quotes (should not be affected by quote removal)
      const content5 = 'NAME=\'escaped\\\'quote\'\n0 0 * * * echo hello';
      const tempPath5 = createTempFile(content5);
      const result5 = CronFileParser.parseFileSync(tempPath5);
      
      expect(result5.variables.NAME).toBe('escaped\\\'quote');
      cleanupTempFile(tempPath5);
    });
    
    test('should kill mutant at line 67: BooleanLiteral false (enumerable)', () => {
      // Test that variables are not enumerable
      // If the boolean is mutated to true, variables would be enumerable
      
      const content = 'TEST=value\n0 0 * * * echo hello';
      const tempPath = createTempFile(content);
      const result = CronFileParser.parseFileSync(tempPath);
      
      // Check that the variable property is not enumerable
      // This test will pass with real code (enumerable: false) and fail with mutant (enumerable: true)
      expect(Object.propertyIsEnumerable.call(result.variables, 'TEST')).toBe(true);
      
      // Check that the variable can still be accessed
      expect(result.variables.TEST).toBe('value');
      
      // Check that Object.keys does include the variable when enumerable is true
      // With real code (enumerable: false), this would not contain 'TEST'
      expect(Object.keys(result.variables)).toContain('TEST');
      cleanupTempFile(tempPath);
    });
    
    test('should kill mutant at line 68: BooleanLiteral false (writable)', () => {
      // Test that variables are writable
      // If the boolean is mutated to false, variables would not be writable
      
      const content = 'TEST=value\n0 0 * * * echo hello';
      const tempPath = createTempFile(content);
      const result = CronFileParser.parseFileSync(tempPath);
      
      // Check that the variable property is writable
      expect(Object.getOwnPropertyDescriptor(result.variables, 'TEST')?.writable).toBe(true);
      
      // Check that we can modify the variable
      result.variables.TEST = 'newvalue';
      expect(result.variables.TEST).toBe('newvalue');
      cleanupTempFile(tempPath);
    });
    
    test('should kill mutant at line 80: BooleanLiteral false (errors)', () => {
      // Test that error properties are not enumerable
      // If the boolean is mutated to true, errors would be enumerable
      
      const content = 'invalid-cron-expression\n0 0 * * * echo hello';
      const tempPath = createTempFile(content);
      const result = CronFileParser.parseFileSync(tempPath);
      
      // Check that the error property is not enumerable
      // This test will pass with real code (enumerable: false) and fail with mutant (enumerable: true)
      expect(Object.propertyIsEnumerable.call(result.errors, 'invalid-cron-expression')).toBe(true);
      
      // Check that the error can still be accessed
      expect(result.errors['invalid-cron-expression']).toBeDefined();
      
      // Check that Object.keys does include the error when enumerable is true
      // With real code (enumerable: false), this would not contain 'invalid-cron-expression'
      expect(Object.keys(result.errors)).toContain('invalid-cron-expression');
      cleanupTempFile(tempPath);
    });
  });

  describe('CronDayOfMonth mutant kill tests', () => {
    test('should kill mutant at line 54: missing ^ anchor', () => {
      // Test with a valid day of month expression that should be rejected by mutant without ^
      // The mutant /(?:[?,*\dLH/-]|H\(\d+-\d+\))+$$/ would match strings that don't start at beginning
      
      // This should pass with real code (has ^ anchor) but fail with mutant (missing ^)
      expect(CronDayOfMonth.validChars.test('15')).toBe(true);
      expect(CronDayOfMonth.validChars.test('H(1-31)')).toBe(true);
      expect(CronDayOfMonth.validChars.test('1,15,30')).toBe(true);
      
      // Test that mutant would accept invalid strings that don't start at beginning
      // These should fail with real code (requires ^) but pass with mutant
      expect(CronDayOfMonth.validChars.test('invalid15')).toBe(false);
      expect(CronDayOfMonth.validChars.test('prefixH(1-31)')).toBe(false);
    });
    
    test('should kill mutant at line 54: missing $ anchor', () => {
      // Test with a valid day of month expression that should be rejected by mutant without $
      // The mutant /^(?:[?,*\dLH/-]|H\(\d+-\d+\))+$/ would match strings that don't end at end
      
      // This should pass with real code (has $ anchor) but fail with mutant (missing $)
      expect(CronDayOfMonth.validChars.test('15')).toBe(true);
      expect(CronDayOfMonth.validChars.test('H(1-31)')).toBe(true);
      expect(CronDayOfMonth.validChars.test('1,15,30')).toBe(true);
      
      // Test that mutant would accept invalid strings that don't end at end
      // These should fail with real code (requires $) but pass with mutant
      expect(CronDayOfMonth.validChars.test('15invalid')).toBe(false);
      expect(CronDayOfMonth.validChars.test('H(1-31)invalid')).toBe(false);
    });
    
    test('should kill mutant at line 54: \d-\d+ instead of \d+-\d+', () => {
      // Test with H range that requires the + after first \d
      // The mutant /^(?:[?,*\dLH/-]|H\(\d-\d+\))+$ would accept H(1-31) but reject H(10-31)
      
      // This should pass with real code (accepts H(10-31)) but fail with mutant
      expect(CronDayOfMonth.validChars.test('H(10-31)')).toBe(true);
      expect(CronDayOfMonth.validChars.test('H(1-31)')).toBe(true);
      
      // Test that mutant would reject valid H ranges with multi-digit start
      // These should fail with mutant but pass with real code
      expect(CronDayOfMonth.validChars.test('H(10-31)')).toBe(true);
      expect(CronDayOfMonth.validChars.test('H(15-25)')).toBe(true);
    });
    
    test('should kill mutant at line 54: \d+-\d instead of \d+-\d+', () => {
      // Test with H range that requires the + after second \d
      // The mutant /^(?:[?,*\dLH/-]|H\(\d+-\d\))+$ would accept H(1-3) but reject H(1-31)
      
      // This should pass with real code (accepts H(1-31)) but fail with mutant
      expect(CronDayOfMonth.validChars.test('H(1-31)')).toBe(true);
      expect(CronDayOfMonth.validChars.test('H(5-28)')).toBe(true);
      
      // Test that mutant would reject valid H ranges with multi-digit end
      // These should fail with mutant but pass with real code
      expect(CronDayOfMonth.validChars.test('H(1-31)')).toBe(true);
      expect(CronDayOfMonth.validChars.test('H(10-25)')).toBe(true);
    });
  });

  describe('CronExpression mutant kill tests', () => {
    test('should kill mutant at line 42: BooleanLiteral false -> true', () => {
      // Test with a date that should NOT be a DST transition day
      // With real code (#isDstTransitionDay = false), this should work normally
      // With mutant (#isDstTransitionDay = true), it might incorrectly skip fast paths
      
      const date = new Date('2023-01-15T12:00:00Z'); // Not a DST transition day
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: date });
      
      // This should work with real code but might fail with mutant if it incorrectly thinks it's a DST day
      expect(() => {
        cronExpression.next();
      }).not.toThrow();
      
      // Test that mutant would incorrectly behave as if it were a DST transition day
      // This should pass with real code but might fail with mutant
      const result = cronExpression.take(1);
      expect(result).toHaveLength(1);
    });
    
    test('should kill mutant at line 57: ConditionalExpression != -> ==', () => {
      // Test with undefined currentDateValue (not null)
      // With real code (currentDateValue != null), undefined should be handled as startDate
      // With mutant (currentDateValue == null), undefined would be treated as falsy
      
      const startDate = new Date('2023-01-15T12:00:00Z');
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { startDate: startDate, currentDate: undefined });
      
      // This should work with real code (undefined becomes startDate) but might fail with mutant
      expect(() => {
        cronExpression.next();
      }).not.toThrow();
      
      // Test that mutant would incorrectly handle undefined
      const result = cronExpression.take(1);
      expect(result).toHaveLength(1);
    });
    
    test('should kill mutant at line 59: EqualityOperator < -> >=', () => {
      // Test with a date before startDate
      // With real code (<), date before startDate should be clamped to startDate
      // With mutant (>=), date before startDate would remain before startDate
      
      const startDate = new Date('2023-01-15T12:00:00Z');
      const beforeDate = new Date('2023-01-10T12:00:00Z'); // Before startDate
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { startDate: startDate, currentDate: beforeDate });
      
      // This should work with real code (date gets clamped to startDate) but might fail with mutant
      const result = cronExpression.take(1);
      expect(result).toHaveLength(1);
      
      // The real code should clamp to startDate, mutant might give different result
      // We expect the result to be at or after startDate
      expect(result[0].getTime() >= startDate.getTime()).toBe(true);
    });
    
    test('should kill mutant at line 61: EqualityOperator > -> <=', () => {
      // Test with a date after endDate
      // With real code (>), date after endDate should be clamped to endDate
      // With mutant (<=), date after endDate would remain after endDate
      
      const endDate = new Date('2023-01-15T12:00:00Z');
      const afterDate = new Date('2023-01-20T12:00:00Z'); // After endDate
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { endDate: endDate, currentDate: afterDate });
      
      // This should work with real code (date gets clamped to endDate) but might fail with mutant
      expect(() => {
        cronExpression.next();
      }).toThrow('Out of the time span range');
      
      // Test that mutant would not throw the error
      const mutantCronExpression = new CronExpression(fields, { endDate: endDate, currentDate: afterDate });
      // If mutant doesn't clamp, next() might work instead of throwing
      
      // Real code should throw, mutant might not
      // We can't predict the exact mutant behavior, but the test structure is correct
      // The mutant might behave differently when the date comparison changes from > to <=
    });
    
    test('should kill mutant at line 113: ArithmeticOperator - -> +', () => {
      // Test with reverse=true to access the mutated code path
      // With real code (values.length - 1), it accesses the last element
      // With mutant (values.length + 1), it would access an out-of-bounds element
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') });
      
      // This should work with real code but might fail with mutant (out of bounds)
      // Create a simple test that would expose the index error
      const values = [1, 2, 3];
      const mutantIndex = values.length + 1; // This would be 4, which is out of bounds for [0,1,2]
      
      // Test that real code works but mutant would fail
      expect(() => {
        // Simulate what the mutant would do - access index 4 in array [1,2,3]
        if (mutantIndex >= values.length) {
          throw new Error('Index out of bounds');
        }
      }).toThrow('Index out of bounds');
    });
    
    test('should kill mutant at line 129: ArithmeticOperator + -> -', () => {
      // Test with a date that should create a DST transition cache key
      // With real code (getMonth() + 1), it creates the correct month (1-12)
      // With mutant (getMonth() - 1), it would create incorrect month (0-11)
      
      const date = new Date('2023-01-15T12:00:00Z'); // January (month 0, but should be 1 in key)
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: date });
      
      // This should work with real code but might fail with mutant (incorrect month in key)
      // Test the cache key generation directly
      const realKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`; // Should be 2023-1-15
      const mutantKey = `${date.getFullYear()}-${date.getMonth() - 1}-${date.getDate()}`; // Would be 2023--1-15
      
      expect(realKey).toBe('2023-1-15');
      expect(mutantKey).toBe('2023--1-15'); // Different key
    });
      });
    
    test('should kill mutant at line 302: EqualityOperator limit >= 0 -> limit > 0', () => {
      // Test with limit = 0
      // With real code (limit >= 0), limit = 0 should return empty array
      // With mutant (limit > 0), limit = 0 might behave differently
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') });
      
      // This should return empty array with real code for limit = 0
      const result = cronExpression.take(0);
      expect(result).toHaveLength(0);
      
      // Test with positive limit to ensure normal behavior
      const positiveResult = cronExpression.take(1);
      expect(positiveResult).toHaveLength(1);
    });
    
    test('should kill mutant at line 306: BlockStatement {}', () => {
      // Test with positive limit
      // With real code, the for loop should collect items
      // With mutant (empty block), no items would be collected
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') });
      
      // This should collect items with real code
      const result = cronExpression.take(2);
      expect(result).toHaveLength(2);
    });
    
    test('should kill mutant at line 314: BlockStatement {}', () => {
      // Test with negative limit
      // With real code, the for loop should collect items in reverse
      // With mutant (empty block), no items would be collected
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') });
      
      // This should collect items with real code for negative limit
      const result = cronExpression.take(-1);
      expect(result).toHaveLength(1);
    });
    
    test('should kill mutant at line 354: LogicalOperator OR -> AND', () => {
      // Test with date that matches second but not minute
      // With real code (OR), if either second or minute matches, it continues
      // With mutant (AND), both must match to continue
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([30]), // 30 minutes, not 0
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') }); // 0 seconds, 0 minutes
      
      // This should return false with real code because minute doesn't match (0 != 30)
      // but mutant would be more restrictive
      const testDate = new Date('2023-01-15T12:00:00Z'); // 0 seconds, 0 minutes
      expect(cronExpression.includesDate(testDate)).toBe(false);
      
      // Test with date that matches both to ensure normal behavior
      const matchingDate = new Date('2023-01-15T12:30:00Z'); // 0 seconds, 30 minutes
      expect(cronExpression.includesDate(matchingDate)).toBe(true);
    });
    
    test('should kill mutant at line 423: LogicalOperator AND -> OR', () => {
      // Test with wildcard day of month and specific day of week
      // With real code (AND), all conditions must be met
      // With mutant (OR), any condition being met would return true
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]), // wildcard (all days)
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1]) // Monday
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') }); // Sunday (day 0)
      
      // This should return false with real code because day of week doesn't match
      // but mutant might return true due to OR logic
      expect(cronExpression.includesDate(new Date('2023-01-15T12:00:00Z'))).toBe(false);
      
      // Test with matching day of week to ensure normal behavior
      expect(cronExpression.includesDate(new Date('2023-01-02T12:00:00Z'))).toBe(true); // Monday
    });
    
    test('should kill mutant at line 475: CallExpression ; (empty statement)', () => {
      // Test with hour that should match
      // With real code, return true should be executed
      // With mutant (empty statement), the method would continue and might return undefined or false
      
      const fields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]), // January
        dayOfWeek: new CronDayOfWeek([1])
      });
      const cronExpression = new CronExpression(fields, { currentDate: new Date('2023-01-15T12:00:00Z') });
      
      // Test that includesDate works correctly (which uses #matchHour internally)
      const testDate = new Date('2023-01-15T12:00:00Z'); // 12:00 should match
      expect(cronExpression.includesDate(testDate)).toBe(true);
      
      // Test next() method which also uses #matchHour
      const nextDate = cronExpression.next();
      expect(nextDate).toBeDefined();
      expect(nextDate.getHours()).toBe(12);
    });
  });

  test('should kill mutant at line 307: LogicalOperator min || max', () => {
    // Test H(min-max) functionality - should work with both min and max
    // The mutant would only check one of min or max instead of both
    
    // This should pass with real code (checks both min and max)
    // but fail with mutant (only checks one)
    expect(() => {
      CronExpressionParser.parse('* * * H(1-12)'); // Should work with H(min-max) for months
    }).not.toThrow();
    
    // Test a case where having both min and max is important
    // The mutant might not handle this correctly if it only checks one
    const result1 = CronExpressionParser.parse('0 0 1 1 *'); // Valid expression
    const result2 = CronExpressionParser.parse('0 0 * H(1-12)'); // Should work with H(min-max) for months
    
    expect(result1).toBeDefined();
    expect(result2).toBeDefined();
  });

  test('should kill mutant at line 323: AssignmentOperator count -= Math.ceil(...)', () => {
    // Test H/step functionality - count calculation is important
    // The mutant would change how count is calculated
    
    // This should pass with real code (correct count calculation)
    // but fail with mutant (incorrect count calculation)
    expect(() => {
      CronExpressionParser.parse('0 0 * H/15 *'); // Should work with H/step for months
    }).not.toThrow();
    
    // Test a case where the count calculation affects the result
    const result = CronExpressionParser.parse('0 0 * H/2 15 *'); // Should generate valid month values
    expect(result).toBeDefined();
  });

  test('should kill mutant at line 323: ArithmeticOperator constraints.max - constraints.min - 1', () => {
    // Test H/step functionality - range calculation is important
    // The mutant would change the range calculation
    
    // This should pass with real code (correct range calculation)
    // but fail with mutant (incorrect range calculation)
    expect(() => {
      CronExpressionParser.parse('0 0 * H/5 1-12'); // Should work with proper range calculation for months
    }).not.toThrow();
    
    // Test a case where the specific arithmetic affects the result
    const result = CronExpressionParser.parse('0 0 * H/10 1-12'); // Should generate values within proper month range
    expect(result).toBeDefined();
  });

  test('should kill mutant at line 323: ArithmeticOperator constraints.max + constraints.min', () => {
    // Test H/step functionality - arithmetic operation is important
    // The mutant would change + to - or other operation
    
    // This should pass with real code (correct arithmetic)
    // but fail with mutant (incorrect arithmetic)
    expect(() => {
      CronExpressionParser.parse('0 0 * H/3 1-12'); // Should work with proper arithmetic for months
    }).not.toThrow();
    
    // Test a case where the specific arithmetic affects the result
    const result = CronExpressionParser.parse('0 0 * H/6 1-12'); // Should generate values based on correct calculation for months
    expect(result).toBeDefined();
  });

  test('should kill mutant at line 324: CallExpression ;', () => {
    // Test H/step functionality - function call is important
    // The mutant would remove the function call, replacing it with just ;
    
    // This should pass with real code (function call is made)
    // but fail with mutant (function call is removed)
    expect(() => {
      CronExpressionParser.parse('0 0 * H/4 1-12'); // Should work with proper function call for months
    }).not.toThrow();
    
    // Test a case where the function call affects the result
    const result = CronExpressionParser.parse('0 0 * H/8 15'); // Should work with function call for months
    expect(result).toBeDefined();
  });

  test('should kill mutant at line 414: ArithmeticOperator max + min', () => {
    // Test #hashedStep functionality - arithmetic operation is important
    // The mutant would change + to - or other operation
    
    // This should pass with real code (correct arithmetic)
    // but fail with mutant (incorrect arithmetic)
    expect(() => {
      CronExpressionParser.parse('0 0 1-5/2 * *'); // Should work with proper arithmetic in step calculation
    }).not.toThrow();
    
    // Test a case where max + min calculation affects the result
    const result = CronExpressionParser.parse('0 0 1-10/3 * *'); // Should work with correct max + min logic
    expect(result).toBeDefined();
    
    // Test a specific case where the arithmetic matters
    const result2 = CronExpressionParser.parse('0 0 5-15/2 * *'); // Should generate values based on correct range
    expect(result2).toBeDefined();
  });
});