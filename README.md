<p align="center"><img src="https://raw.githubusercontent.com/webship/phorge-steps/2.0.x/assets/logo.png" alt="Phorge logo" width="113"></p>

# phorge-steps

[![Test](https://github.com/webship/phorge-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/phorge-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/phorge-steps) · [GitHub](https://github.com/webship/phorge-steps) · [Issues](https://github.com/webship/phorge-steps/issues) · [Releases](https://github.com/webship/phorge-steps/releases) · [Docs](https://webship.co/docs/webship-js/2.0.x/phorge-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing Phorge, the open-source software development platform, with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. The pack covers what a task goes through:

- **logging in and out**: an account of the users registry by its handle, the site's login form, a refused login, who
  the session is, logging out from the account menu;
- **a new task** made with the Create Task form, in a project;
- **one task** on its own page: a comment, an assignee, a priority, a subscription, a project tag, a column of the
  project's workboard, its status from open to resolved and back, and who made it, each through the page's own
  controls (the comment form's actions);
- **the lists**: the task application's queries (Assigned, Authored, Subscribed, Open Tasks, All Tasks), its search,
  and a project's workboard with its columns, its open tasks or all of them;
- **what an account outside the project may not do**: a reader sees a task of the project but may not edit it, change
  its status or move it on the workboard; someone outside the project is refused the task only its members see, and
  no list shows it to them.

The steps make their test content through the site's own Conduit API, as a managing account (a member of the project)
logged in with its username and password, apart from the browser. Phorge destroys nothing through its web pages or its
API: a task a scenario makes is put away after it (closed as Invalid and renamed "Webship test (put away) …"), so its
title is free for the next run and no list of open tasks keeps it; the site's tidy destroys them for good.

No step phrase names the platform: a scenario reads `When I move the task to the column "In Progress"` and
`Then the task should have the status "Resolved"`.

CI builds a real Phorge site with [DDEV](https://ddev.com) on the runner (Phorge's code at pinned commits, checked, on
DDEV's php stack and the project's own MariaDB, its storage made by its own `bin/storage upgrade`, its daemons running,
its core only, the accounts of the suite, the sample content), runs the whole suite against it twice on every push and
pull request, checks after each run that no task it made is left open and that the site's tidy takes the site back to
what it held, then runs the assertions that must fail; see [The test site](#the-test-site) and
[`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Every feature starts by logging in: an account of the users registry, by its handle.

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "member" user` | Logs in as an account of the users registry, by its handle. The first time in a run through the login form, then its session is put back |
| `When I log in with the "member" user` | Fills and submits the login form (the username, the password, Log In) and waits until the session is the account's |
| `When I log in as "member" with the password "wrong"` | Fills and submits the form with a username and a password as typed, and asserts nothing: for scenarios about the login itself |
| `Given I am not logged in` | The browser forgets its session |
| `When I log out` | Logs out from the account menu (the account's picture, top right): Log Out, then Log Out in the dialog that asks whether to, and waits until the session is gone |
| `Then I should be logged in as "Member Test"` | The session is the account's: its real name or its username |
| `Then I should not be logged in` | The site answers no account for the browser's cookies |
| `Then the login should be refused with "Username or password are incorrect."` | The login form came back with the site's error, and no session |

```gherkin
Scenario: An account logs in and out
  Given I am not logged in
  When I log in with the "member" user
  Then I should be logged in as "Member Test"
  When I log out
  Then I should not be logged in
```

The site keeps a session in its cookies: the steps ask the site's Conduit API (`user.whoami`) who the session is, with
the browser's own cookies, and put an account's session back (its cookies) after its first login.

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, curl, python3, Node.js 24 or later with npm, and about
1 GB of free memory for Apache, PHP, Phorge's daemons and MariaDB. Phorge runs in DDEV's containers.

**1. The site.** The pack's own build script (the one CI runs) makes the site in a DDEV project: Phorge 2026.27 with
its stable fixes (the commits of phorge and arcanist it pins, fetched from github.com/phorgeit and checked), on DDEV's
php stack (Apache and PHP 8.3) and MariaDB 11.4, its daemons as the project's task, the username and password provider
(sign-up off), an administrator of this site, the four accounts of [Test users](#test-users), and the sample content
(see [The test site](#the-test-site)). It takes two or three minutes.

```bash
git clone https://github.com/webship/phorge-steps.git
SITE_DIR="$PWD/phorge-site" phorge-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://phorgesteps.ddev.site`. In the [Webship Workspace](https://github.com/webship/workspace),
its Phorge plugin builds the same site in a sites folder, and wires this pack into the testing setup of the site:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-phorge
bash core/scripts/plugins.sh --activate phorge --with-needs
bash core/scripts/plugins.sh --install phorge --with-needs
bash dev/cmd-phorge-project.sh phsite --install --add-users --sample-content
bash dev/cmd-tools-testing.sh phsite --run
```

**2. A test project.**

```bash
mkdir phorge-tests && cd phorge-tests
npm init -y
npm install --save-dev webship-js @webship-js/phorge-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/phorge-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  launchUrl: process.env.LAUNCH_URL || 'https://phorgesteps.ddev.site',
  // The account that makes and puts away test content through the site's Conduit API: a member of the projects used.
  manager: process.env.MANAGER || 'owner',
  // The project a step works in when it names none (its name).
  project: process.env.PROJECT || 'Webship site',
  // The site logs in with the username, and the name is the account's real name.
  users: {
    owner: { username: process.env.PHORGE_OWNER_USER || 'owner', password: process.env.PHORGE_OWNER_PASSWORD, name: 'Owner Test' },
    member: { username: process.env.PHORGE_MEMBER_USER || 'member', password: process.env.PHORGE_MEMBER_PASSWORD, name: 'Member Test' },
    reader: { username: process.env.PHORGE_READER_USER || 'reader', password: process.env.PHORGE_READER_PASSWORD, name: 'Reader Test' },
    stranger: { username: process.env.PHORGE_STRANGER_USER || 'stranger', password: process.env.PHORGE_STRANGER_PASSWORD, name: 'Stranger Test' },
  },
  // … webship-js's own parameters (minWaitTime, screenshot, javascript …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. Run.**

```bash
npx cucumber-js                                   # every feature
npx cucumber-js tests/features/tasks.feature      # one feature
CUCUMBER_TAGS=@lists npx cucumber-js              # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/phorge-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-phorge`](https://webship.co/docs/webship-workspace/1.0.x/plugins/phorge) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-phorge#install).

## Steps

### Test content

| Step | What it does |
| --- | --- |
| `Given there is a task "Webship test …" in the project "Webship site"` | Makes it through the site's Conduit API as the managing account, in the project, when there is none. It is put away after the scenario |
| `Given there is no task "Webship test …" in the project "Webship site"` | Puts away any of the title (closed as Invalid, renamed "Webship test (put away) …") |
| `When I create the task "Webship test …" in the project "Webship site"` | Through the Create Task form, with the project's tag: the title and a description, then Create New Task. Its page opens, and it is put away after the scenario |

### One task

A task opens on its own page (`/T<number>`). A change is an action of the page's comment form ("Add Action...":
Change Status, Change Priority, Assign / Claim, Change Project Tags, Move on Workboard), sent with "Set Sail for
Adventure"; the page opens again after it. The steps read what they changed back from the site's Conduit API, and
from the page.

| Step | What it does |
| --- | --- |
| `When I open the task "…"` | Opens it by its title, or by its number ("T1"), in the scenario's project |
| `When I add the comment "…" to the task` | The comment form's text, then Set Sail for Adventure |
| `Then the task should show the comment "…"` (`… by "member"`) | Its timeline shows the comment, written by that account when one is named (its username or real name) |
| `When I change the status of the task to "Resolved"` | Change Status: Open, Resolved, Wontfix, Invalid or Spite on a site with Phorge's own statuses. An action that changes nothing fails with what the site says |
| `Then the task should have the status "Resolved"` | In the site's Conduit API, and in the page's header: "Open, …" for an open task, "Closed, Resolved" for a closed one |
| `When I change the priority of the task to "High"` | Change Priority: Unbreak Now!, Needs Triage, High, Normal, Low or Wishlist |
| `Then the task should have the priority "High"` | In the site's Conduit API, and in the header of an open task ("Open, High") |
| `When I assign the task to "member"` | Assign / Claim: an account by its username, as the site suggests it |
| `Then the task should be assigned to "member"` | Its assignee, by username or real name, and the page's "Assigned To" |
| `When I add the tag "Documentation" to the task` | Change Project Tags: a project the site has, by its name |
| `Then the task should have the tag "Documentation"` | Its project tags, and the page's "Project Tags" |
| `When I move the task to the column "In Progress"` | Move on Workboard: a column of its project's workboard |
| `Then the task should be in the column "In Progress"` | The column on its project's workboard, and the page's "Webship site (In Progress)" |
| `When I subscribe to the task` | The side's Subscribe (nothing is done for an account subscribed already) |
| `Then the task should be subscribed by "member"` | Its subscribers, by username or real name, and the page's "Subscribers" |
| `Then the task should be authored by "member"` | Who made it, by username or real name, and the page's "Authored By" |

### The lists

| Step | What it does |
| --- | --- |
| `When I open the task list "Assigned"` | A query of the task application, from its menu: Assigned, Authored, Subscribed, Open Tasks, All Tasks |
| `When I search the tasks for "greting"` | The task application's search form (its Query field), then Search: the words of the tasks' titles and descriptions, as the site's search index has them |
| `Then the task list should show "…"` / `should not show "…"` | A task of the title is (not) in the list on the page |
| `When I open the workboard of the project "Webship site"` (`… with its closed tasks`) | The project's workboard: its open tasks, or all of them (its "All Tasks") |
| `Then the column "In Progress" should list "…"` / `should not list "…"` | A column of the open workboard has (not) the task's card |

### What an account may not do

| Step | What it does |
| --- | --- |
| `Then I should not be able to edit the task` / `should be able to` | The side's Edit Task is greyed out (or not) |
| `Then I should not be able to change the status of the task` / `should be able to` | The comment form's actions have no Change Status (or have it) |
| `Then I should not be able to assign the task` / `should be able to` | No Assign / Claim (or it is there) |
| `Then I should not be able to move the task on the workboard` / `should be able to` | No Move on Workboard (or it is there) |
| `Then I should be refused the task "…"` | Its page answers "You Shall Not Pass": "You do not have permission to view this object." (`@js-off`) |

Every step carries five example phrasings in its JSDoc, and `npm run test:examples` checks that each one matches its
own step only.

## Rules of a suite

- Log in by a handle of the users registry; never write a password into a feature.
- Never create or delete an account in a suite: accounts are configuration, made by the build of the site.
- Change only what the scenario made: a comment, an assignee, a priority, a status, a tag, a column and a subscription
  go on a task of `Given there is a task "…"` or `When I create the task "…"`, which is put away after the scenario.
- Name test content "Webship test …", and tag with a project the site has: a project a test makes outlives the task.
  The put-away tasks stay on the site, closed, until its tidy destroys them with Phorge's own destruction: the
  Workspace's `cmd-tools-phorge-cli.sh <site> --tidy`, or the build script's `TIDY_ONLY=1`.
- A page an account may not see makes the browser log the refused page: give those scenarios `@js-off`.
- The search reads the site's search index, which Phorge's daemons write a moment after a task is made or changed:
  search for a task that was there before the run, or keep the daemons running.

## Users and roles

The accounts this suite signs in as, each with a real role of Phorge (the build makes them with its own tools).

| User | Role in Phorge | What they can do |
| --- | --- | --- |
| `owner` | project member (managing) | Edits project and tasks |
| `member` | project member | Edits tasks |
| `reader` | user (not member) | Reads public tasks |
| `stranger` | user (not member) | Refused members-only task |

Roles as Phorge documents them: https://we.phorge.it/book/phorge/article/projects/

## Test users

The accounts the features log in as, each with the password `dD.123123ddd`. Phorge has no roles beyond its
administrators: what an account may do comes from the policies of the project and its tasks.

| Handle | Username | Real name | Its place |
| --- | --- | --- | --- |
| `owner` | `owner` | Owner Test | A member of Webship site: the managing account |
| `member` | `member` | Member Test | A member of Webship site: edits its tasks |
| `reader` | `reader` | Reader Test | Not in the project: sees its tasks, edits none |
| `stranger` | `stranger` | Stranger Test | Not in the project: refused the task only its members see |

Their addresses are `@example.com`. The build makes them with Phorge's own code, in the web container: the passwords
come on the script's input, never on a command line, and Phorge hashes them as its own forms do.

## The test site

`.github/scripts/build-ddev-site.sh` builds it, and `COUNTS_ONLY=1` makes it print what the site holds (tasks, open
tasks, comments, projects, columns, accounts): CI checks after each run that the open tasks are as many as before, has
the tidy (`TIDY_ONLY=1`) destroy the tasks the run put away, and compares the counts with the built ones. Phorge's
code comes from its own repositories at the commits the script pins (a shallow fetch of each, with retries, then
checked); Phorge has no release tarball. Its storage is a database per application (about sixty), which it makes as
the project's MariaDB root. Its daemons (phd: its task queue, its triggers, its search index) run beside the web server
as the project's task, and CI checks that they run.

The sample content, in the project Webship site (its workboard: Backlog, In Progress, Done), seen by every account and
edited by the project's members:

- "The greeting script says Helo instead of Hello" (T1): by the owner, high, assigned to the member, subscribed by both,
  in In Progress, with the owner's comment;
- "The usage line spells greeting as greting" (T2): by the member, normal, nobody's, tagged Documentation, in Backlog;
- "The greeting script ends without a newline" (T3): by the owner, low, assigned to the owner, resolved, in Done, with
  the member's comment;
- "The release checklist of the greeting" (T4): by the owner, in Backlog, seen only by the project's members.

The features read the sample content and never change it. The site script (`site/phorge-site.php`) and the daemons'
task (`site/phorge-phd.sh`) are the ones of the Webship Workspace's Phorge plugin: the script runs in the web
container, on Phorge's own classes (its editors of accounts, projects and tasks, and its destruction).

The site runs Phorge's core only: the pack has no step for an extension.

## The assertions that must fail

`tests/must-fail/` holds scenarios that assert something that is not true on the test site; `npm run test:must-fail`
runs them and checks that each fails at its last step with the message its description announces, and a hint. A step
that cannot fail proves nothing.

## Logo

The logo is Phorge's own, the picture of its organisation on GitHub (github.com/phorgeit), unmodified. The name and the
mark are Phorge's. It names the platform the pack tests.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT (see `LICENSE`). Phorge itself is Apache-2.0: the pack drives a running site and carries none of its code.
