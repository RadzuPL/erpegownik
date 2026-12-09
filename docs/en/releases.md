# Versions and releases

🇵🇱 [Wersja polska](../pl/releases.md)

Numbering and releases work exactly as in Erpegownik and Melomancer, so one habit covers all the projects.

## What happens on every push to `main`

The workflow [.github/workflows/build.yml](../../.github/workflows/build.yml) is a release pipeline. Every push to `main` goes through it, **including a push that only changes docs**, so batch related work into one push.

1. **Tests**: type check of the server, then all tests (`npm test`). The type check of the web part runs too, but only informs.
2. **The version** is worked out by [scripts/next_version.sh](../../scripts/next_version.sh) (see below).
3. **The image is built and started** and a smoke test ([scripts/smoke_test.sh](../../scripts/smoke_test.sh), [scripts/smoke_test.mjs](../../scripts/smoke_test.mjs)) talks to it: the version reported by `/api/health`, the web app and its hashed files, security headers, admin login, an empty list of systems for a new account, a campaign with sessions and the statistics computed from them, an account waiting for activation and then activated, one user not seeing another's data, deleting an account, ownership of the database file by `PUID:PGID` and the server not running as root. A failure here stops the release.
4. **The image is published** to `ghcr.io/radzupl/erpegownik` as `:X.Y.Z` and `:latest`.
5. **The release notes** are written from the commit messages ([scripts/release_notes.py](../../scripts/release_notes.py)).
6. **The tag `vX.Y.Z` and the GitHub release** are created last, only after the image was pushed, so a failed build does not use up a number.

## Numbering

| Situation | Result |
|---|---|
| No `vX.Y.Z` tag yet | `0.1.0` |
| A normal push | the newest tag with the **last** number raised (`0.1.4` → `0.1.5`) |
| The commit **subject** ends with `[minor]` | the middle number goes up, the last one resets (`0.1.4` → `0.2.0`) |
| The commit **subject** ends with `[major]` | the first number goes up (`0.1.4` → `1.0.0`) |
| The commit is already tagged (a re-run) | the same version, no number is burnt |
| The Monday rebuild | the last number goes up even if nothing was committed (a `[minor]`/`[major]` subject since the last tag still counts) |

Only the first line of a commit message, and only its very end, counts. The same words in the body of a message, in a file or in a pull request description change nothing. A tag or a release cannot be deleted from an agent session, so never end a subject with those words by accident.

To see the number the next push would get:

```bash
bash scripts/next_version.sh
```

## The Monday rebuild

Every Monday at 03:41 UTC the pipeline runs on its own, with a fresh base image (security fixes of Node) and the newest versions of the dependencies, because the image is built without a lock file. It is a release of its own, titled `vX.Y.Z (weekly rebuild)`. Until 2026-12-07 it raised the middle number (that is why v0.4.0 and v0.5.0 carry no code changes); since 2026-12-09 it raises the last one, like a push, so the middle number means something again. Its notes list everything that was released since the previous Monday rebuild.

## Where the version shows

In the footer of every page, in `/api/health`, in the image label `org.opencontainers.image.version` and in the log line at the start of the container.

## Checking a release

```bash
gh run list -R RadzuPL/erpegownik --limit 3
```

```bash
git fetch --tags && git tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | head -n 5
```

The releases themselves are on https://github.com/RadzuPL/erpegownik/releases. A run can also be started by hand: *Actions* → *Test, build and release* → *Run workflow*.

## The image and the repository

The image is published to GitHub Container Registry. While the repository and the package are private, Unraid cannot pull it; the package is made public before the first installation (package page → *Package settings* → *Change visibility*), and then no login is needed.
