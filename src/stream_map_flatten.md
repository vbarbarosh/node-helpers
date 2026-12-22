Pass each item through a user-defined generator, passes down each yielded item.

The generator waits while the reader is busy, so a few items at most are held
in memory. A yielded `null` or `undefined` is dropped, as in `stream_map`.
