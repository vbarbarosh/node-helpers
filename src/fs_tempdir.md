```js
await fs_tempdir(async function (d) {
    await fs_write(`${d}/input.txt`, 'hello');
    await shell(['ls', '-alh'], {cwd: d});
});
```

Resolves with what the callback returns, or rejects with its error. The
directory is removed in both cases; one that cannot be removed, because a
program still writes into it for example, stays and is not reported.
