Combines several writable streams into one object-mode writable that
duplicates every chunk to all of them. Backpressure is respected: a write
completes only after every target accepted the chunk.

- Zero streams → a sink that accepts and discards all writes.
- One stream → returned as is (no wrapper).
- Ending the multiplex ends all targets; destroying it destroys all targets.
- An error in any target destroys the multiplex (and, through it, the other
  targets) with that error — the first error wins.
- The multiplex finishes after its targets have closed (one that is also read:
  after it has finished), so an error of the last write is not lost. A stream
  made by `stream.compose` says `finish` first and gives that error afterwards.
  Alone it is returned as is, and `stream.pipeline` then ends without the error.
- Destroying the multiplex with an error preserves that error after all targets
  finish cleanup.

```js
await stream.promises.pipeline(
    source,
    stream_multiplex(ws1, ws2),
);
```
