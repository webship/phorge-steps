'use strict';

// One task: made or looked up, opened on its own page (/T<number>), and what a person does with it there: a comment,
// a status, a priority, an assignee, a project tag, a column of the project's workboard, a subscription; and what the
// page and the site's Conduit API then say about it.
//
// The task's page shows its title, its status and priority in the header ("Open, Normal", "Closed, Resolved"), its
// people and project tags at the side (Assigned To, Authored By, Project Tags with the workboard's column, Subscribers),
// and its timeline with the comment form below. A change is an action of the comment form ("Add Action...": Change
// Status, Change Priority, Assign / Claim, Change Project Tags, Move on Workboard), sent with "Set Sail for
// Adventure". The test content a scenario makes ("Webship test …") is put away after it, as the managing account.

const { Given, When, Then } = require('@cucumber/cucumber');
const { friendly } = require('webship-js/tests/step-definitions/webship');
const h = require('./phorge-helpers');

/** The people of a list of PHIDs, as the names a step reads: "member (Member Test)". */
function named(people, phids) {
  return phids.map((p) => people.get(p)).filter(Boolean).map((p) => `${p.username} (${p.name})`);
}

/**
 * There is a task with this title in the project (the default one when none is named): one is made, as the managing
 * account, when there is none; one the scenario made is put away after it.
 *
 * Example #1: Given there is a task "Webship test work" in the project "Webship site"
 * Example #2: Given there is a task "Webship test close"
 * Example #3: And there is a task "Webship test board" in the project "Webship site"
 * Example #4: And there is a task "Webship test tag"
 * Example #5: Given there is a task "Webship test comment" in the project "Webship site"
 */
Given(/^there is a task "([^"]*)"(?: in the project "([^"]*)")?$/, async function (title, projectName) {
  const project = await h.findProject(this, projectName);
  const found = await h.findTasks(this, project, title);
  const task = found.length ? { ...found[0], project } : await h.makeTask(this, project, title);
  this.phorge = this.phorge || {};
  this.phorge.lastTask = task;
  this.phorge.project = project.name;
});

/**
 * There is no task with this title in the project: one that is there is put away, as the managing account (closed as
 * Invalid and renamed "Webship test (put away) …", since Phorge destroys nothing through its API).
 *
 * Example #1: Given there is no task "Webship test create" in the project "Webship site"
 * Example #2: Given there is no task "Webship test create"
 * Example #3: And there is no task "Webship test create" in the project "Webship site"
 * Example #4: And there is no task "Webship test new"
 * Example #5: Given there is no task "Webship test made" in the project "Webship site"
 */
Given(/^there is no task "([^"]*)"(?: in the project "([^"]*)")?$/, async function (title, projectName) {
  const project = await h.findProject(this, projectName);
  for (const t of await h.findTasks(this, project, title)) await h.putAway(this, t.id, String(t.fields.name));
});

/**
 * Create a task with the site's Create Task form, in a project (the default one when none is named): its title and a
 * description. The task is put away after the scenario; its page opens.
 *
 * Example #1: When I create the task "Webship test create"
 * Example #2: When create the task "Webship test create" in the project "Webship site"
 * Example #3: And I create the task "Webship test new"
 * Example #4: And create the task "Webship test new" in the project "Webship site"
 * Example #5: When we create the task "Webship test made"
 */
When(/^(I |we )*create the task "([^"]*)"(?: in the project "([^"]*)")?$/, async function (_who, title, projectName) {
  const project = await h.findProject(this, projectName);
  const page = this.page;
  await h.open(this, `/maniphest/task/edit/form/default/?projects=${encodeURIComponent(project.phid)}`);
  const form = page.locator('form').filter({ has: page.locator('input[name="title"]') }).first();
  await h.actOrExplain('create the task', title, async () => {
    await form.locator('input[name="title"]').fill(title, { timeout: h.budget(this) });
    await form.locator('textarea[name="description"]').fill(`${title}: made by a test scenario.`);
    await form.locator('button[type="submit"]').filter({ hasText: /Create New Task/i }).first().click();
    await page.waitForURL(/\/T\d+(#.*)?$/, { timeout: h.budget(this) * 2 });
  }, 'The Create Task form takes a title and a description, and the project tag of the project; the account must be able to make tasks.');
  const id = /\/T(\d+)/.exec(page.url())[1];
  h.remember(this, id, title);
  await h.openTask(this, { id, fields: { name: title }, project });
});

/**
 * Open a task on its own page by its title (or its number: "T1"), in the scenario's project (else the default one).
 *
 * Example #1: When I open the task "Webship test work"
 * Example #2: When open the task "The greeting script says Helo instead of Hello"
 * Example #3: And I open the task "T2"
 * Example #4: And open the task "Webship test close"
 * Example #5: When we open the task "The usage line spells greeting as greting"
 */
When(/^(I |we )*open the task "([^"]*)"$/, async function (_who, which) {
  const last = this.phorge && this.phorge.lastTask;
  const task = last && h.exactly(which).test(String(last.fields && last.fields.name)) ? last : await h.taskNamed(this, which);
  await h.openTask(this, task);
});

