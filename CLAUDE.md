<!-- pitcall-begin -->
## pitcall

This project is worked with the pitcall plugin. Its settings are in `.pitcall/config.json`.

- **Before any change to behaviour**, use the skill `pitcall:brainstorming`. It decides how much
  process the change needs and ends with your human partner's approval.
- **Before a spec is approved**, run `/pitcall:spec-review <issue>`.
- **An approved spec** is built with the skill `pitcall:race`: plan, laps, reviews, pit lane,
  merge, clean-up.
- **Work is tracked as GitHub issues.** Claim an issue before working on it and file every
  follow-up as an issue; those two skills say when and with which command.
- **A team of sessions** starts with `/pitcall:director`, `/pitcall:brainstormer` and
  `/pitcall:racer`.

`/pitcall:setup` wrote this block and `/pitcall:setup --force` rewrites it. Text outside the
markers is yours.
<!-- pitcall-end -->
