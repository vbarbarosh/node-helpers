// Loaded into the watchdog before it starts: an error that nobody catches

process.on('SIGUSR2', function () {
    throw new Error('The watchdog itself has failed');
});
