// Build-time only: ajv 8.17.1 + esbuild 0.25.12. No installs in the teacher profile.
const Ajv = require('ajv/dist/2020'),
  standalone = require('ajv/dist/standalone').default;
const ajv = new Ajv({
  strict: false,
  code: { source: true },
  ownProperties: true,
});
const schema = require('../assets/handout/handout.schema.json');
require('esbuild').buildSync({
  stdin: {
    contents: standalone(ajv, ajv.compile(schema)),
    resolveDir: require('path').dirname(require.resolve('ajv/package.json')),
  },
  platform: 'node',
  bundle: true,
  minify: true,
  outfile: 'assets/handout/vendor/validate.cjs',
});
