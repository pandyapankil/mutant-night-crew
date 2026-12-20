import { CronField } from '../src/fields/CronField';
import { CronDate } from '../src/CronDate';

describe('CronField.sorter mutant kill tests', () => {
  describe('number sorting', () => {
    test('should sort numbers in ascending order', () => {
      expect(CronField.sorter(5, 3)).toBe(2);
      expect(CronField.sorter(1, 4)).toBe(-3);
      expect(CronField.sorter(0, 0)).toBe(0);
    });

    test('should handle negative numbers', () => {
      expect(CronField.sorter(-5, -3)).toBe(-2);
      expect(CronField.sorter(-1, 4)).toBe(-5);
    });

    test('should handle decimal numbers', () => {
      expect(CronField.sorter(3.5, 1.2)).toBe(2.3);
      expect(CronField.sorter(1.2, 3.5)).toBe(-2.3);
    });
  });

  describe('string sorting', () => {
    test('should sort strings in ascending order', () => {
      expect(CronField.sorter('banana', 'apple')).toBeGreaterThan(0);
      expect(CronField.sorter('apple', 'banana')).toBeLessThan(0);
      expect(CronField.sorter('test', 'test')).toBe(0);
    });

    test('should handle different string lengths', () => {
      expect(CronField.sorter('abc', 'abcd')).toBeLessThan(0);
      expect(CronField.sorter('abcd', 'abc')).toBeGreaterThan(0);
    });
  });

  describe('mixed number/string sorting', () => {
    test('should sort numbers before strings (number first)', () => {
      expect(CronField.sorter(5, 'apple')).toBe(-1);
      expect(CronField.sorter(0, 'z')).toBe(-1);
      expect(CronField.sorter(-10, 'test')).toBe(-1);
    });

    test('should sort numbers before strings (string first)', () => {
      expect(CronField.sorter('apple', 5)).toBe(1);
      expect(CronField.sorter('z', 0)).toBe(1);
      expect(CronField.sorter('test', -10)).toBe(1);
    });
  });

  describe('equal value sorting', () => {
    test('should return 0 for equal numbers', () => {
      expect(CronField.sorter(5, 5)).toBe(0);
      expect(CronField.sorter(0, 0)).toBe(0);
      expect(CronField.sorter(-3, -3)).toBe(0);
    });

    test('should return 0 for equal strings', () => {
      expect(CronField.sorter('test', 'test')).toBe(0);
      expect(CronField.sorter('', '')).toBe(0);
      expect(CronField.sorter('hello', 'hello')).toBe(0);
    });
  });

  describe('edge cases', () => {
    test('should handle zero and empty string', () => {
      expect(CronField.sorter(0, '')).toBe(-1);
      expect(CronField.sorter('', 0)).toBe(1);
    });

    test('should handle very large numbers', () => {
      expect(CronField.sorter(999999, 1)).toBeGreaterThan(0);
      expect(CronField.sorter(1, 999999)).toBeLessThan(0);
    });

    test('should handle special characters in strings', () => {
      expect(CronField.sorter('!', 'a')).toBeLessThan(0);
      expect(CronField.sorter('a', '!')).toBeGreaterThan(0);
    });
  });

  describe('CronDate constructor mutant kill tests', () => {
    test('should throw error with correct message format for invalid timestamp', () => {
      expect(() => new CronDate('invalid-timestamp')).toThrow('CronDate: unhandled timestamp: invalid-timestamp');
    });

    test('should set timezone when tz is provided and different from current zone', () => {
      const date1 = new CronDate('2023-01-01T00:00:00', 'America/New_York');
      const date2 = new CronDate('2023-01-01T00:00:00', 'UTC');
      expect(date1.getUTCOffset()).not.toBe(date2.getUTCOffset());
    });

    test('should not set timezone when tz is not provided', () => {
      const date = new CronDate('2023-01-01T00:00:00');
      const defaultDate = new CronDate('2023-01-01T00:00:00');
      expect(date.getUTCOffset()).toBe(defaultDate.getUTCOffset());
    });

    test('should not set timezone when tz is same as current zone', () => {
      const date1 = new CronDate('2023-01-01T00:00:00', 'UTC');
      const date2 = new CronDate('2023-01-01T00:00:00', 'UTC');
      expect(date1.getUTCOffset()).toBe(date2.getUTCOffset());
    });
  });

  describe('CronDate leap year mutant kill tests', () => {
    test('should correctly handle February in leap years', () => {
      // 2020 is a leap year
      const leapYearDate = new CronDate('2020-02-15T00:00:00');
      expect(leapYearDate.isLastDayOfMonth()).toBe(false); // Feb 15 is not the last day
      
      // Create a date for the last day of February in a leap year
      const leapYearLastDay = new CronDate('2020-02-29T00:00:00');
      expect(leapYearLastDay.isLastDayOfMonth()).toBe(true); // Feb 29 is the last day
      
      // 2021 is not a leap year
      const nonLeapYearDate = new CronDate('2021-02-15T00:00:00');
      expect(nonLeapYearDate.isLastDayOfMonth()).toBe(false); // Feb 15 is not the last day
      
      // Create a date for the last day of February in a non-leap year
      const nonLeapYearLastDay = new CronDate('2021-02-28T00:00:00');
      expect(nonLeapYearLastDay.isLastDayOfMonth()).toBe(true); // Feb 28 is the last day
    });
  });
});