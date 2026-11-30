#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const requiredNodeMajor = 26;
const [nodeMajor] = process.versions.node.split('.').map(Number);

if (nodeMajor < requiredNodeMajor) {
  console.error(`Braniac CLI requires Node.js ${requiredNodeMajor} or newer, but this is Node.js ${process.versions.node}.`);
  console.error('Update Node.js from https://nodejs.org, then try again.');
  process.exit(1);
}

const candidates = [
  path.resolve(__dirname, '..', 'dist', 'main.cjs'),
  path.resolve(__dirname, '..', '..', 'out', 'cli', 'main.js'),
];

const main = candidates.find((file) => fs.existsSync(file));

if (!main) {
  console.error('Braniac CLI is not built yet.');
  console.error('Run "npm install && npm run cli:build" in the Braniac checkout, then try again.');
  process.exit(1);
}

require(main);
