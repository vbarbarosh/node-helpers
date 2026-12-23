const fs = require('fs');

function pid_stat(pid)
{
    try {
        return parse_stat(fs.readFileSync(`/proc/${pid}/stat`, 'latin1'));
    }
    catch {
        return null;
    }
}

function parse_stat(text)
{
    // 123 (name) S 1 123 ... — the name may hold anything, a ")" as well
    const fields = text.slice(text.lastIndexOf(')') + 2).split(' ');
    const state = fields[0];
    const ppid = Number(fields[1]);
    const pgid = Number(fields[2]);
    const threads = Number(fields[17]);

    // A process whose first thread alone has ended is in state Z, too
    const zombie = (state === 'Z') && (threads <= 1);
    return {state, ppid, pgid, threads, zombie};
}

module.exports = pid_stat;
