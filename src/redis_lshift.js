const assert_positive_integer = require('./assert_positive_integer');

async function redis_lshift(redis, queue, limit = 1)
{
    // A limit of 0 would make -1 of `last`, which means the whole list to redis
    assert_positive_integer(Number(limit), 'limit');
    const last = limit - 1;
    if (redis.lrange) {
        const [items] = await new Promise(function (resolve, reject) {
            redis.multi().lrange(queue, 0, last).ltrim(queue, limit, -1).exec(function (error, out) {
                error ? reject(error) : resolve(out);
            });
        });
        return items;
    }
    // redis@4
    const [items] = await redis.multi().LRANGE(queue, 0, last).LTRIM(queue, limit, -1).exec();
    return items;
}

module.exports = redis_lshift;
