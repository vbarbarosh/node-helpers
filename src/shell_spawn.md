Spawn-based helper for long-running or streaming commands.

Provides two promises:

- `proc.init()` — resolves when the child emits `spawn`.
- `proc.promise()` — resolves when the child exits with code 0.

## Failure semantics

- Rejects if `error` event occurs.
- Rejects if exit code is non-zero.
- If child dies by signal, treated as non-zero exit (uses exitCode = 128).

## Signature

```
const proc = shell_spawn(args, options)
proc.init() → Promise<ChildProcess>
proc.promise() → Promise<void>
```

## Notes

- Output is streamed (not buffered), and with the default pipes somebody has
  to read it. A child whose output nobody takes stands still once the pipe is
  full, after 64 KB or more: it never exits, and `promise()` never settles.
  Read both `proc.stdout` and `proc.stderr` to the end, or pass `stdio`:
  `'ignore'` throws the output away, `'inherit'` shows it, as `shell_thru`
  does.
- Begin to read at once, both streams at the same time, before anything is
  awaited. When the child ends, Node throws away what nobody has begun to
  read, without an error: after `await proc.promise()` it is too late.
- A child that reads its input waits in the same way, until
  `proc.stdin.end()`.
- Use when you need live stdout/stderr or long-running jobs.

```js
const {text} = require('stream/consumers');

const proc = shell_spawn(['echo', 'hello']);
const [stdout, stderr] = await Promise.all([text(proc.stdout), text(proc.stderr), proc.promise()]);
```
