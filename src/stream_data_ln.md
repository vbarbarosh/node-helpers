Split stream on each `\n` and call `fn` for each line.

Returns a function which stops that before the stream has ended: a last line,
still without its `\n`, is handed to `fn` first.
