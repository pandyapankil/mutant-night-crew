import { CronField } from '../src/fields/CronField';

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
});