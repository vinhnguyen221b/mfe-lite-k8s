#!/usr/bin/env bash
# Deletes the local cluster that deploy/kind/up.sh created, and everything in it.
set -euo pipefail
kind delete cluster --name mfe-lite
