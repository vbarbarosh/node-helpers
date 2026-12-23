Worker poll loop over redis queues that delegates the actual work to an
external executable. Repeatedly `redis_zshift`s one message from
`redis_input_queue`, JSON-parses it, dumps it as `request.json` into a fresh
temp directory, and spawns `spawn_command` with that directory as `cwd`. On
exit code 0 it rpushes `{uid, version, type: 'resolve', value: null}` to
`redis_output_queue`; any failure rpushes `type: 'error'` with the stack.
An empty poll sleeps a random 500–1500ms; the loop runs at most 86400
iterations.

- The child gets an extra pipe on fd 3: each line written there is rpushed as
  a `{uid, version, type: 'user_friendly_status', value}` message; a generic
  `'Started...'` status is always pushed first. A line that cannot be pushed
  is lost, and the job goes on. stdout/stderr are logged line by line under
  the `log_worker_stdout`/`log_worker_stderr` tags.
- The child has no input: its stdin is empty, all it needs is in `request.json`.
- Only exit code 0 is a success — a signal-killed child (code `null`) fails.
- The child's output is read to the end before the message is answered. When a
  process it has left behind keeps the output open, the loop goes on a second
  after the child's exit.
- Unparseable messages, valid JSON that is not an object (`null`, numbers,
  strings), and messages without `uid` are skipped; a missing or past
  `expires_at` fails the message (payloads carry signed urls with limited
  lifetime).
- A job still running at `expires_at` is ended, and with it the programs it has
  started (`SIGTERM`, `SIGKILL` five seconds later); its message fails. A program
  left in the background by a shell that has ended, as with `(sleep 100 &)`,
  goes on. On a system without `/proc` only the job's own process is ended.
- A job that begins more than 24.8 days before `expires_at` is never ended: no
  timer of Node takes longer.
- `options.log` must provide `spawn()`; queue access goes through
  `redis_zshift`/`redis_rpush`, so any redis client from redis@1 to redis@6
  works. See `redis_poll_zshift_callback_rpush` for the in-process
  callback variant (which reports failures as `type: 'reject'`).
