const fs = require('fs');
const pid_stat = require('./pid_stat');

// group id == leader pid
// keep in sync with pid_exists
function pgid_exists(pgid)
{
    // kill(-0, ...) targets the caller's own group and kill(-1, ...) every
    // process the user may signal: never let such ids reach the kernel
    if (!Number.isInteger(pgid) || pgid <= 1) {
        throw new TypeError(`pgid_exists: invalid pgid: ${pgid}`);
    }
    try {
        process.kill(-pgid, 0);
    }
    catch {
        return false;
    }
    // Zombies take signals as well, but they have ended
    return !is_zombies_only(pgid);
}

function is_zombies_only(pgid)
{
    const leader = pid_stat(pgid);
    if (leader?.pgid === pgid && !leader.zombie) {
        return false; // most often so: no need to go through all processes
    }
    const members = list_proc().map(v => pid_stat(v)).filter(v => v && v.pgid === pgid);
    return members.length > 0 && members.every(v => v.zombie);
}

function list_proc()
{
    try {
        return fs.readdirSync('/proc');
    }
    catch {
        return []; // a system without /proc
    }
}

module.exports = pgid_exists;