/**
 * Add a comment to the open task with its comment form ("Set Sail for Adventure").
 *
 * Example #1: When I add the comment "Checked on the test site" to the task
 * Example #2: When add the comment "Seen again today" to the task
 * Example #3: And I add the comment "Checked on the test site" to the task
 * Example #4: And add the comment "Works for me" to the task
 * Example #5: When we add the comment "Checked on the test site" to the task
 */
When(/^(I |we )*add the comment "([^"]*)" to the task$/, async function (_who, text) {
  await h.actOrExplain('write the comment', text, async () => {
    await h.commentForm(this).locator('textarea[name="comment"]').fill(text, { timeout: h.budget(this) });
  }, 'The comment form is below the task\'s timeline; an account that may see a task may comment on it.');
  await h.submitComment(this);
});

/**
 * Change the status of the open task: the comment form's "Change Status" (Open, Resolved, Wontfix, Invalid, Spite on a
 * site with Phorge's own statuses).
 *
 * Example #1: When I change the status of the task to "Resolved"
 * Example #2: When change the status of the task to "Open"
 * Example #3: And I change the status of the task to "Wontfix"
 * Example #4: And change the status of the task to "Invalid"
 * Example #5: When we change the status of the task to "Resolved"
 */
When(/^(I |we )*change the status of the task to "([^"]*)"$/, async function (_who, status) {
  const row = await h.addAction(this, 'Change Status');
  await h.chooseOption(this, row.locator('select').first(), status, 'status');
  await h.submitComment(this);
});

/**
 * Change the priority of the open task: the comment form's "Change Priority" (Unbreak Now!, Needs Triage, High, Normal,
 * Low, Wishlist on a site with Phorge's own priorities).
 *
 * Example #1: When I change the priority of the task to "High"
 * Example #2: When change the priority of the task to "Low"
 * Example #3: And I change the priority of the task to "Unbreak Now!"
 * Example #4: And change the priority of the task to "Wishlist"
 * Example #5: When we change the priority of the task to "Normal"
 */
When(/^(I |we )*change the priority of the task to "([^"]*)"$/, async function (_who, priority) {
  const row = await h.addAction(this, 'Change Priority');
  await h.chooseOption(this, row.locator('select').first(), priority, 'priority');
  await h.submitComment(this);
});

/**
 * Assign the open task to an account, by its username: the comment form's "Assign / Claim".
 *
 * Example #1: When I assign the task to "member"
 * Example #2: When assign the task to "owner"
 * Example #3: And I assign the task to "member"
 * Example #4: And assign the task to "owner"
 * Example #5: When we assign the task to "member"
 */
When(/^(I |we )*assign the task to "([^"]*)"$/, async function (_who, who) {
  const row = await h.addAction(this, 'Assign / Claim');
  await h.pickToken(this, row, who, true);
  await h.submitComment(this);
});

/**
 * Add a project tag to the open task (a project the site has, by its name): the comment form's "Change Project Tags".
 *
 * Example #1: When I add the tag "Documentation" to the task
 * Example #2: When add the tag "Documentation" to the task
 * Example #3: And I add the tag "Documentation" to the task
 * Example #4: And add the tag "Documentation" to the task
 * Example #5: When we add the tag "Documentation" to the task
 */
When(/^(I |we )*add the tag "([^"]*)" to the task$/, async function (_who, tag) {
  const row = await h.addAction(this, 'Change Project Tags');
  await h.pickToken(this, row, tag);
  await h.submitComment(this);
});

