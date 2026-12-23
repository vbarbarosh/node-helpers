Tells what Linux knows of a process, from `/proc/<pid>/stat`. Returns `null`
when there is no such process, and on a system without `/proc`.

- `state` — one letter, `R` running, `S` sleeping, `D` waiting for a disk,
  `T` stopped, `Z` ended, or its first thread alone has: `zombie` tells which.
- `ppid` — the parent's pid.
- `pgid` — the id of the process group.
- `threads` — the number of threads.
- `zombie` — the process has ended, all its threads have, but its parent has
  not asked for the result yet. It still takes signals, and none of them has an
  effect.

```js
pid_stat(process.pid)
// {state: 'R', ppid: 812, pgid: 1024, threads: 11, zombie: false}
```
