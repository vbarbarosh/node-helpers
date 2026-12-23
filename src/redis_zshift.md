Atomically pops up to `limit` (default `1`) lowest-scored members from a redis
sorted set: a `MULTI` transaction of `ZRANGE queue 0 limit-1` plus
`ZREMRANGEBYRANK queue 0 limit-1`. Returns the array of popped members —
empty when the set is empty.

`limit` is a positive integer, as a number or as text; the promise rejects on
anything else before a command is sent. It is the only bound there is: all the
items it allows come in one answer and are in memory at once, so a limit above
the length of the sorted set takes the whole of it.

When Redis refuses, as it does for a key that is no sorted set, the promise
rejects with the error of the client: its `code`, `WRONGTYPE`, is there up to
redis@4.6.11, except in redis@1.

Works with both legacy callback clients (redis@1–3, detected by the presence
of a lowercase `zrange` method) and promise clients (redis@4–6); the tests run
against all six major versions.

## Signature

```
redis_zshift(redis, queue, limit = 1) → Promise<string[]>
```
