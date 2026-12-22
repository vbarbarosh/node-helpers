Replaces the content of a file in one step: a reader sees the old content or the new one, never a part.
A write that fails, on a full disk say, leaves the old content and nothing beside it; `fs_write` empties the file first.
The data goes to a temporary file in the same directory (`.<uuid>.tmp`, left behind only by a crash), is synced to the disk, and takes the name of `file`.
So the directory has to be writable, and the file is a new one: it belongs to the user who wrote it, and other hard links keep the old content.
Permissions stay as they were, and a link to a file stays a link. `options` as in `fs_write`: `encoding`, `mode` of a new file, and `signal`.

```js
fs_write_atomic(file, data, options) → Promise<void>
```
