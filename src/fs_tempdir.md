```js
await fs_tempdir(async function (d) {
    await fs_write(`${d}/input.txt`, 'hello');
    await shell(['ls', '-alh'], {cwd: d});
});
```

Resolves with what the callback returns, or rejects with its error. The
directory is removed in both cases; one that cannot be removed, because a
program still writes into it for example, stays and is not reported.

It is removed too when Ctrl+C, `kill` or a terminal that is closed ends the
program during the call. A program that listens to `SIGTERM` or `SIGHUP` itself
when the signal comes may finish its work first, and the directory stays until
the call is over. At Ctrl+C it is removed all the same: a `SIGINT` listener of
the program runs before that, and once more after it.

It is left behind after `process.exit()`, after an error that nobody catches,
and after `kill` when a package listens and ends the program itself, as
`signal-exit` does. `kill` does not end the first process of a container, and
removes nothing there.
