# Privacy scrub — the repo is still public, and why

**Status at the time of writing: `RanaG0786/for-ai-rewrite-name-leter` is PUBLIC.** An anonymous
request for `https://api.github.com/repos/RanaG0786/for-ai-rewrite-name-leter` still returns
**HTTP 200**. Nothing below has been done, because I am not allowed to do it.

## What I tried

```
gh api -X PATCH repos/RanaG0786/for-ai-rewrite-name-leter -F private=true
→ HTTP 403 "Resource not accessible by integration"
```

`gh repo view` reports `viewerPermission: ADMIN` and `viewerCanAdminister: true`, so the *account*
may administer the repository — but the credential my session runs with is a GitHub **App
installation token**, and GitHub refuses repository-visibility changes to App tokens. Changing
visibility needs a **user** token with `repo` scope, or the web UI. I have neither. Re-trying will
keep failing; it is not a transient error.

## Do this (about 30 seconds, no terminal)

1. Open <https://github.com/RanaG0786/for-ai-rewrite-name-leter/settings>
2. Scroll to **Danger Zone** → **Change repository visibility** → **Change visibility** → **Make
   private**.
3. Type the repository name to confirm.

Check it worked — this must print `404`:

```
curl -s -o /dev/null -w "%{http_code}\n" https://api.github.com/repos/RanaG0786/for-ai-rewrite-name-leter
```

(`200` = still public, `404` = private, and that is the "done" signal.)

Going private does **not** recall copies already downloaded, and it does not remove the files from
the repository's own history — it only stops new anonymous access. Old commits stay readable to
anyone you add as a collaborator, and to GitHub's own crawlers/caches.

## What is exposed, precisely

| Path | Branches | Size |
|---|---|---|
| `uploads/00-AGENT-STACK.md` | all three | 11 KB |
| `uploads/V-SHUNT-ULTIMATE-DATASHEET-SERVICE-MANUAL.md` | all three | 72 KB |
| `uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md` | all three | 69 KB |
| `uploads/image-1.png`, `uploads/image-2.png` | all three | 20 KB |
| `CHAT_HANDOFF_HISTORY.md` | `25f1b808`, `69aa350c` | 69 lines |
| `docs/history/CHAT_HANDOFF_HISTORY.md` | `80825fcf` | same file |

**No API keys, tokens or passwords in the tree** — the only `API_KEY` match is a line stating that
no keys exist. The handoff file carries internal sandbox paths (`/home/user/...`), the timezone
`Asia/Karachi`, the working rules and the issue ledger, but no names, e-mail addresses or phone
numbers.

`arena/b9260ac3` (this branch) contains **none** of these files — nothing to remove here.

## If you ever want it public again: the actual scrub

Private is the fast fix. This is the permanent one, and it rewrites every branch, so all the other
sessions have to re-clone afterwards. Do it from a fresh clone, never the working one.

```bash
pip install git-filter-repo
git clone --mirror https://github.com/RanaG0786/for-ai-rewrite-name-leter.git scratch.git
cd scratch.git
git filter-repo --invert-paths \
  --path uploads \
  --path CHAT_HANDOFF_HISTORY.md \
  --path docs/history/CHAT_HANDOFF_HISTORY.md
git push --force --mirror
```

Then, in the normal working clone, add to `.gitignore` so they cannot come back:

```
uploads/
CHAT_HANDOFF_HISTORY.md
docs/history/
```

Honest limitations, in order of how much they matter:

1. **Force-push moves every branch tip.** Any session with an old clone will see divergence and must
   `git fetch && git reset --hard origin/<branch>`. Do it when no session is mid-work.
2. **Forks, pull requests and releases keep their own copies.** Check
   `https://github.com/RanaG0786/for-ai-rewrite-name-leter/forks` and the Releases tab first.
3. **Unreachable objects linger.** After a rewrite, GitHub keeps the old commits reachable by SHA
   until garbage collection; GitHub Support will purge them on request for a sensitive file.
4. **Nothing recalls a download.** If it was public for a while, assume it was copied.
5. Keep the source documents in the Arena workspace (private) rather than in any Git remote.
