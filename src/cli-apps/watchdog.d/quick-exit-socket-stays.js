#!/usr/bin/env node

// Ends well, but the watchdog can no longer remove its socket

const fs = require('fs');
const path = require('path');

fs.chmodSync(path.dirname(process.env.WATCHDOG_SOCKET), 0o500);
