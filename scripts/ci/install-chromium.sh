#!/usr/bin/env bash
# CI's "Install Chromium" step, shared by every job that has one. It first bounds
# apt's stalls (B-1361): --with-deps installs fonts, and azure.archive.ubuntu.com
# sometimes stops sending partway through one. The runner image waits 15 s for a
# mirror that has stopped; this waits 5 s. It keeps the image's one retry, then apt
# goes on to the next entry in /etc/apt/apt-mirrors.txt. The last setting read wins, so
# the file's name sorts after the image's zz-retries. A mirror that keeps sending, only
# slowly, isn't caught: apt has no minimum speed.
# The bound can also fail an install, when every mirror is slow at once. So a failed
# install, whatever failed it, removes the bound and runs once more on the image's own
# settings, with a warning in the log. That second run's exit code is the step's.
set -euo pipefail

bound=/etc/apt/apt.conf.d/zzz-caretook-bound

# What apt will really use, for the log.
show_settings() {
  apt-config dump Acquire::Retries Acquire::http::Timeout Acquire::https::Timeout
}

install_chromium() {
  pnpm exec playwright install --with-deps chromium
}

sudo tee "$bound" >/dev/null <<'CONF'
Acquire::Retries "1";
Acquire::http::Timeout "5";
Acquire::https::Timeout "5";
CONF
show_settings

if install_chromium; then
  exit 0
fi

echo "::warning::The Chromium install failed under the 5 s apt bound (B-1361): trying once more on the image's own apt settings."
sudo rm "$bound"
show_settings
install_chromium
