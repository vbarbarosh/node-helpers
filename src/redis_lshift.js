const assert_positive_integer = require('./assert_positive_integer');

async function redis_lshift(redis, queue, limit = 1)
{
    let items;

    // Always as a number: redis does not take a text such as '1e3', and would
    // leave in the list what it has given
    const count = (typeof limit === 'string') ? Number(limit) : limit;

    // A limit of 0 would make -1 of `last`, which means the whole list to redis
    assert_positive_integer(count, 'limit');

    // Redis takes no larger number, and none that is written as 1e+21
    if (count > Number.MAX_SAFE_INTEGER) {
        throw new Error(`[limit] should be at most ${Number.MAX_SAFE_INTEGER}.`);
    }

    const last = count - 1;
    if (redis.lrange) {
        [items] = await new Promise(function (resolve, reject) {
            redis.multi().lrange(queue, 0, last).ltrim(queue, count, -1).exec(function (error, out) {
                error ? reject(error) : resolve(out);
            });
        });
    }
    else {
        // redis@4
        [items] = await redis.multi().LRANGE(queue, 0, last).LTRIM(queue, count, -1).exec();
    }

    // The clients up to redis@4.6.11 give an error as the result of its command,
    // redis@1 as a text
    if (items instanceof Error) {
        throw items;
    }
    if (!Array.isArray(items)) {
        throw new Error(items);
    }
    return items;
}

module.exports = redis_lshift;
