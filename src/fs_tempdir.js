const fs = require('fs');
const fs_path_resolve = require('./fs_path_resolve');
const fs_path_tempdir = require('./fs_path_tempdir');
const fs_rmrf = require('./fs_rmrf');
const ignore = require('./ignore');
const util = require('util');

// https://nodejs.org/api/util.html#util_util_promisify_original
const mkdtemp = util.promisify(fs.mkdtemp);

// * https://www.cons.org/cracauer/sigint.html from https://stackoverflow.com/q/14031763/1478566
// * http://www.tldp.org/LDP/abs/html/exitcodes.html from https://stackoverflow.com/q/14031763/1478566
// * https://www.exratione.com/2013/05/die-child-process-die/

// A single shared listener for a signal no matter how many calls are in flight:
// one listener per call trips MaxListenersExceededWarning at 10+ concurrent calls.
const cleanups = new Set();

async function fs_tempdir(fn)
{
    cleanups.add(clean);
    if (cleanups.size === 1) {
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
            // Before the others: one that listens only once is gone when it is called
            process.prependListener(signal, on_signal);
        }
    }

    let d = null, out;
    try {
        d = await mkdtemp(fs_path_resolve(fs_path_tempdir(), 'vbtemp'));
        out = await fn(d);
    }
    finally {
        // A directory that stays must not hide the result of fn, or its error
        await clean(fs_rmrf).catch(ignore);
    }
    return out;

    async function clean(rm) {
        if (!cleanups.delete(clean)) {
            return;
        }
        if (cleanups.size === 0) {
            process.removeListener('SIGINT', on_signal);
            process.removeListener('SIGTERM', on_signal);
            process.removeListener('SIGHUP', on_signal);
        }
        if (d) {
            await rm(d);
        }
    }
}

function on_signal(signal)
{
    // Only where the signal ends the program: one that listens itself may finish
    // its work, and so may the first process of a container
    if ((process.listenerCount(signal) > 1) || (process.pid === 1)) {
        // The package signal-exit ends it once it is the only one that listens
        process.removeListener(signal, on_signal);
        return;
    }

    // In one go: a job that went on without its directory would fail meanwhile
    for (const clean of Array.from(cleanups)) {
        clean(v => fs.rmSync(v, {recursive: true})).catch(ignore);
    }
    // https://stackoverflow.com/questions/14031763/doing-a-cleanup-action-just-before-node-js-exits#comment68567869_21947851
    process.kill(process.pid, signal);
}

module.exports = fs_tempdir;
