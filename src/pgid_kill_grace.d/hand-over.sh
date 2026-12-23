#!/bin/sh
# Told to stop, it starts a program that takes no notice of SIGTERM, and ends.
# Prints the id of its group, which it finds in PGID, and its own pid.
trap '(trap "" TERM; exec sleep 10) & exit' TERM
echo "$PGID $$"
while :; do
    sleep 10 &
    wait
done
