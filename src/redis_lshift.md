Atomically pops up to `limit` items (default `1`) from the head of a redis
list: a `MULTI` transaction of `LRANGE queue 0 limit-1` plus
`LTRIM queue limit -1`. Returns the array of popped items — empty when the
list is empty.

`limit` is a positive integer, as a number or as text; the promise rejects on
anything else before a command is sent. It is the only bound there is: all the
items it allows come in one answer and are in memory at once, so a limit above
the length of the list takes the whole of it.

When Redis refuses, as it does for a key that is no list, the promise
rejects with the error of the client: its `code`, `WRONGTYPE`, is there up to
redis@4.6.11, except in redis@1.

Works with both legacy callback clients (redis@1–3, detected by the presence
of a lowercase `lrange` method) and promise clients (redis@4–6); the tests run
against all six major versions.

## Signature

```
redis_lshift(redis, queue, limit = 1) → Promise<string[]>
```
