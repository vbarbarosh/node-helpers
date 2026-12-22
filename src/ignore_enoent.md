For `.catch()`: a file or folder that does not exist (`ENOENT`) is no failure,
the promise resolves with `undefined`. Any other error goes on.

```js
await fs.promises.unlink(file).catch(ignore_enoent);
```

A file with U+FFFD in its own name is the exception: Node puts that character in
place of bytes that are not UTF-8, and then reports the file as missing although
it is there. This error goes on too.
