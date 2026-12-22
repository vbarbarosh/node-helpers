const assert_positive_integer = require('./assert_positive_integer');

async function redis_zshift(redis, queue, limit = 1)
{
    // A limit of 0 would make -1 of `last`, which means the whole set to redis
    assert_positive_integer(Number(limit), 'limit');
    const last = limit - 1;
    let items;
    if (redis.zrange) {
        [items] = await new Promise(function (resolve, reject) {
            redis.multi().zrange(queue, 0, last).zremrangebyrank(queue, 0, last).exec(function (error, out) {
                error ? reject(error) : resolve(out);
            });
        });
    }
    else {
        // redis@4
        [items] = await redis.multi().ZRANGE(queue, 0, last).ZREMRANGEBYRANK(queue, 0, last).exec();
    }
    // The clients up to redis@4.6.11 give an error as the result of its command,
    // redis@1 as a text
    if (!Array.isArray(items)) {
        throw new Error(items.message ?? items);
    }
    return items;
}

module.exports = redis_zshift;
