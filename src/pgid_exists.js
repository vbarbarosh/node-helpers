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
    if ((leader?.pgid === pgid) && !leader.zombie) {
        return false; // most often so: no need to go through all processes
    }

    // A list and the answers to it are not one look: a member may start a
    // program once the list is taken, and end before it is asked. That program
    // is on the next list. Zombies start nothing: once a list has nobody new of
    // the group, nobody was missed
    const stat_by_pid = new Map();
    for (let i = 0; i < 10; ++i) {
        const pids = list_pids().filter(v => !stat_by_pid.get(v));
        for (const pid of pids) {
            stat_by_pid.set(pid, pid_stat(pid));
        }
        const stats = pids.map(v => stat_by_pid.get(v));
        if (stats.some(v => (v?.pgid === pgid) && !v.zombie)) {
            return false;
        }
        if (stats.every(v => v && (v.pgid !== pgid))) {
            return Array.from(stat_by_pid.values()).some(v => v?.pgid === pgid);
        }
    }
    return false; // somebody new on each list: somebody starts them
}

function list_pids()
{
    try {
        return fs.readdirSync('/proc').map(Number).filter(v => v > 0);
    }
    catch {
        return []; // a system without /proc
    }
}

module.exports = pgid_exists;
