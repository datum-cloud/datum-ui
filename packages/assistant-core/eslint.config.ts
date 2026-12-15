import { createConfig } from '@repo/config/eslint'

// createConfig returns a (thenable) flat-config composer; ESLint accepts a promise.
export default Promise.resolve(createConfig({ markdown: false })).then(config => [
  // Generated from the SVGs; formatting is owned by scripts/gen-patch.mjs.
  // The design-delivered art and motion data are committed unchanged.
  { ignores: ['src/patch.gen.ts', 'assets/**'] },
  ...config,
])
