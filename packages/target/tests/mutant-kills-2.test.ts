import { CronExpressionParser } from '../src/CronExpressionParser';
import { CronDate } from '../src/CronDate';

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
});