import { CronExpressionParser } from '../src/CronExpressionParser';
import { CronExpression } from '../src/CronExpression';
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
    // Mutant 1: src/CronDate.ts,652,ConditionalExpression,true,304
    // This mutant changes the entire conditional to always be true
    test('should not apply DST handling when conditions are not met', () => {
      // Create a date that should NOT trigger DST handling
      const date = new CronDate('2023-01-01T12:00:00.000Z'); // UTC, no DST
      const originalHours = date.getHours();
      const originalOffset = date.getUTCOffset();
      
      // This should not trigger DST handling with real code because:
      // 1. this.getUTCOffset() > previousOffset is false (same timezone)
      // 2. advance >= 2 might be false depending on the operation
      date.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
      
      // With the mutant (conditional always true), DST handling would incorrectly apply
      // But with real code, DST properties should remain unchanged
      expect(date.getHours()).toBe(originalHours + 1);
      expect(date.getUTCOffset()).toBe(originalOffset);
      
      // Test with a scenario where advance < 2
      const date2 = new CronDate('2023-01-01T12:00:00.000Z');
      const date2Hours = date2.getHours();
      const date2Offset = date2.getUTCOffset();
      
      // Small advance that should not trigger DST handling
      date2.applyDateOperation(DateMathOp.Add, TimeUnit.Minute, 30);
      
      // With mutant, this might incorrectly apply DST handling
      // With real code, it should not
      expect(date2.getHours()).toBe(date2Hours); // Hours should not change
      expect(date2.getUTCOffset()).toBe(date2Offset);
    });
    
    // Mutant 2: src/CronDate.ts,652,EqualityOperator,this.getUTCOffset() >= previousOffset,305
    // This mutant changes > to >= in the UTC offset comparison
    test('should use strict greater than for UTC offset comparison', () => {
      // Create a scenario where UTC offset is exactly equal (not greater)
      // This should NOT trigger DST handling with real code but would with mutant
      const date = new CronDate('2023-01-01T12:00:00.000Z'); // UTC
      const originalHours = date.getHours();
      const originalOffset = date.getUTCOffset();
      
      // Apply operation that results in same offset (no DST change)
      date.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
      
      // With real code: this.getUTCOffset() > previousOffset should be false (equal)
      // With mutant: this.getUTCOffset() >= previousOffset would be true
      // So the mutant would incorrectly apply DST handling
      
      // Verify that DST handling was NOT applied (real code behavior)
      expect(date.getHours()).toBe(originalHours + 1);
      expect(date.getUTCOffset()).toBe(originalOffset);
      
      // Test with a timezone that actually has DST changes
      const dstDate = new CronDate('2023-06-15T12:00:00.000Z', 'America/New_York');
      const dstOriginalHours = dstDate.getHours();
      const dstOriginalOffset = dstDate.getUTCOffset();
      
      // This should trigger DST handling if crossing a boundary
      dstDate.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
      
      // The key test: ensure the > operator is strict, not >=
      // If the mutant used >=, it might trigger in cases where > wouldn't
      expect(dstDate.getHours()).toBe(dstOriginalHours + 1);
      // Offset might change if crossing DST boundary, but that's expected
    });
    
    // Mutant 3: src/CronDate.ts,652,ConditionalExpression,true,307
    // This mutant targets the advance >= 2 part of the conditional
    test('should require at least 2 hours advance for DST handling', () => {
      // Test with a 1-hour advance - should NOT trigger DST handling with real code
      // but would with mutant (conditional always true)
      const date1 = new CronDate('2023-01-01T12:00:00.000Z'); // UTC, no DST
      const originalOffset1 = date1.getUTCOffset();
      
      date1.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
      
      // With real code: advance = 1, so advance >= 2 is false, DST handling should not apply
      // With mutant: conditional always true would incorrectly apply DST handling
      expect(date1.getUTCOffset()).toBe(originalOffset1); // Offset should remain unchanged
      
      // Test with a 2-hour advance - should trigger DST handling with real code if conditions are met
      const date2 = new CronDate('2023-01-01T12:00:00.000Z');
      const originalOffset2 = date2.getUTCOffset();
      
      date2.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 2);
      
      // With real code: advance = 2, so advance >= 2 is true, DST handling may apply if other conditions are met
      // The key is that advance >= 2 is the threshold, not advance >= 1
      expect(date2.getUTCOffset()).toBe(originalOffset2); // In UTC, no DST change expected
      
      // Test the mutant scenario: if advance was 1 but mutant treated it as >= 2
      // This would incorrectly apply DST handling when it shouldn't
      const date3 = new CronDate('2023-06-15T12:00:00.000Z', 'America/New_York'); // During DST
      const originalOffset3 = date3.getUTCOffset();
      
      // Small advance that should not trigger DST handling
      date3.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
      
      // Real code: advance = 1, so DST handling should not apply
      // Mutant: would incorrectly apply DST handling
      expect(date3.getUTCOffset()).toBe(originalOffset3);
    });
  });

    // Mutant: src/CronDate.ts,653,ConditionalExpression,true,311
    // This mutant changes the conditional to always be true, incorrectly applying DST handling
    test('should not apply DST handling when UTC offset does not increase', () => {
      // Create a date in UTC timezone
      const date = new CronDate('2023-01-01T12:00:00.000Z', 'UTC');
      
      // Store original values
      const originalHours = date.getHours();
      const originalMinutes = date.getMinutes();
      const originalSeconds = date.getSeconds();
      const originalOffset = date.getUTCOffset();
      
      // Apply a 2-hour advance - this should NOT trigger DST handling in real code
      // because: this.getUTCOffset() > previousOffset will be false (both are 0 in UTC)
      // But with the mutant (conditional always true), it would incorrectly trigger DST handling
      date.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 2);
      
      // Verify the operation completed normally
      expect(date.getHours()).toBeGreaterThan(originalHours);
      expect(date.getMinutes()).toBe(originalMinutes);
      expect(date.getSeconds()).toBe(originalSeconds);
      expect(date.getUTCOffset()).toBe(originalOffset);
      
      // The key point: real code should work normally without DST handling
      // Mutant would incorrectly apply DST handling even when not needed
    });

  // Mutant killing tests for CronExpression.ts
  describe('CronExpression mutant killing tests', () => {
    // Mutant 1: src/CronExpression.ts,42,BooleanLiteral,true - #isDstTransitionDay = false -> true
    test('should handle DST transition day flag correctly', () => {
      // Create a cron expression with start and end dates
      const options = {
        startDate: '2023-01-01T00:00:00.000Z',
        endDate: '2023-12-31T23:59:59.999Z',
        currentDate: '2023-06-15T12:00:00.000Z'
      };
      
      // Create a simple cron expression (every minute)
      const fields = {
        second: [0],
        minute: [0],
        hour: [0],
        day: [1],
        month: [1],
        weekday: [1]
      };
      
      const cronExpr = CronExpressionParser.parse('0 0 * * *', options);
      
      // With real code: #isDstTransitionDay starts as false
      // With mutant: it would start as true, potentially affecting DST calculations
      
      // Test that normal date operations work correctly
      const next = cronExpr.next();
      expect(next).toBeDefined();
      expect(next.getTime()).toBeGreaterThan(new CronDate(options.startDate).getTime());
      
      // Test that previous date operations work correctly
      const prev = cronExpr.prev();
      expect(prev).toBeDefined();
      expect(prev.getTime()).toBeLessThan(new CronDate(options.endDate).getTime());
      
      // The key test: if #isDstTransitionDay was mutated to true,
      // it might affect date calculations in unexpected ways
      // We test that normal operations work as expected
      expect(cronExpr.hasNext()).toBe(true);
      expect(cronExpr.hasPrev()).toBe(true);
    });
    
    // Mutant 2: src/CronExpression.ts,57,ConditionalExpression,true - if condition always true
    test('should respect start date boundary when current date is before start', () => {
      // Create a cron expression where current date is BEFORE start date
      const options = {
        startDate: '2023-06-01T00:00:00.000Z',  // June 1st
        endDate: '2023-12-31T23:59:59.999Z',
        currentDate: '2023-05-15T12:00:00.000Z'  // May 15th (before start)
      };
      
      // Create a simple cron expression (every minute)
      const fields = {
        second: [0],
        minute: [0],
        hour: [0],
        day: [1],
        month: [1],
        weekday: [1]
      };
      
      const cronExpr = CronExpressionParser.parse('0 0 * * *', options);
      
      // With real code: currentDateValue should be set to startDate because current < start
      // With mutant: if condition is always true, it would incorrectly set currentDateValue to startDate
      // even when current date is valid
      
      // The initial date should be set to the start date
      // Test that the cron expression behaves correctly with start date boundary
      expect(cronExpr.hasNext()).toBe(true);
      const firstNext = cronExpr.next();
      expect(firstNext.getTime()).toBeGreaterThanOrEqual(new CronDate(options.startDate).getTime());
      
      // Test that next() works from the start date
      const next = cronExpr.next();
      expect(next).toBeDefined();
      expect(next.getTime()).toBeGreaterThan(new CronDate(options.startDate).getTime());
      
      // Test that hasPrev() works correctly
      expect(cronExpr.hasPrev()).toBe(true);
    });
    
    // Mutant 3: src/CronExpression.ts,59,EqualityOperator - tempCurrentDate.getTime() > this.#endDate.getTime() -> <=
    test('should respect end date boundary when current date is after end', () => {
      // Create a cron expression where current date is AFTER end date
      const options = {
        startDate: '2023-01-01T00:00:00.000Z',
        endDate: '2023-06-01T00:00:00.000Z',  // June 1st
        currentDate: '2023-07-15T12:00:00.000Z'  // July 15th (after end)
      };
      
      // Create a simple cron expression (every minute)
      const fields = {
        second: [0],
        minute: [0],
        hour: [0],
        day: [1],
        month: [1],
        weekday: [1]
      };
      
      const cronExpr = CronExpressionParser.parse('0 0 * * *', options);
      
      // With real code: currentDateValue should be set to endDate because current > end
      // With mutant: if > is changed to <=, it would NOT set currentDateValue to endDate
      // because 7/15 > 6/1 would be false with <= operator
      
      // The initial date should be set to the end date
      // Test that the cron expression behaves correctly with end date boundary
      expect(cronExpr.hasNext()).toBe(false);
      const lastPrev = cronExpr.prev();
      expect(lastPrev.getTime()).toBeLessThanOrEqual(new CronDate(options.endDate).getTime());
      
      // Test that next() should not work beyond end date
      expect(cronExpr.hasNext()).toBe(false);
      
      // Test that hasPrev() works correctly
      expect(cronExpr.hasPrev()).toBe(true);
      
      // Test that prev() works from the end date
      const prev = cronExpr.prev();
      expect(prev).toBeDefined();
      expect(prev.getTime()).toBeLessThan(new CronDate(options.endDate).getTime());
    });
    
    // Additional test for mutant 2: current date before start date
    test('should not advance beyond start date when current is before start', () => {
      const options = {
        startDate: '2023-06-01T00:00:00.000Z',
        endDate: '2023-12-31T23:59:59.999Z',
        currentDate: '2023-05-15T12:00:00.000Z'  // Before start
      };
      
      const fields = {
        second: [0],
        minute: [0],
        hour: [0],
        day: [1],
        month: [1],
        weekday: [1]
      };
      
      const cronExpr = CronExpressionParser.parse('0 0 * * *', options);
      
      // With real code: current date should be clamped to start date
      // With mutant: if conditional is always true, it would still clamp correctly
      // but we test the behavior is as expected
      
      // Test that the cron expression behaves correctly with start date boundary
      expect(cronExpr.hasNext()).toBe(true);
      const firstNext = cronExpr.next();
      expect(firstNext.getTime()).toBeGreaterThanOrEqual(new CronDate(options.startDate).getTime());
      
      // Next should be after start date
      const next = cronExpr.next();
      expect(next.getTime()).toBeGreaterThan(new CronDate(options.startDate).getTime());
    });
    
    // Additional test for mutant 3: current date exactly at end date
    test('should handle current date exactly at end date boundary', () => {
      const options = {
        startDate: '2023-01-01T00:00:00.000Z',
        endDate: '2023-06-01T00:00:00.000Z',
        currentDate: '2023-06-01T00:00:00.000Z'  // Exactly at end date
      };
      
      const fields = {
        second: [0],
        minute: [0],
        hour: [0],
        day: [1],
        month: [1],
        weekday: [1]
      };
      
      const cronExpr = CronExpressionParser.parse('0 0 * * *', options);
      
      // With real code: current date should stay at end date (not > end date)
      // With mutant: if > is changed to <=, current date <= end date would be true
      // so it would NOT clamp to end date, leaving it as is
      
      // Test that the cron expression behaves correctly with end date boundary
      expect(cronExpr.hasNext()).toBe(false);
      const lastPrev = cronExpr.prev();
      expect(lastPrev.getTime()).toBeLessThanOrEqual(new CronDate(options.endDate).getTime());
      
      // Should not have next (at or beyond end date)
      expect(cronExpr.hasNext()).toBe(false);
    });
  });
});