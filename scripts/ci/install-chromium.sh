#!/usr/bin/env bash
# CI's "Install Chromium" step, shared by every job that has one. It first bounds
# apt's stalls (B-1361): --with-deps installs fonts, and azure.archive.ubuntu.com
# sometimes stops sending partway through one. The runner image waits 15 s for a
# mirror that has stopped; this waits 5 s. It keeps the image's one retry, so a
# passing failure doesn't fail the job; then apt goes on to the next entry in
# /etc/apt/apt-mirrors.txt. The last setting read wins, so the file's name sorts after
# the image's zz-retries. A mirror that keeps sending, only slowly, isn't caught: apt
# has no minimum speed.
set -euo pipefail

sudo tee /etc/apt/apt.conf.d/zzz-caretook-bound >/dev/null <<'CONF'
Acquire::Retries "1";
Acquire::http::Timeout "5";
Acquire::https::Timeout "5";
CONF

# What apt will really use, for the log.
apt-config dump Acquire::Retries Acquire::http::Timeout Acquire::https::Timeout

exec pnpm exec playwright install --with-deps chromium
