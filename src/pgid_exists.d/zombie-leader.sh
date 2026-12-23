#!/bin/sh
# Runs a command in a process group whose leader has ended and stays as a
# zombie: its parent is this process, which becomes `sleep` and never asks for
# it. The command finds the id of the group in PGID.
setsid sh -c 'PGID=$$ "$@" & until grep -q sleep "/proc/$PPID/comm"; do sleep 0.01; done' sh "$@" &
exec sleep 10
