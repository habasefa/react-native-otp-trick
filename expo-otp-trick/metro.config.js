const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const root = path.resolve(__dirname, '..');

const config = getDefaultConfig(__dirname);

// Add parent directory to watch folders so Metro can resolve it
config.watchFolders = [root];

// Configure resolver to allow resolving from parent directory
config.resolver = {
  ...config.resolver,
  extraNodeModules: {
    ...config.resolver.extraNodeModules,
  },
  // Allow resolving modules from parent directory
  nodeModulesPaths: [
    path.resolve(__dirname, 'node_modules'),
    path.resolve(root, 'node_modules'),
  ],
};

module.exports = config;

