Monitor the progress of data through a pipe, similar to the UNIX `pv` command.

Requirements:

- should emit the first message as fast as possible
- should always emit 100% message
- destroying the stream with an error preserves that error

The messages come every `interval` milliseconds, from the moment somebody reads
from the stream or writes to it until it is destroyed, also while no data
comes. A stream that is never used says the first message and no more, and none
of them keeps a program from ending. `pipeline` destroys the stream when
something fails; `pipe` leaves it open, and its messages go on.

- Similar: https://www.npmjs.com/package/progress-stream
