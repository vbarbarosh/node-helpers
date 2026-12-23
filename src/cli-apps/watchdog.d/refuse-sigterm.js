// Loaded into the watchdog before it starts: the system refuses to stop
// anything, as it does for programs of another user

const kill = process.kill;

process.kill = function (pid, signal) {
    if (signal === 'SIGTERM') {
        throw new Error('kill EPERM');
    }
    return kill.call(process, pid, signal);
};
