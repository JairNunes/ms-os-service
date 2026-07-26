module.exports = {
  default: {
    require: ['features/step-definitions/**/*.ts'],
    requireModule: ['ts-node/register', 'tsconfig-paths/register'],
    paths: ['features/**/*.feature'],
    format: ['progress-bar', ['summary', 'features/report.txt']],
    publishQuiet: true,
  },
};
