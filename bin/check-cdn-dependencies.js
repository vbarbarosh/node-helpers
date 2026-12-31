#!/usr/bin/env node

const cli = require('@vbarbarosh/node-helpers/src/cli');
const fs = require('fs');
const lock = require('../package-lock.json');
const path = require('path');

cli(main);

function main()
{
    const root = path.resolve(__dirname, '..');
    const expected = lock.packages['node_modules/axios'].version;
    const files = [
        'README.md',
        'dist.templ/index.html',
        'dist/index.html',
        'docs/index.html',
    ];

    for (const file of files) {
        const html = fs.readFileSync(path.join(root, file), 'utf8');
        const versions = [...html.matchAll(/https:\/\/unpkg\.com\/axios@([^/]+)\/dist\/axios(?:\.min)?\.js/g)].map(match => match[1]);
        if (versions.length !== 1) {
            throw new Error(`${file} must contain exactly one versioned unpkg Axios script; found ${versions.length}`);
        }
        if (versions[0] !== expected) {
            throw new Error(`${file} pins Axios ${versions[0]}; expected ${expected}`);
        }
    }

    console.log(`Axios CDN pins match package-lock.json: ${expected}`);
}
