# A file that vanishes during the backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A backup during which a file under `/data/files` was removed counts as made, with a warning in its log; a file that cannot be read for any other reason still fails it.

**Architecture:** `ops/backup/lib.sh` gains `only_vanished`, which reads what restic wrote to standard error. `ops/backup/run.sh` keeps that text in `/work/restic.err`, passes it on, and asks `only_vanished` when restic ended with 3. `ops/test.sh` tests the function without a container and the script with a stand-in for restic.

**Tech Stack:** bash, restic 0.20.0, Docker Compose.

**Spec:** https://github.com/fendyjong/treasury/issues/35#issuecomment-8194925630 (version 4, with amendment 1)

## Global Constraints

- The two patterns, extended regular expressions, exactly: `^error: .* /data/files/[^ ]+: no such file or directory$` and `^Warning: at least one source file could not be read$`.
- `only_vanished` is true when at least one line matches the first pattern and every line matches one of the two. Everything else makes it false: an empty file, another reason, another path, `… does not exist, skipping`.
- `/work/restic.err` holds the standard error of the whole call of `restic_at`. The `trap` that removes `/work/treasury.dump` removes it too. It is written to standard error when restic has ended, whatever its status.
- Status 0 goes on as today. Status 3 with `only_vanished` true writes `backup to $place: made, but files were removed while it ran` to standard error and goes on as for 0. Every other case is `fail 'restic could not finish'`.
- A second run of the backup, a notice on the page and the collecting of `.new` files are not in this issue.
- A file that really vanishes is not tested: it is a matter of chance.
- The repository is public: invented names only.
- `docs/circuit/` already has its lines for this issue; nobody edits it.
- Spec check: 0 mismatches the code settles, 0 decisions, at 7b82f38

---

### Task 1: The decision, the script, its tests and the guide

**Files:**
- Modify: `ops/backup/lib.sh`
- Modify: `ops/backup/run.sh`
- Modify: `docs/operations.md`
- Test: `ops/test.sh`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `only_vanished <file>` in `ops/backup/lib.sh`.

`ops/test.sh` tests **the commit the checkout is at**, not the working tree, for everything after its part "making the checkout". So commit before each run that must reach that part. A whole run takes about 12 minutes and needs Docker: start it in the background, with its output in a file outside the repository, and never run two at once. It removes its own containers at its end; do not kill it with SIGKILL.

- [ ] **Step 1: Write the failing test of the function**

In `ops/test.sh`, directly after the closing `)` of the part `now_doing 'when a backup is due'` and an empty line:

```bash
now_doing 'what restic says when files were removed while it ran'
(
  . "$ops/backup/lib.sh"
  # excused <line>...: whether a backup counts for which restic wrote these lines; prints yes or no
  excused() {
    printf '%s\n' "$@" >"$tmp/restic.err"
    if only_vanished "$tmp/restic.err"; then echo yes; else echo no; fi
  }
  opened='error: open /data/files/invented-1: no such file or directory'
  listed='error: incomplete metadata for /data/files/invented-2: xattr.list /data/files/invented-2: no such file or directory'
  denied='error: open /data/files/invented-3: permission denied'
  warning='Warning: at least one source file could not be read'
  same "$(excused "$opened" "$warning")" yes 'a file that was gone when it was opened'
  same "$(excused "$listed" "$warning")" yes 'a file that was gone when its attributes were read'
  same "$(excused "$opened" "$listed" "$warning")" yes 'two files that were gone'
  same "$(excused "$opened" "$denied" "$warning")" no 'a file that was gone beside one that may not be read'
  same "$(excused "$denied" "$warning")" no 'a file that may not be read'
  same "$(excused "$opened" '/work/treasury.dump does not exist, skipping' "$warning")" no 'a file that was gone beside a missing database'
  same "$(excused "$warning")" no 'the warning alone'
  : >"$tmp/restic.err"
  ! only_vanished "$tmp/restic.err" || fail 'a backup counts for which restic wrote nothing'
)
```

- [ ] **Step 2: Run it to see it fail**

Run: `bash ops/test.sh`
Expected: after a few seconds, `only_vanished: command not found` and `test: a file that was gone when it was opened: expected "yes", found "no"`, then `test: FAILED while: what restic says when files were removed while it ran`.

- [ ] **Step 3: Write the function**