/**
 * Move the open task to a column of its project's workboard: the comment form's "Move on Workboard".
 *
 * Example #1: When I move the task to the column "In Progress"
 * Example #2: When move the task to the column "Done"
 * Example #3: And I move the task to the column "Backlog"
 * Example #4: And move the task to the column "In Progress"
 * Example #5: When we move the task to the column "Done"
 */
When(/^(I |we )*move the task to the column "([^"]*)"$/, async function (_who, column) {
  const row = await h.addAction(this, 'Move on Workboard');
  await h.chooseOption(this, row.locator('select').first(), column, 'column');
  await h.submitComment(this);
});

/**
 * Subscribe to the open task: the side's "Subscribe" (an account subscribed already has "Unsubscribe" there instead,
 * and nothing is done).
 *
 * Example #1: When I subscribe to the task
 * Example #2: When subscribe to the task
 * Example #3: And I subscribe to the task
 * Example #4: And subscribe to the task
 * Example #5: When we subscribe to the task
 */
When(/^(I |we )*subscribe to the task$/, async function (_who) {
  const subscribe = h.curtainAction(this, 'Subscribe');
  const unsubscribe = h.curtainAction(this, 'Unsubscribe');
  await h.actOrExplain('subscribe to the task', 'Subscribe', async () => {
    await subscribe.or(unsubscribe).first().waitFor({ state: 'visible', timeout: h.budget(this) });
    if (await unsubscribe.isVisible()) return;
    await subscribe.locator('.phabricator-action-view-item').first().click();
    await unsubscribe.waitFor({ state: 'visible', timeout: h.budget(this) });
  }, 'The side of the task\'s page has "Subscribe" for an account that is not subscribed, "Unsubscribe" for one that is.');
});

/**
 * The open task has this status: the site says so (its Conduit API), and its page's header shows it ("Open, …" for an
 * open task, "Closed, Resolved" for a closed one).
 *
 * Example #1: Then the task should have the status "Open"
 * Example #2: Then the task should have the status "Resolved"
 * Example #3: And the task should have the status "Open"
 * Example #4: And the task should have the status "Wontfix"
 * Example #5: Then the task should have the status "Resolved"
 */
Then(/^the task should have the status "([^"]*)"$/, async function (status) {
  const result = await h.waitForValue(() => h.taskNow(this), (t) => !!t && h.exactly(status).test(String(t.fields.status && t.fields.status.name)), h.budget(this));
  const now = result.value && result.value.fields.status ? result.value.fields.status : null;
  if (!result.ok) throw friendly({ message: `Expected the status "${status}", but the task has "${now ? now.name : 'none'}".`, hint: 'A status is changed with the comment form\'s "Change Status".' });
  const want = now.value === 'open' ? /^Open\b/i : new RegExp(`^Closed,\\s*${h.words(now.name)}`, 'i');
  const tag = await h.waitForValue(() => h.headerTag(this), (t) => want.test(t), h.budget(this), 500);
  if (!tag.ok) throw friendly({ message: `The task has the status "${now.name}", but its page shows "${tag.value || 'no status'}".`, hint: 'The header of the task\'s page shows "Open, <priority>" for an open task, "Closed, <status>" for a closed one.' });
});

/**
 * The open task has this priority: the site says so, and the header of an open task shows it ("Open, High").
 *
 * Example #1: Then the task should have the priority "High"
 * Example #2: Then the task should have the priority "Normal"
 * Example #3: And the task should have the priority "Low"
 * Example #4: And the task should have the priority "Needs Triage"
 * Example #5: Then the task should have the priority "High"
 */
Then(/^the task should have the priority "([^"]*)"$/, async function (priority) {
  const result = await h.waitForValue(() => h.taskNow(this), (t) => !!t && h.exactly(priority).test(String(t.fields.priority && t.fields.priority.name)), h.budget(this));
  const now = result.value ? result.value.fields : null;
  if (!result.ok) throw friendly({ message: `Expected the priority "${priority}", but the task has "${now && now.priority ? now.priority.name : 'none'}".`, hint: 'A priority is changed with the comment form\'s "Change Priority".' });
  if (now.status && now.status.value === 'open') {
    const tag = await h.waitForValue(() => h.headerTag(this), (t) => new RegExp(`,\\s*${h.words(now.priority.name)}\\s*$`, 'i').test(t), h.budget(this), 500);
    if (!tag.ok) throw friendly({ message: `The task has the priority "${now.priority.name}", but its page shows "${tag.value || 'none'}".`, hint: 'The header of an open task\'s page shows "Open, <priority>".' });
  }
});

