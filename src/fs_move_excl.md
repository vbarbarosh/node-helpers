Moves a file to a name nothing has yet, or rejects with `EEXIST` and leaves both files as they are.
Of two moves to one name at the same moment one succeeds, so the name needs no check before the call.
Works across filesystem boundaries, by a copy there: the file gets new times, and a reader may meet a part of it.
When `src` cannot be removed, the call rejects and the file has both names.
Files only, no directories; use `fs_rename` when overwriting is fine.

```js
fs_move_excl(src, dest) → Promise<void>
```
