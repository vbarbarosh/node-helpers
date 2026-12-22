Adds `minutes` minutes to a `Date`: the instant moves by exactly that much,
also when the clock is set back or forward in between. **Mutates the passed
`Date` in place and returns the same instance** — clone first if the original
must be preserved. Negative values subtract, and fractions count. Throws when
`minutes` is no number, and leaves the date as it was.
