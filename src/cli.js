const ExitCodeError = require('./errors/ExitCodeError');
const Promise = require('bluebird');

/**
 * Entry point for Node CLI apps
 */
function cli(main, report = error => console.error(error))
{
    // https://stackoverflow.com/a/46916601/1478566
    const timer = setInterval(v => v, 1E9);

    // Promise.resolve(main()) would evaluate main() before wrapping:
    // a synchronous throw would bypass report() and the exit code handling
    Promise.try(main).then(resolve, reject);

    function resolve() {
        clearInterval(timer);
    }
    function reject(error) {
        clearInterval(timer);
        report_safely(error);
        const code = (error instanceof ExitCodeError) ? error.exit_code : 1;
        // process.exit drops what is still queued for a pipe: let stdout,
        // then stderr, write it all first
        process.stdout.write('', function () {
            process.stderr.write('', function () {
                process.exit(code);
            });
        });
    }

    // A report that throws must not hide the failure, nor its exit code
    function report_safely(failure) {
        try {
            report(failure);
        }
        catch (error) {
            console.error(failure);
            console.error(error);
        }
    }
}

module.exports = cli;
