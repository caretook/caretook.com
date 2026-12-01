#!/usr/bin/env bash
# CI's "Install Chromium" step, shared by every job that has one. It first bounds
# apt's stalls (B-1361): --with-deps installs fonts, and azure.archive.ubuntu.com
# sometimes stops sending partway through one. The runner image waits 15 s and tries
# the same mirror twice before the next entry in /etc/apt/apt-mirrors.txt; this waits
# 5 s and tries it once. The last setting read wins, so the file's name sorts after
# the image's zz-retries. A mirror that keeps sending, only slowly, isn't caught: apt
# has no minimum speed.
set -euo pipefail

sudo tee /etc/apt/apt.conf.d/zzz-caretook-bound >/dev/null <<'CONF'
Acquire::Retries "0";
Acquire::http::Timeout "5";
Acquire::https::Timeout "5";
CONF

# What apt will really use, for the log.
apt-config dump Acquire::Retries Acquire::http::Timeout Acquire::https::Timeout

exec pnpm exec playwright install --with-deps chromium
