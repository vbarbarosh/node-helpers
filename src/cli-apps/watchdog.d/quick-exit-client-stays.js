#!/usr/bin/env node

// Ends well, but a program it has started keeps its connection to the watchdog.
// That one has a group of its own: the end of the command does not reach it.

const child_process = require('child_process');
const net = require('net');

if (process.argv[2] === 'stay') {
    const client = net.connect(process.env.WATCHDOG_SOCKET, () => console.log('connected'));
    client.on('close', () => process.exit());
}
else {
    const proc = child_process.spawn(__filename, ['stay'], {detached: true, stdio: ['ignore', 'pipe', 'ignore']});
    proc.stdout.once('data', () => process.exit(0));
}
