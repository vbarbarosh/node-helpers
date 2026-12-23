const Promise = require('bluebird');
const assert_positive_integer = require('./assert_positive_integer');
const stream = require('stream');
const wait_while = require('./wait_while');

/**
 * Returns a writable stream for inserting or replacing documents in mongo collection.
 */
function mongo_stream_upsert({collection, concurrency = 1})
{
    assert_positive_integer(concurrency, 'concurrency');
    const errors = [];
    return new stream.Writable({
        objectMode: true,
        construct(next) {
            this.running = 0;
            next();
        },
        destroy: async function (error, next) {
            // Wait for in-flight bulkWrite operations before tearing down.
            await wait_while(() => this.running > 0);
            next(error);
        },
        write: async function (items, enc, next) {
            if (errors.length) {
                next(errors[0]);
                return;
            }
            try {
                if (!Array.isArray(items)) {
                    next(new Error('An array of objects is expected.'));
                    return;
                }

                // Without an _id the filter finds some other document, and it is replaced
                if (items.some(v => v._id === undefined)) {
                    next(new Error('An _id is expected in each document.'));
                    return;
                }
                await wait_while(() => this.running >= concurrency);
                const operations = items.map(function (item) {
                    return {
                        replaceOne: {
                            filter: {_id: item._id},
                            replacement: item,
                            upsert: true,
                        },
                    };
                });
                this.running++;
                // Promise.try turns a synchronous throw from bulkWrite into a
                // rejection, so `running` is always decremented; otherwise
                // destroy/final would wait for it forever.
                Promise.try(() => collection.bulkWrite(operations)).catch(e => errors.push(e)).finally(() => this.running--);
                next();
            }
            catch (error) {
                next(error);
            }
        },
        final: async function (next) {
            // Wait for in-flight bulkWrite operations before checking `errors`,
            // otherwise an error from the last batch(es) would be silently
            // dropped and the stream would finish successfully.
            await wait_while(() => this.running > 0);
            if (errors.length) {
                next(errors[0]);
                return;
            }
            next();
        },
    });
}

module.exports = mongo_stream_upsert;
