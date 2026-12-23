Generates a numeric sequence.

**Supported forms:**
- `range(stop)` — from `0` up to `stop` (exclusive)
- `range(start, stop)` — from `start` up to `stop` (exclusive)
- `range(start, stop, step)` — with custom step

**Rules:**
- The `stop` value is **exclusive**: an item that differs from it only by the
  rounding of decimals is `stop` itself, and left out. For the rounding is
  taken what is less than 1e-12 of the whole distance, or than the numbers so
  far from zero can tell apart, and no more than a quarter of `step`
- Positive `step` counts **up** while `value < stop`
- Negative `step` counts **down** while `value > stop`
- If `step` direction does not allow progress, the result is an empty array
- `step = 0` never makes progress and gives an empty array
- The output is capped at `limit` items (4th parameter, default `1e6`)
- Numbers given as text are taken as numbers
- An argument that is no number throws an error: `''`, `null`, `true`, a date
  and `'5px'` are none; `undefined` is as good as not given, except the first
- `stop` may be infinite, with a `limit`; `start` and `step` may not

**Returns:**
An array of numbers.
