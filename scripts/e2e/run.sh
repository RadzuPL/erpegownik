#!/usr/bin/env bash
# Builds, starts the server on a fresh database and runs the browser suites (Playwright for Python, Chromium).
# Look at the screenshots in /tmp/chronomancer-shots, not only at the exit code.
set -euo pipefail
cd "$(dirname "$0")/../.."
node scripts/build.mjs >/dev/null
data="$(mktemp -d)"
export CHRONO_URL="http://127.0.0.1:8099"
export CHRONO_EMAIL="admin@example.test"
CHRONO_PASSWORD="$(python3 -c 'import secrets; print(secrets.token_urlsafe(14))')"
export CHRONO_PASSWORD
TRUST_PROXY=true DATA_DIR="$data" DISCORD_CLIENT_ID=111111111111111111 DISCORD_CLIENT_SECRET=not-a-real-secret TEMPLATES_DIR="$PWD/templates" ADMIN_EMAIL="$CHRONO_EMAIL" ADMIN_PASSWORD="$CHRONO_PASSWORD" PORT=8099 PUID=0 PGID=0 node dist/server.mjs >"$data/server.log" 2>&1 &
pid=$!
fake_pid=""
trap 'kill "$pid" 2>/dev/null || true; if [ -n "$fake_pid" ]; then kill "$fake_pid" 2>/dev/null || true; fi; rm -rf "$data"' EXIT
for _ in $(seq 1 30); do curl -fsS "$CHRONO_URL/api/health" >/dev/null 2>&1 && break; sleep 1; done
mkdir -p /tmp/chronomancer-shots
# every context starts as one that agreed to keep its settings, so that the cookie card does not sit on top of the buttons (see hooks/sitecustomize.py)
export PYTHONPATH="$PWD/scripts/e2e/hooks${PYTHONPATH:+:$PYTHONPATH}"
python3 scripts/e2e/shots.py
python3 scripts/e2e/consent.py
python3 scripts/e2e/news.py
python3 scripts/e2e/stats.py   # takes the administrator's session saved by news.py: another login would pass the limit of 10 per 15 minutes
python3 scripts/e2e/agents.py
python3 scripts/e2e/admin.py
python3 scripts/e2e/flow.py
python3 scripts/e2e/group.py
python3 scripts/e2e/open.py
python3 scripts/e2e/menu.py
python3 scripts/e2e/friends.py
python3 scripts/e2e/invite.py
python3 scripts/e2e/newcomer.py   # new accounts only
python3 scripts/e2e/tour.py   # new accounts only
python3 scripts/e2e/cards.py
python3 scripts/e2e/conflicts.py
python3 scripts/e2e/graal.py
python3 scripts/e2e/graalvariants.py
python3 scripts/e2e/loop.py
python3 scripts/e2e/teamdice.py
python3 scripts/e2e/obscure.py   # one account of cards.py, takes its own cards away again
python3 scripts/e2e/vaesen.py   # new accounts only
python3 scripts/e2e/kepler.py   # new account only
python3 scripts/e2e/deltagreen.py   # new account only
python3 scripts/e2e/handover.py   # new accounts only, so it changes nothing the other suites count
python3 scripts/e2e/avatars.py   # new accounts only
python3 scripts/e2e/share.py   # new accounts only
python3 scripts/e2e/rolllog.py   # new accounts only
python3 scripts/e2e/luck.py   # new account only
python3 scripts/e2e/mage.py   # new account only
python3 scripts/e2e/wizards.py   # new account only
python3 scripts/e2e/tags.py   # new account only
python3 scripts/e2e/ironangels.py   # new account only
python3 scripts/e2e/ironangels_vehicle.py   # new account only
python3 scripts/e2e/fallout.py   # new account only
python3 scripts/e2e/session-cards.py   # last of the suites that share the instance: it makes the administrator a friend of a new account, which the send-a-copy picker of cards.py would list
# Discord against a pretend Discord: a second server of its own, started here
export CHRONO_FAKE="$data/fake.json"
npx tsx scripts/e2e/fake-discord-serve.mts "$CHRONO_FAKE" >"$data/fake.log" 2>&1 &
fake_pid=$!
for _ in $(seq 1 30); do [ -s "$CHRONO_FAKE" ] && break; sleep 1; done
python3 scripts/e2e/discord.py
