const fs = require('node:fs');
const path = require('node:path');

/** Full electron-builder config for a home publish. Output stays out of `releases/` until the manifest is ready. */
module.exports = function remoteUpdateConfig() {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  const output = process.env.MMG_UPDATE_OUTPUT;
  if (!output || !output.trim()) throw new Error('MMG_UPDATE_OUTPUT is not set.');
  return {
    ...pkg.build,
    directories: { ...pkg.build.directories, output },
    files: [
      '.mmg-update-out/**/*',
      'resources/brand/**/*',
      'resources/motivation/**/*',
      'package.json',
    ],
    extraMetadata: {
      ...(pkg.build.extraMetadata ?? {}),
      main: '.mmg-update-out/main/index.js',
    },
  };
};