In `ops/backup/lib.sh`, after `restic_at` and before the comment of `take_turn`:

```bash
# only_vanished <file>: restic's standard error in it tells of files that were gone when restic opened them, and of nothing else
only_vanished() {
  local gone='^error: .* /data/files/[^ ]+: no such file or directory$'
  local warning='^Warning: at least one source file could not be read$'
  grep --quiet --extended-regexp "$gone" "$1" && ! grep --quiet --invert-match --extended-regexp "$gone|$warning" "$1"
}
```

- [ ] **Step 4: Write the failing test of the script**

In `ops/test.sh`, directly after the line `same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'` and an empty line:

```bash
now_doing 'a backup while files are removed'
# Stands in front of restic. It makes the backup, then says that one file could not be read, for the reason in $REASON.
# Not with compose, which reads no input.
bash ops/compose.sh exec -T backup bash -c 'mkdir /tmp/stand-in && cat >/tmp/stand-in/restic && chmod +x /tmp/stand-in/restic' <<'EOT'
#!/usr/bin/env bash
/usr/local/bin/restic "$@" || exit
[[ " $* " == *' backup '* ]] || exit 0
echo "error: open /data/files/invented-1: $REASON" >&2
echo 'Warning: at least one source file could not be read' >&2
exit 3
EOT
# backup_beside <reason> <place>: a backup with the stand-in
backup_beside() {
  bash ops/compose.sh exec -T --env "REASON=$1" backup bash -c 'PATH=/tmp/stand-in:$PATH exec bash run.sh "$1"' - "$2"
}
last_time() { compose exec -T backup cat "/data/backup-state/$1.ok"; }
for place in home cloud; do
  count=$(snapshots "$place" | wc -l)
  compose exec -T backup rm "/data/backup-state/$place.ok"
  expect 0 'made, but files were removed while it ran' '' backup_beside 'no such file or directory' "$place"
  same "$(snapshots "$place" | wc -l)" "$((count + 1))" "the backups at $place"
  before=$(last_time "$place")
  expect 1 'restic could not finish' '' backup_beside 'permission denied' "$place"
  same "$(last_time "$place")" "$before" "the time of the last good backup at $place"
done
compose exec -T backup rm -r /tmp/stand-in
same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'
```

- [ ] **Step 5: Commit, and run it to see it fail**

```bash
git add ops/backup/lib.sh ops/test.sh
git commit -m "test: files that are removed while a backup runs (#35)"
```

Run in the background: `bash ops/test.sh`
Expected: the part of Step 1 passes; after some minutes `test: FAILED while: a backup while files are removed`, because `run.sh home` ended with 1 and said `restic could not finish`.

- [ ] **Step 6: Change the script**

In `ops/backup/run.sh` replace

```bash
trap 'rm -f /work/treasury.dump' EXIT
```

with

```bash
trap 'rm -f /work/treasury.dump /work/restic.err' EXIT
```

and replace

```bash
restic_at "$place" backup --host treasury /work/treasury.dump /data/files || fail 'restic could not finish'
```

with

```bash
code=0
restic_at "$place" backup --host treasury /work/treasury.dump /data/files 2>/work/restic.err || code=$?
cat /work/restic.err >&2
# With 3 there is a backup, but something could not be read. Only a file that the app removed meanwhile may be missing.
if [ "$code" -eq 3 ] && only_vanished /work/restic.err; then
  echo "backup to $place: made, but files were removed while it ran" >&2
elif [ "$code" -ne 0 ]; then
  fail 'restic could not finish'
fi
```

- [ ] **Step 7: Add the sentence to the guide**

In `docs/operations.md`, under "When the page says that backups are not working", step 1 becomes:

```markdown
1. `ops/compose.sh logs --since 48h backup` names the place, `home` or `cloud`, and the reason. A line "made, but files
   were removed while it ran" is no fault; that backup is good.
```

- [ ] **Step 8: Commit, and run the whole test**

```bash
git add ops/backup/run.sh docs/operations.md
git commit -m "fix: a file removed while the backup runs does not fail it (#35)"
```

Run in the background: `bash ops/test.sh`
Expected: it ends with 0 and its last line is `test: everything works`.

`npm run check` is not run here: one full check runs at a time, and the pit lane runs it on the final commit.

End every commit message with your own attribution line, if your session gives you one. `git status --porcelain` prints nothing at the end.

## Sweep

