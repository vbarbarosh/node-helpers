#!/usr/bin/env node

// Ends well, but leaves a program in its process group which turns into a
// zombie at the first signal: its parent has moved to a group of its own and
// never asks for it

const child_process = require('child_process');

const proc = child_process.spawn('sh', ['-c', 'sleep 10 & exec setsid sh -c "echo moved; exec sleep 10"'], {stdio: ['ignore', 'pipe', 'ignore']});
proc.stdout.once('data', () => process.exit(0));