/**
 * The open task's timeline shows a comment (its words), and, when an account is named, the comment is that account's
 * (by its username or its real name).
 *
 * Example #1: Then the task should show the comment "Checked on the test site" by "member"
 * Example #2: Then the task should show the comment "Checked on the test site"
 * Example #3: And the task should show the comment "Seen on the test site: the greeting prints Helo." by "owner"
 * Example #4: And the task should show the comment "Works for me" by "Member Test"
 * Example #5: Then the task should show the comment "Checked: the output ends with a newline now." by "member"
 */
Then(/^the task should show the comment "([^"]*)"(?: by "([^"]*)")?$/, async function (text, by) {
  await h.assertPresence(this.page.locator('.phui-timeline-view .transaction-comment').filter({ hasText: new RegExp(h.words(text), 'i') }), null, {
    label: `the comment "${text}"`,
    hint: 'The comments are in the task\'s timeline, above its comment form.',
    timeout: h.budget(this),
  });
  if (!by) return;
  const comments = await h.commentsNow(this);
  const mine = comments.filter((c) => new RegExp(h.words(text), 'i').test(c.text));
  const people = await h.people(this, mine.map((c) => c.author));
  if (!mine.some((c) => h.personIs(people.get(c.author), by))) {
    throw friendly({ message: `Expected the comment "${text}" by "${by}", but it is by ${named(people, mine.map((c) => c.author)).join(', ') || 'nobody the site names'}.`, hint: 'The author of a comment is the account that wrote it.' });
  }
});

/**
 * The open task is assigned to this account (its username or its real name): the site says so, and the side of its
 * page shows it under "Assigned To".
 *
 * Example #1: Then the task should be assigned to "member"
 * Example #2: Then the task should be assigned to "owner"
 * Example #3: And the task should be assigned to "Member Test"
 * Example #4: And the task should be assigned to "owner"
 * Example #5: Then the task should be assigned to "member"
 */
Then(/^the task should be assigned to "([^"]*)"$/, async function (who) {
  let person = null;
  const result = await h.waitForValue(async () => {
    const t = await h.taskNow(this);
    const owner = t && t.fields.ownerPHID ? String(t.fields.ownerPHID) : '';
    person = owner ? (await h.people(this, [owner])).get(owner) : null;
    return person || false;
  }, (p) => h.personIs(p, who), h.budget(this));
  if (!result.ok) throw friendly({ message: `Expected the task to be assigned to "${who}", but it is assigned to ${person ? `${person.username} (${person.name})` : 'nobody'}.`, hint: 'A task is assigned with the comment form\'s "Assign / Claim".' });
  const shown = await h.waitForValue(() => h.propertyOf(this, 'Assigned To'), (v) => new RegExp(`\\b${h.words(person.username)}\\b`, 'i').test(v), h.budget(this), 500);
  if (!shown.ok) throw friendly({ message: `The task is assigned to ${person.username}, but its page shows "${shown.value || 'nobody'}" under Assigned To.`, hint: 'The side of the task\'s page shows its assignee under "Assigned To".' });
});

/**
 * The open task carries this project tag (a project, by its name): the site says so, and the side of its page shows it
 * under "Project Tags".
 *
 * Example #1: Then the task should have the tag "Documentation"
 * Example #2: Then the task should have the tag "Webship site"
 * Example #3: And the task should have the tag "Documentation"
 * Example #4: And the task should have the tag "Webship site"
 * Example #5: Then the task should have the tag "Documentation"
 */
