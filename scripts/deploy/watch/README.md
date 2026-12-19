# The production watch's timer

`production-watch.mjs` checks production and emails when it breaks and when it recovers; what it checks and how to read an email are in [the runbook](../../../ops/runbook.md#production-watch). It runs on one always-on machine (macOS or Linux, Node 20 or later), from a folder of its own, `~/.caretook-watch`; no checkout is needed there after the copy. Run it on one machine at a time: two would each send their own emails.

## 1. The folder and the script

From a checkout's `scripts/deploy/watch/`, as the account that will run it:

```sh
mkdir -p ~/.caretook-watch && chmod 700 ~/.caretook-watch
cp production-watch.mjs ~/.caretook-watch/
(umask 077; touch ~/.caretook-watch/settings)
```

To update the script later, copy it again.

## 2. The settings

Open `~/.caretook-watch/settings` in an editor (not `echo`, which leaves the secrets in the shell's history) and fill in all five:

```
APP_URL=https://<production's address>
HEALTH_SECRET=<the value the production-watch environment and Vercel hold>
RESEND_API_KEY=<a key of its own: "Sending access" only, limited to the sender's domain>
MAIL_FROM=Caretook watch <watch@<the sending domain>>
MAIL_TO=<who to tell>
```

The script refuses the file if any other account can open it (`chmod 600 ~/.caretook-watch/settings`).

## 3. Try it

`node ~/.caretook-watch/production-watch.mjs` prints `healthy` and sends nothing. Then start the timer.

## 4. The timer on macOS (launchd)

```sh
sed -e "s|__NODE__|$(command -v node)|" -e "s|__HOME__|$HOME|" com.caretook.production-watch.plist \
  > ~/Library/LaunchAgents/com.caretook.production-watch.plist
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.caretook.production-watch.plist
tail ~/.caretook-watch/watch.log
```

It runs only while that account is logged in and the machine is awake. Stop it with `launchctl bootout "gui/$(id -u)/com.caretook.production-watch"`.

## 5. The timer on Linux (systemd)

```sh
mkdir -p ~/.config/systemd/user
sed "s|__NODE__|$(command -v node)|" caretook-production-watch.service \
  > ~/.config/systemd/user/caretook-production-watch.service
cp caretook-production-watch.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now caretook-production-watch.timer
loginctl enable-linger   # keeps it running while logged out
journalctl --user -u caretook-production-watch
```

Stop it with `systemctl --user disable --now caretook-production-watch.timer`.

Both timers hold Node's full path: after removing that Node version (an `nvm` upgrade, say), make the file again.

## 6. Test the emails

Just after a run, so that the two don't overlap:

```sh
node ~/.caretook-watch/production-watch.mjs --test-failure
```

It asks production nothing and changes nothing there. One email marked `[Test]` says it is failing; the timer's next run, within 15 minutes, finds the site healthy and sends one `[Test]` recovery. A real failure in between is still emailed as its own.
