const assert_positive_integer = require('./assert_positive_integer');

async function redis_lshift(redis, queue, limit = 1)
{
    // Always as a number: redis does not take a text such as '1e3', and would
    // leave in the list what it has given
    const count = Number(limit);
    // A limit of 0 would make -1 of `last`, which means the whole list to redis
    assert_positive_integer(count, 'limit');
    const last = count - 1;
    let items;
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
    if (!Array.isArray(items)) {
        throw new Error(items.message ?? items);
    }
    return items;
}

module.exports = redis_lshift;
