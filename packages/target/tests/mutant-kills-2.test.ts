import { CronExpressionParser } from '../src/CronExpressionParser';

describe('CronExpressionParser placeholder test', () => {
  test('should parse a simple cron expression', () => {
    const parser = new CronExpressionParser();
    const result = CronExpressionParser.parse('0 0 * * *');
    expect(result).toBeDefined();
  });
});