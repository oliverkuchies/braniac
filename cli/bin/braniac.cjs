#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const main = path.join(root, 'out', 'cli', 'main.js');

if (!fs.existsSync(main)) {
  console.error('Braniac CLI sidebar is not built yet.');
  console.error(`Run "npm install && npm run cli:build" in ${root}, then try again.`);
  process.exit(1);
}

require(main);
