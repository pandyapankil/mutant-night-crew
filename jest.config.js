module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/apps/crew/src', '<rootDir>/apps/crew/tests', '<rootDir>/packages/target/src', '<rootDir>/packages/target/tests'],
  testMatch: [
    '**/__tests__/**/*.mjs',
    '**/?(*.)+(spec|test).mjs',
    '**/__tests__/**/*.ts',
    '**/?(*.)+(spec|test).ts'
  ],
  collectCoverageFrom: [
    'apps/crew/src/**/*.mjs',
    'packages/target/src/**/*.mjs',
    '!apps/crew/src/**/*.d.mjs',
    '!packages/target/src/**/*.d.mjs',
    '!apps/crew/src/supervisor.mjs'
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['lcov', 'text', 'html'],
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80
    }
  },
  moduleNameMapping: {
    '^@/(.*)$': '<rootDir>/$1'
  }
};