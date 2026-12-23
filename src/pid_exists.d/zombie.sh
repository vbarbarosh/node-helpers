#!/bin/sh
# Prints the pid of a program that ends as a zombie, in a process group of its
# own: its parent is this process, which becomes `sleep` and never asks for it.
# The program waits for that, as a shell would ask.
setsid sh -c 'until grep -q sleep "/proc/$PPID/comm"; do sleep 0.01; done' &
echo $!
exec sleep 10
