Creates a minimal console logger. The returned function prints one line per
call via `console.log`: string messages are trimmed and JSON-escaped (without
the surrounding quotes), non-strings are printed as JSON. The line separators
U+2028 and U+2029, which JSON leaves alone, are escaped too. Leading `[tag]`
prefixes are split off and the whitespace between the tags and the message is
normalized to a single space.

An error, given alone or inside an object, is printed as its stack, and nothing
else of it: an Axios error holds the request, with the login. A BigInt is
printed as text, a circle as `[Circular ~]`. See `format_error_report` for all
that an error has to say.

```js
const log = logger();
log('hey');             // hey
log('[tag]   heyhey');  // [tag] heyhey
log({a: 1});            // {"a":1}
```

`log.spawn()` is a stub that throws `NotImplemented` — the `redis_poll_*`
helpers expect a logger whose `spawn()` returns a child logger.
