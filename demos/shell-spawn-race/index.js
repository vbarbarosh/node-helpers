#!/usr/bin/env node

const Promise = require('bluebird');
const cli = require('@vbarbarosh/node-helpers/src/cli');
const shell_spawn = require('@vbarbarosh/node-helpers/src/shell_spawn');

cli(main);

async function main()
{
    const proc = shell_spawn([`${__dirname}/hello.js`]);

    // At once: what nobody has begun to read is thrown away when the program ends
    const output = proc.stdout.toArray();
    console.log('Started');
    await Promise.delay(0);
    await proc.init(); // << Stuck!
    console.log('Ready');
    await Promise.delay(0);
    await proc.promise();
    console.log(Buffer.concat(await output).toString());
    console.log('🎉 Done');
}