Then(/^the task should have the tag "([^"]*)"$/, async function (tag) {
  let names = [];
  const result = await h.waitForValue(async () => {
    const t = await h.taskNow(this);
    const phids = t && t.attachments && t.attachments.projects ? t.attachments.projects.projectPHIDs || [] : [];
    const data = phids.length ? await h.api(this, 'project.search', { constraints: { phids } }, 'read the task\'s project tags') : { data: [] };
    names = (data && Array.isArray(data.data) ? data.data : []).map((p) => String(p.fields.name));
    return names;
  }, (list) => list.some((n) => h.exactly(tag).test(n)), h.budget(this));
  if (!result.ok) throw friendly({ message: `Expected the task to have the tag "${tag}", but its tags are ${names.length ? names.map((n) => `"${n}"`).join(', ') : 'none'}.`, hint: 'A project tag is added with the comment form\'s "Change Project Tags"; a tag is a project the site has.' });
  const shown = await h.waitForValue(() => h.propertyOf(this, 'Project Tags'), (v) => new RegExp(h.words(tag), 'i').test(v), h.budget(this), 500);
  if (!shown.ok) throw friendly({ message: `The task has the tag "${tag}", but its page shows "${shown.value || 'none'}" under Project Tags.`, hint: 'The side of the task\'s page shows its project tags under "Project Tags".' });
});

/**
 * The open task is in this column of its project's workboard: the site says so, and the side of its page shows the
 * column beside the project ("Webship site (In Progress)").
 *
 * Example #1: Then the task should be in the column "In Progress"
 * Example #2: Then the task should be in the column "Backlog"
 * Example #3: And the task should be in the column "Done"
 * Example #4: And the task should be in the column "In Progress"
 * Example #5: Then the task should be in the column "Backlog"
 */
Then(/^the task should be in the column "([^"]*)"$/, async function (column) {
  const project = await h.projectNow(this);
  let columns = [];
  const result = await h.waitForValue(async () => {
    const t = await h.taskNow(this);
    const boards = t && t.attachments && t.attachments.columns ? t.attachments.columns.boards || {} : {};
    const board = boards[project.phid];
    columns = board && Array.isArray(board.columns) ? board.columns.map((c) => String(c.name)) : [];
    return columns;
  }, (list) => list.some((n) => h.exactly(column).test(n)), h.budget(this));
  if (!result.ok) throw friendly({ message: `Expected the task in the column "${column}" of ${project.name}, but it is in ${columns.length ? columns.map((c) => `"${c}"`).join(', ') : 'no column of it'}.`, hint: 'A task moves with the comment form\'s "Move on Workboard", or on the workboard itself.' });
  const shown = await h.waitForValue(() => h.propertyOf(this, 'Project Tags'), (v) => new RegExp(`${h.words(project.name)}\\s*\\(\\s*${h.words(column)}\\s*\\)`, 'i').test(v), h.budget(this), 500);
  if (!shown.ok) throw friendly({ message: `The task is in the column "${column}", but its page shows "${shown.value || 'none'}" under Project Tags.`, hint: 'The side of the task\'s page shows the workboard\'s column beside the project: "Webship site (In Progress)".' });
});

/**
 * The open task has this subscriber (an account, by its username or its real name): the site says so, and the side of
 * its page shows it under "Subscribers".
 *
 * Example #1: Then the task should be subscribed by "member"
 * Example #2: Then the task should be subscribed by "owner"
 * Example #3: And the task should be subscribed by "Member Test"
 * Example #4: And the task should be subscribed by "owner"
 * Example #5: Then the task should be subscribed by "member"
 */
Then(/^the task should be subscribed by "([^"]*)"$/, async function (who) {
  let people = new Map();
  let phids = [];
  const result = await h.waitForValue(async () => {
    const t = await h.taskNow(this);
    phids = t && t.attachments && t.attachments.subscribers ? (t.attachments.subscribers.subscriberPHIDs || []).map(String) : [];
    people = await h.people(this, phids);
    return [...people.values()];
  }, (list) => list.some((p) => h.personIs(p, who)), h.budget(this));
  if (!result.ok) throw friendly({ message: `Expected "${who}" among the task's subscribers, but they are ${named(people, phids).join(', ') || 'nobody'}.`, hint: 'An account subscribes with the side\'s "Subscribe"; the author of a task is subscribed to it.' });
  const person = [...people.values()].find((p) => h.personIs(p, who));
  const shown = await h.waitForValue(() => h.propertyOf(this, 'Subscribers'), (v) => new RegExp(`\\b${h.words(person.username)}\\b`, 'i').test(v), h.budget(this), 500);
  if (!shown.ok) throw friendly({ message: `${person.username} is subscribed to the task, but its page shows "${shown.value || 'nobody'}" under Subscribers.`, hint: 'The side of the task\'s page shows its subscribers under "Subscribers".' });
});

