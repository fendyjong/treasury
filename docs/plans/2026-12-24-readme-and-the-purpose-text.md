# README and the purpose text: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A README that says what treasury is, in the same purpose text as the circuit.

**Architecture:** One new text file, `README.md`, at the root. The circuit's purpose text is already on the branch.

**Tech Stack:** Markdown, checked by Prettier.

**Spec:** https://github.com/fendyjong/treasury/issues/10#issuecomment-8002085597 (version 3)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 0949918
- `README.md` has exactly four sections in this order: `# Treasury`, `## Parts`, `## Where the data lives`, `## Development`. Every sentence is the spec's, character for character.
- The purpose paragraph and the data paragraph are each on one line, without a quote mark.
- The README presents the repository as treasury: `git grep -n -i 'template\|starter\|boilerplate' -- README.md` prints nothing.
- No licence section, badges, screenshots, install guide or translation. It claims nothing as working.
- The repository is public: invented examples only, never real names, figures or documents.
- The files under `docs/circuit/` are not edited.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the only task |

---

### Task 1: The README

**Files:**
- Create: `README.md`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `README.md`; nothing else reads it.

There is no test file: the README is text, and the check in Step 1 is the spec's acceptance list as commands.
The machine is under heavy load: give every command a timeout of ten minutes, run one at a time, and do not run
`npm run check`, which runs later on the finished branch.

- [ ] **Step 1: Run the check and see it fail**

```bash
python3 - <<'EOF'
import os, re
text = open('README.md').read() if os.path.exists('README.md') else ''
headings = re.findall(r'^#+ .*$', text, re.M)
assert headings == ['# Treasury', '## Parts', '## Where the data lives', '## Development'], f'sections: {headings}'
purpose = text.split('\n')[2]
circuit = open('docs/circuit/circuit.md').read().split('## What this project is')[1].split('## Vocabulary')[0]
assert ' '.join(circuit.split()) == purpose + ' (ruled 2026-12-23, #1)', 'the purpose text differs from the circuit'
assert len(re.findall(r'^- \*\*', text, re.M)) == 10, 'the list of parts is not ten lines'
assert not re.search('template|starter|boilerplate', text, re.I), 'a forbidden word'
assert '](docs/development.md)' in text and os.path.exists('docs/development.md'), 'the link to the notes'
print('README: ok')
EOF
```

Expected: FAIL with `AssertionError: sections: []`

- [ ] **Step 2: Write `README.md`**

Its full content is this block. Copy it with a small script from this brief, not by retyping.

```markdown
# Treasury

Treasury is an accounting system for households: each household keeps separate books for each taxpayer, scans of its owned assets, and the figures for monthly and yearly tax reports under its own country's tax law. Each cash and bank account belongs to one person, who can keep it private or give another user access to do its bookkeeping. Members of a household can later start households of their own in the same system.

## Parts

- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. Adding a user or switching one off needs the approval of related people; nobody is in charge of everyone.
- **Access**: nobody sees another person's records unless that access was given, action by action.
- **Books**: a chart of accounts, one journal form, and the balance sheet, profit and loss and cash-flow reports, per taxpayer, with a combined view for the household.
- **Files**: documents photographed or uploaded and kept with the records they belong to.
- **Assets**: what a household owns, its documents and payments, and the yearly asset list.
- **Documents**: the personal documents of members and the documents of a household.
- **Tax reports**: the figures for the monthly and yearly reports, by country.
- **Import**: brings in the books kept in an older accounting program.
- **Handing down**: what a household holds can pass to another household, with its history.
- **Assistant**: an AI agent that helps to find and enter records.

Treasury is being built part by part; the [issues](../../issues) show what is done and what is next.

## Where the data lives

Everything is stored on a server at home, and treasury is reached on a private network only, never from the internet. There is one exception: when a user asks the assistant something, what that request needs is sent to an outside AI service. This repository holds code and invented examples only, never real names, figures or documents.

## Development

How to start, the checks and the conventions are in [docs/development.md](docs/development.md).
```

- [ ] **Step 3: Run the check of Step 1 again**

Expected: `README: ok`

- [ ] **Step 4: Check the format**

```bash
npm ci
npx prettier --check README.md
```

Expected: `All matched files use Prettier code style!`

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: the README (#10)"
git grep -c Treasury -- README.md
git grep -n -i 'template\|starter\|boilerplate' -- README.md
git status --porcelain
```

Expected: the first `git grep` prints `README.md:` and a count; the second prints nothing; `git status` prints nothing.
