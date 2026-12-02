# Novahiz improvement plan — 2026-12-02

## Context

This plan is based on concrete failures observed while deploying the Opticveer backend and building the MariaDB migration skills: false deployment successes, hidden email failures, a scheduler whose own lock had a race, and a repeated need to load several skills together.

## Recommendations

1. **Deployment verification must be a gate step, not a good habit.** Every host skill must declare a DONE WHEN command that checks the served artefact, not only the build. Evidence: `python3 -m zipfile -e` was needed after a cPanel extraction reported success without overwriting files; `curl` verified the final route.
2. **Separate scope before writing a skill.** The `SKILL-SCOPE.md` policy now separates technology, host and migration concerns. Evidence: the first version of `novahiz-o2switch-node-backend` mixed O2switch details into a Node backend skill.
3. **Every notification path must prove delivery.** An `email.received` flag is not proof. The Resend dashboard showing `Delivered`, and a real OTP read from Gmail, are proof. Add a reusable notification-probe script to the verification catalogue.
4. **Scheduler correctness needs adversarial tests.** The `email_otps` lock race in clepsydre lost two tasks out of 230 before a counter-proof exposed it. Every concurrency control must have a test that fails when the control is removed.
5. **Doctor should check configuration reality.** The `Desktop agent policy` check reads the actual command and flags `--headless`. Extend this pattern to `Site URL`, SMTP and redirect URLs for hosted backends.
6. **Gate rules must be generated from the catalogue, not duplicated by hand.** R36–R40 were added manually in this session. A future release should generate them from category `defaultSkills`.
7. **External provider tokens expire silently.** The Supabase CLI account switched to another project while the browser was on the right one. Any automation that uses both must verify `projects list` before a write and stop on mismatch.
8. **Secrets must never enter logs.** The cPanel password was found in three session transcripts. `novahiz secrets scan` should run automatically before `novahiz report` and after any browser automation that handles a login form.
9. **Brand assets should be versioned.** The Opticveer official logo and favicon were supplied during the session. Store them in the repository and in the skills that generate email templates, so replacements cannot silently drift.
10. **A migration is not done at build time.** The migration plan must require production parity checks, dual-run results and a tested rollback before cutover.

## Priority

P0: items 1, 3, 4, 8.
P1: items 2, 5, 6, 7, 10.
P2: item 9.
