const fs = require('fs');
const pid_stat = require('./pid_stat');

function pid_descendants(pid)
{
    const processes = list_processes();
    const pids = [pid];

    // The list grows while it is walked: each one may have started others
    for (const parent_pid of pids) {
        pids.push(...processes.filter(v => v.ppid === parent_pid).map(v => v.pid));
    }
    return pids.slice(1);
}

function list_processes()
{
    const out = [];
    for (const name of list_proc()) {
        const stat = pid_stat(name);
        if (stat && /^\d+$/.test(name)) {
            out.push({pid: Number(name), ppid: stat.ppid});
        }
    }
    return out;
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

module.exports = pid_descendants;