/**
 * The open task was made by this account (its username or its real name): the site says so, and the side of its page
 * shows it under "Authored By".
 *
 * Example #1: Then the task should be authored by "member"
 * Example #2: Then the task should be authored by "owner"
 * Example #3: And the task should be authored by "Member Test"
 * Example #4: And the task should be authored by "owner"
 * Example #5: Then the task should be authored by "member"
 */
Then(/^the task should be authored by "([^"]*)"$/, async function (who) {
  const t = await h.taskNow(this);
  const author = t && t.fields.authorPHID ? String(t.fields.authorPHID) : '';
  const person = author ? (await h.people(this, [author])).get(author) : null;
  if (!h.personIs(person, who)) throw friendly({ message: `Expected the task to be authored by "${who}", but it is by ${person ? `${person.username} (${person.name})` : 'nobody the site names'}.`, hint: 'The author of a task is the account that made it.' });
  const shown = await h.waitForValue(() => h.propertyOf(this, 'Authored By'), (v) => new RegExp(`\\b${h.words(person.username)}\\b`, 'i').test(v), h.budget(this), 500);
  if (!shown.ok) throw friendly({ message: `The task is by ${person.username}, but its page shows "${shown.value || 'nobody'}" under Authored By.`, hint: 'The side of the task\'s page shows its author under "Authored By".' });
});

/**
 * What the account may do with the open task, as its page offers it: "Edit Task" at the side (greyed out when it may
 * not), and the comment form's actions (Change Status, Assign / Claim, Move on Workboard), which only an account that
 * may edit the task has.
 *
 * Example #1: Then I should not be able to edit the task
 * Example #2: Then should be able to change the status of the task
 * Example #3: And I should not be able to assign the task
 * Example #4: And should not be able to move the task on the workboard
 * Example #5: Then we should be able to edit the task
 */
Then(/^(I |we )*should (not )?be able to (edit the task|change the status of the task|assign the task|move the task on the workboard)$/, async function (_who, notCase, what) {
  let able;
  if (what === 'edit the task') {
    const item = h.curtainAction(this, 'Edit Task');
    await h.actOrExplain('find', 'Edit Task', () => item.waitFor({ state: 'attached', timeout: h.budget(this) }), 'The side of the task\'s page has "Edit Task", greyed out for an account that may not edit the task.');
    able = !/phabricator-action-view-disabled/.test(String(await item.getAttribute('class')));
  } else {
    const label = { 'change the status of the task': 'Change Status', 'assign the task': 'Assign / Claim', 'move the task on the workboard': 'Move on Workboard' }[what];
    await h.commentForm(this).waitFor({ state: 'visible', timeout: h.budget(this) });
    able = (await h.actionsOffered(this)).some((a) => h.exactly(label).test(a));
  }
  if (!!notCase === able) {
    throw friendly({
      message: notCase ? `Expected not to be able to ${what}, but the task's page offers it.` : `Expected to be able to ${what}, but the task's page does not offer it.`,
      hint: 'What an account may do with a task comes from the task\'s policies: who may see it and who may edit it.',
    });
  }
});

/**
 * A task the account may not see: its page answers "You Shall Not Pass" ("You do not have permission to view this
 * object."). The task is looked up as the managing account, who may see it.
 *
 * Example #1: Then I should be refused the task "The release checklist of the greeting"
 * Example #2: Then should be refused the task "The release checklist of the greeting"
 * Example #3: And I should be refused the task "T4"
 * Example #4: And should be refused the task "The release checklist of the greeting"
 * Example #5: Then we should be refused the task "T4"
 */
Then(/^(I |we )*should be refused the task "([^"]*)"$/, async function (_who, which) {
  const task = await h.taskNamed(this, which);
  await h.open(this, `/T${task.id}`);
  await h.assertPresence(this.page.locator('.aphront-dialog-view').filter({ hasText: /You Shall Not Pass/i }).filter({ hasText: /permission to view/i }), null, {
    label: `the site's "You Shall Not Pass" for T${task.id}`,
    hint: 'The site answers a task the account may not see with "You Shall Not Pass" and "You do not have permission to view this object."',
    timeout: h.budget(this),
  });
});