What review #1 found and amendment 1 of the spec takes in. Both are missing tests; the scripts are right and do not change.

### Task 2: Two cases the tests let through

**Files:**
- Test: `ops/test.sh`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `only_vanished <file>` in `ops/backup/lib.sh` and the stand-in for restic in `ops/test.sh`, from Task 1.
- Produces: nothing that another task uses.

Both tests cover code that is right already, so each is seen to fail against a broken copy of the script. `ops/test.sh` tests **the commit the checkout is at**, so the broken copies are commits in a clone of their own under a temporary folder outside this repository, never on this branch. A whole run takes about 12 minutes and needs Docker: start it in the background, never two at once, and do not kill it with SIGKILL.

- [ ] **Step 1: Write the two tests**

In `ops/test.sh`, in the part "what restic says when files were removed while it ran", directly before the line that starts with `same "$(excused "$warning")" no`:

```bash
  same "$(excused 'error: open /work/treasury.dump: no such file or directory' "$warning")" no 'a database that was gone'
```

In the part "a backup while files are removed", the stand-in and `backup_beside` become (the comment's second sentence changes, the last line of the stand-in, and the function):

```bash
# Stands in front of restic. It makes the backup, then says that one file could not be read, for the reason in $REASON, and
# ends with $STATUS.
# Not with compose, which reads no input.
bash ops/compose.sh exec -T backup bash -c 'mkdir /tmp/stand-in && cat >/tmp/stand-in/restic && chmod +x /tmp/stand-in/restic' <<'EOT'
#!/usr/bin/env bash
/usr/local/bin/restic "$@" || exit
[[ " $* " == *' backup '* ]] || exit 0
echo "error: open /data/files/invented-1: $REASON" >&2
echo 'Warning: at least one source file could not be read' >&2
exit "$STATUS"
EOT
# backup_beside <reason> <place> [<status>]: a backup with the stand-in, which ends with 3 when no status is given
backup_beside() {
  bash ops/compose.sh exec -T --env "REASON=$1" --env "STATUS=${3:-3}" backup \
    bash -c 'PATH=/tmp/stand-in:$PATH exec bash run.sh "$1"' - "$2"
}
```

and in its loop, directly after the line `expect 1 'restic could not finish' '' backup_beside 'permission denied' "$place"`:

```bash
  expect 1 'restic could not finish' '' backup_beside 'no such file or directory' "$place" 1
```

The line after it, which compares the time of the last good backup, stays last in the loop and so covers both.

- [ ] **Step 2: Commit**

```bash
git add ops/test.sh
git commit -m "test: a vanished file excuses neither another status nor another path (#35)"
```

- [ ] **Step 3: See the case of the other path fail**

```bash
broken=$(mktemp -d); echo "$broken" # a new shell needs it again
git clone --quiet . "$broken/checkout"
sed --in-place "s|local gone=.*|local gone='^error: .* [^ ]+: no such file or directory\$'|" "$broken/checkout/ops/backup/lib.sh"
git -C "$broken/checkout" diff
bash "$broken/checkout/ops/test.sh"
```

Expected: `git diff` shows the pattern without `/data/files/`; after a few seconds `test: a database that was gone: expected "no", found "yes"`.

- [ ] **Step 4: See the case of the other status fail**

```bash
git -C "$broken/checkout" checkout --quiet -- ops/backup/lib.sh
sed --in-place 's/if \[ "$code" -eq 3 \] && only_vanished/if only_vanished/' "$broken/checkout/ops/backup/run.sh"
git -C "$broken/checkout" diff
git -C "$broken/checkout" -c user.name=test -c user.email=test@example.com commit --quiet --all --message 'broken on purpose'
```

Then run `bash "$broken/checkout/ops/test.sh"` in the background.
Expected: `git diff` shows `if only_vanished /work/restic.err; then`; after some minutes `backup_beside no such file or directory home 1 ended with 0; expected 1 and the text: restic could not finish`. Then `rm -rf "$broken"`.

- [ ] **Step 5: Run the whole test on this branch**

Run in the background: `bash ops/test.sh`
Expected: it ends with 0 and its last line is `test: everything works`. `git status --porcelain` prints nothing.

End the commit message with your own attribution line, if your session gives you one.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one task: the function, the script that asks it, and the test that covers both share `ops/test.sh` |
| 2 | 2 | the sweep: one task, one file |
