/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>'],
  testRegex: '.*\\.spec\\.ts$',
  testTimeout: 60000,
  moduleDirectories: [
    'node_modules',
    '<rootDir>/../../apps/api/node_modules',
    '<rootDir>/../../apps/worker/node_modules',
    '<rootDir>/../../apps/web/node_modules',
    '<rootDir>/../../node_modules',
  ],
  moduleNameMapper: {
    '^@smart-ambulance/(.*)$': '<rootDir>/../../packages/$1/src',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.json',
      },
    ],
  },
};
