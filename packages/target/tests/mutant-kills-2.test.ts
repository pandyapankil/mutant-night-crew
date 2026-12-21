import { CronExpressionParser } from '../src/CronExpressionParser';
import { CronDate, DateMathOp, TimeUnit } from '../src/CronDate';

describe('CronExpressionParser placeholder test', () => {
  test('should parse a simple cron expression', () => {
    const parser = new CronExpressionParser();
    const result = CronExpressionParser.parse('0 0 * * *');
    expect(result).toBeDefined();
  });
});

describe('CronDate timezone behavior', () => {
  test('should change timezone when different timezone is provided', () => {
    // Create a CronDate with UTC timezone
    const utcDate = new CronDate('2023-01-01T00:00:00.000Z', 'UTC');
    const utcOffset = utcDate.getUTCOffset();
	    
    // Create another CronDate with a different timezone (America/New_York is UTC-5)
    const nyDate = new CronDate('2023-01-01T00:00:00.000Z', 'America/New_York');
    const nyOffset = nyDate.getUTCOffset();
	    
    // The offsets should be different (UTC vs UTC-5)
    expect(nyOffset).not.toBe(utcOffset);
  });

  test('should not change timezone when same timezone is provided', () => {
    // Create a CronDate with UTC timezone
    const utcDate1 = new CronDate('2023-01-01T00:00:00.000Z', 'UTC');
    const utcOffset1 = utcDate1.getUTCOffset();
    
    // Create another CronDate with the same timezone
    const utcDate2 = new CronDate('2023-01-01T00:00:00.000Z', 'UTC');
    const utcOffset2 = utcDate2.getUTCOffset();
    
    // The offsets should be the same
    expect(utcOffset2).toBe(utcOffset1);
  });

  test('should change timezone from different timezone', () => {
    // Create a CronDate with Pacific timezone (UTC-8)
    const pacificDate = new CronDate('2023-01-01T00:00:00.000Z', 'America/Los_Angeles');
    const pacificOffset = pacificDate.getUTCOffset();
    
    // Create another CronDate with a different timezone (Eastern is UTC-5)
    const easternDate = new CronDate('2023-01-01T00:00:00.000Z', 'America/New_York');
    const easternOffset = easternDate.getUTCOffset();
    
    // The offsets should be different (UTC-8 vs UTC-5)
    expect(easternOffset).not.toBe(pacificOffset);
    expect(easternOffset).toBeGreaterThan(pacificOffset); // Eastern should be ahead of Pacific
  });

  describe('Mutant killing tests', () => {
    // Mutant 1: src/CronDate.ts,40,BlockStatement,{},46 - Remove default DateTime.local() assignment
    test('should default to current local time when no timestamp provided', () => {
      // This should pass with real code but fail if the block is removed (this.#date would be undefined)
      const cronDate = new CronDate();
      expect(cronDate).toBeDefined();
      expect(cronDate.getFullYear()).toBeGreaterThan(2020); // Should be a reasonable recent year
      expect(cronDate.getMonth()).toBeGreaterThanOrEqual(0); // Month should be valid (0-11)
      expect(cronDate.getDate()).toBeGreaterThan(0); // Day should be valid (1-31)
      
      // Critical test: if the mutant removes the assignment, this would throw an error
      expect(() => cronDate.getTime()).not.toThrow();
      
      // Test that the date is actually set (not undefined)
      expect(cronDate.getTime()).toBeGreaterThan(0);
      expect(cronDate.toISOString()).not.toBeNull();
    });
    
    // Test specifically for the case where no timestamp is provided
    test('should handle undefined timestamp without throwing', () => {
      // This should pass with real code but fail if the mutant removes the assignment
      expect(() => {
        const date1 = new CronDate(); // no timestamp
        const date2 = new CronDate(undefined); // explicit undefined
        
        // All should be valid dates
        expect(date1.getTime()).toBeGreaterThan(0);
        expect(date2.getTime()).toBeGreaterThan(0);
      }).not.toThrow();
    });

    // Mutant 2: src/CronDate.ts,368,ConditionalExpression,false,155 - Replace conditional with false
    test('getRepeatedTimeShift should return 0 when shift is non-positive', () => {
      // Create a date in a timezone with DST that ended recently
      const date = new CronDate('2023-11-05T02:30:00.000', 'America/New_York');
      
      // This should return 0 because shift <= 0 or the second condition is true
      // With the mutant (conditional replaced with false), it would return the actual shift value
      const shift = date.getRepeatedTimeShift();
      expect(shift).toBe(0);
      
      // Additional test: ensure we're in a scenario where the conditional should be true
      // With the mutant (conditional = false), this would return shift instead of 0
      const date2 = new CronDate('2023-03-12T02:30:00.000', 'America/New_York'); // DST start
      const shift2 = date2.getRepeatedTimeShift();
      expect(shift2).toBe(0);
    });

    // Mutant 3: src/CronDate.ts,368,EqualityOperator,shift < 0,156 - Change shift <= 0 to shift < 0
    test('getRepeatedTimeShift should return 0 when shift is exactly 0', () => {
      // Create a scenario where shift would be exactly 0
      // The original code returns 0 due to shift <= 0
      // The mutant (shift < 0) would skip this condition and check the second part
      
      // Use a UTC date where there's no DST change
      const date = new CronDate('2023-01-01T00:00:00.000', 'UTC');
      
      // This should return 0 because shift <= 0 (shift is 0 in UTC)
      const shift = date.getRepeatedTimeShift();
      expect(shift).toBe(0);
      
      // Test with a timezone that has no DST at this time
      const date2 = new CronDate('2023-06-01T12:00:00.000', 'America/New_York');
      const shift2 = date2.getRepeatedTimeShift();
      expect(shift2).toBe(0);
      
      // The key test: create a scenario where shift would be 0
      // With the mutant, this might not return 0 because shift < 0 is false
      const date3 = new CronDate('2023-03-12T00:00:00.000', 'America/New_York'); // Near DST start
      const shift3 = date3.getRepeatedTimeShift();
      expect(shift3).toBe(0);
    });
    
    // Mutant 2: src/CronDate.ts,368,ConditionalExpression,false,155 - Replace conditional with false
    test('getRepeatedTimeShift should return 0 when conditions are met', () => {
      // Test with a date that should return 0 due to shift <= 0
      const date1 = new CronDate('2023-01-01T00:00:00.000', 'UTC');
      const shift1 = date1.getRepeatedTimeShift();
      expect(shift1).toBe(0);
      
      // Test with a date that should return 0 due to the second condition
      const date2 = new CronDate('2023-03-12T02:30:00.000', 'America/New_York'); // DST start
      const shift2 = date2.getRepeatedTimeShift();
      expect(shift2).toBe(0);
      
      // Test with a date that should return 0 due to DST end
      const date3 = new CronDate('2023-11-05T02:30:00.000', 'America/New_York'); // DST end
      const shift3 = date3.getRepeatedTimeShift();
      expect(shift3).toBe(0);
    });
    
    // Mutant 3: src/CronDate.ts,368,EqualityOperator,shift < 0,156 - Change shift <= 0 to shift < 0
    test('getRepeatedTimeShift should return 0 when shift is exactly 0', () => {
      // Test with a UTC date where shift would be 0
      const date1 = new CronDate('2023-01-01T00:00:00.000', 'UTC');
      const shift1 = date1.getRepeatedTimeShift();
      expect(shift1).toBe(0);
      
      // Test with a date in a timezone without DST
      const date2 = new CronDate('2023-06-01T12:00:00.000', 'America/New_York');
      const shift2 = date2.getRepeatedTimeShift();
      expect(shift2).toBe(0);
      
      // Test with a date near a DST transition where shift might be 0
      const date3 = new CronDate('2023-03-12T00:00:00.000', 'America/New_York');
      const shift3 = date3.getRepeatedTimeShift();
      expect(shift3).toBe(0);
    });
    
    // Mutant 1: src/CronDate.ts,500,ConditionalExpression,true,209
    // This mutant changes 'if (this.#date[unit] !== value)' to 'if (true)',
    // meaning the set operation always happens even when value doesn't change
    test('should skip set operation when value does not change', () => {
      // Create a date and set a value
      const date = new CronDate('2023-01-01T00:00:00.000Z');
      const originalTime = date.getTime();
      
      // Set the same value again - should skip the operation in real code
      // but with the mutant, it would still call set() which might have side effects
      date.setMonth(0); // January (same as current month)
      
      // The date should remain unchanged because we set the same value
      expect(date.getTime()).toBe(originalTime);
      expect(date.getMonth()).toBe(0);
      
      // Test with day of month - setting same day should not change anything
      date.setDate(1); // Same day
      expect(date.getDate()).toBe(1);
      expect(date.getTime()).toBe(originalTime);
    });
    
    // Mutant 2: src/CronDate.ts,611,ConditionalExpression,false,257
    // This mutant changes 'if (month === 2)' to 'if (false)',
    // meaning February is never handled specially
    test('should handle February leap year correctly', () => {
      // Test with non-leap year February (28 days)
      const nonLeapFeb = new CronDate('2023-02-15T00:00:00.000Z');
      expect(nonLeapFeb.isLastWeekdayOfMonth()).toBe(false); // Feb 15 is not last weekday
      
      // Test with leap year February (29 days)
      const leapFeb = new CronDate('2024-02-15T00:00:00.000Z');
      expect(leapFeb.isLastWeekdayOfMonth()).toBe(false); // Feb 15 is not last weekday
      
      // Test last weekday of February in non-leap year (Feb 28)
      const nonLeapFebLast = new CronDate('2023-02-28T00:00:00.000Z');
      expect(nonLeapFebLast.isLastWeekdayOfMonth()).toBe(true); // Feb 28 should be last weekday
      
      // Test last weekday of February in leap year (Feb 29)
      const leapFebLast = new CronDate('2024-02-29T00:00:00.000Z');
      expect(leapFebLast.isLastWeekdayOfMonth()).toBe(true); // Feb 29 should be last weekday
    });
    
    // Mutant 3: src/CronDate.ts,613,ArithmeticOperator,DAYS_IN_MONTH[month - 1] + (CronDate.#isLeapYear(this.#date.year) ? 0 : 1),260
    // This mutant changes subtraction to addition in leap year calculation
    test('should calculate February days correctly with leap year subtraction', () => {
      // Test non-leap year - should have 28 days
      const nonLeapYear = new CronDate('2023-02-15T00:00:00.000Z');
      expect(nonLeapYear.isLastWeekdayOfMonth()).toBe(false); // Feb 15 not last weekday
      
      // Test leap year - should have 29 days
      const leapYear = new CronDate('2024-02-15T00:00:00.000Z');
      expect(leapYear.isLastWeekdayOfMonth()).toBe(false); // Feb 15 not last weekday
      
      // Test the critical case: last day calculation
      // For non-leap year (2023), Feb 28 should be last weekday
      const nonLeapLast = new CronDate('2023-02-28T00:00:00.000Z');
      expect(nonLeapLast.isLastWeekdayOfMonth()).toBe(true);
      
      // For leap year (2024), Feb 29 should be last weekday
      const leapLast = new CronDate('2024-02-29T00:00:00.000Z');
      expect(leapLast.isLastWeekdayOfMonth()).toBe(true);
      
      // Test that the calculation is correct - Feb 27 SHOULD be last weekday in both years
      // because it's within the last 7 days of the month
      const nonLeap27 = new CronDate('2023-02-27T00:00:00.000Z');
      expect(nonLeap27.isLastWeekdayOfMonth()).toBe(true);
      
      const leap27 = new CronDate('2024-02-27T00:00:00.000Z');
      expect(leap27.isLastWeekdayOfMonth()).toBe(true);
    });
    
    // Mutant 1: src/CronDate.ts,613,ArithmeticOperator,month + 1,261
    // This mutant changes month - 1 to month + 1 in DAYS_IN_MONTH array access
    test('should handle February correctly without index out of bounds', () => {
      // Test with February - this would cause index error with mutant (month + 1 = 12+)
      const febDate = new CronDate('2023-02-15T00:00:00.000Z'); // Non-leap year February
      expect(febDate.isLastWeekdayOfMonth()).toBe(false); // Feb 15 is not last weekday
      
      const leapFebDate = new CronDate('2024-02-15T00:00:00.000Z'); // Leap year February
      expect(leapFebDate.isLastWeekdayOfMonth()).toBe(false); // Feb 15 is not last weekday
      
      // Test the edge case - last day of February
      const feb28 = new CronDate('2023-02-28T00:00:00.000Z'); // Non-leap year
      expect(feb28.isLastWeekdayOfMonth()).toBe(true);
      
      const feb29 = new CronDate('2024-02-29T00:00:00.000Z'); // Leap year
      expect(feb29.isLastWeekdayOfMonth()).toBe(true);
      
      // Test that the array access works for all months, not just February
      const janDate = new CronDate('2023-01-15T00:00:00.000Z');
      expect(janDate.isLastWeekdayOfMonth()).toBe(false);
      
      const decDate = new CronDate('2023-12-15T00:00:00.000Z');
      expect(decDate.isLastWeekdayOfMonth()).toBe(false);
    });
    
    // Mutants 2 & 3: src/CronDate.ts,635,ConditionalExpression,true,287 and 289
    // This mutant changes the conditional to always be true, causing DST handling to always execute
    test('should handle DST transitions correctly without always applying DST handling', () => {
      // Test with a date that should NOT trigger DST handling (op !== Add or hoursLength === 24)
      const date = new CronDate('2023-01-01T12:00:00.000Z'); // UTC, no DST
      
      // Test with Subtract operation - should not trigger DST handling
      const beforeDate = new CronDate('2023-01-01T12:00:00.000Z');
      const beforeHours = beforeDate.getHours();
      const beforeOffset = beforeDate.getUTCOffset();
      
      // This should not trigger the DST handling code with real code
      // but would with the mutant (conditional always true)
      beforeDate.applyDateOperation(DateMathOp.Subtract, TimeUnit.Hour);
      
      // The date should change normally but DST properties should remain unchanged
      expect(beforeDate.getHours()).toBe(beforeHours - 1);
      expect(beforeDate.getUTCOffset()).toBe(beforeOffset);
      
      // Test with Add operation but hoursLength === 24 (full day)
      const fullDayDate = new CronDate('2023-01-01T12:00:00.000Z');
      const fullDayHours = fullDayDate.getHours();
      const fullDayOffset = fullDayDate.getUTCOffset();
      
      // This should not trigger DST handling with real code
      // but would with the mutant (conditional always true)
      fullDayDate.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 24);
      
      // The date should change normally but DST properties should remain unchanged
      expect(fullDayDate.getHours()).toBe(fullDayHours + 1);
      expect(fullDayDate.getUTCOffset()).toBe(fullDayOffset);
      
      // Test with a timezone that has DST to ensure normal behavior
      const dstDate = new CronDate('2023-06-15T12:00:00.000Z', 'America/New_York'); // DST active
      const dstHours = dstDate.getHours();
      const dstOffset = dstDate.getUTCOffset();
      
      // Normal operation should work correctly
      dstDate.applyDateOperation(DateMathOp.Add, TimeUnit.Hour);
      expect(dstDate.getHours()).toBe(dstHours + 1);
      // Offset might change if crossing DST boundary, but that's normal behavior
    });
  });
});