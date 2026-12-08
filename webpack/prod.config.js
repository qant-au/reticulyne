// Production library build. Used by `npm run build`. Emits the
// CommonJS bundles under `dist/` that ship in the npm tarball.

const path = require('path');
const { merge } = require('webpack-merge');
const base = require('./base.config.js');
const { isDrawingsImport } = require('./drawings.js');

module.exports = merge(base, {
  mode: 'production',
  entry: {
    'index': './src/Reticulyne.tsx',
    '/standaloneExports': './src/standaloneExports.ts',
    // The read-only viewer (@reticulyne/editor/viewer): no React or MUI.
    viewer: './src/viewer/index.ts',
    // The Signal K source (@reticulyne/editor/signalk): no React, no drawings.
    signalk: './src/signalk/index.ts',
    // The built-in drawings (1.3 MB of SVG) as their own module, which both
    // entries require through the external below instead of each carrying a
    // copy.
    drawings: './src/icons/drawings.ts'
  },
  // Emit separate `.map` files alongside the bundle.  Webpack appends a
  // `//# sourceMappingURL=...` comment to each emitted .js, so a
  // consumer that imports `@reticulyne/editor` and triggers an error
  // gets a readable stack pointing at TypeScript source rather than
  // the minified bundle.  The .map files ship inside `dist/` (which
  // is already in the `files` allowlist in package.json) and are
  // covered by the pack-contents CI check at .github/workflows/ci.yml.
  //
  // The Docker SPA builds (docker.config.js / docker-examples.config.js)
  // deliberately do NOT enable this — those bundles are served by
  // nginx and a sourceMappingURL there would let any visitor of the
  // deployed editor inspect the entire TypeScript source.
  devtool: 'source-map',
  output: {
    path: path.resolve(__dirname, '../dist'),
    filename: '[name].js',
    library: {
      type: 'commonjs2'
    }
  },
  externals: [
    // Explicit object form for React + ReactDOM keeps the UMD/AMD
    // global names (`React`, `ReactDOM`) for any consumer that loads
    // the bundle as a script tag.
    {
      react: {
        commonjs: 'react',
        commonjs2: 'react',
        amd: 'React',
        root: 'React'
      },
      'react-dom': {
        commonjs: 'react-dom',
        commonjs2: 'react-dom',
        amd: 'ReactDOM',
        root: 'ReactDOM'
      }
    },
    // Function form to match every subpath of MUI / Emotion / Zustand
    // (e.g. `@mui/material/styles`, `@emotion/styled/base`,
    // `zustand/shallow`) without enumerating each one. Externalising
    // these — they're declared as peer-deps in package.json — keeps
    // the bundle small and lets the consumer share a single copy with
    // their own app. See PRF3-01 + docs/embedding.md.
    //
    // React subpaths (`react/jsx-runtime`, `react-dom/client`) too: the
    // object form above matches only the bare names, so React 19's JSX
    // runtime was compiled into dist, a second copy beside the host's
    // (the peer range is >=19).
    ({ request, context }, callback) => {
      if (isDrawingsImport(request, context)) {
        return callback(null, 'commonjs ./drawings.js');
      }
      if (
        /^react(-dom)?\//.test(request) ||
        /^@mui\//.test(request) ||
        /^@emotion\//.test(request) ||
        /^zustand(\/.*)?$/.test(request)
      ) {
        return callback(null, 'commonjs ' + request);
      }
      callback();
    }
  ]
});
