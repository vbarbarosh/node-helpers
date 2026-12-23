Lists the processes that a process has started, those that they have started,
and so on: their pids, the nearest first. Linux only, from `/proc`; elsewhere
the list is empty.

It is what there is at this moment. A process whose own parent has ended is
found no more: it belongs to `init` then.

```js
const proc = shell_spawn(['sh', '-c', 'sleep 10 | cat']);
pid_descendants(proc.pid)       // [40312, 40313]
```
