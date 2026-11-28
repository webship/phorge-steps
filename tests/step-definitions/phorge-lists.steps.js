'use strict';

// The lists of tasks: the queries of the site's task application (Assigned, Authored, Subscribed, Open Tasks, All
// Tasks), a search of the tasks' words, and a project's workboard with its columns.
//
// A list shows each task by its number and its title ("T2 The usage line spells greeting as greting"), only the tasks
// the account may see. The workboard shows a column for each of the project's columns (Backlog first, the default one)
// with a card for each of its open tasks (all of them with its "All Tasks"); its cards are drawn by the page after it
// loads.

const { When, Then } = require('@cucumber/cucumber');
const { friendly } = require('webship-js/tests/step-definitions/webship');
const h = require('./phorge-helpers');

/** The queries of the task application, by the name its menu shows. */
const QUERIES = { assigned: 'Assigned', authored: 'Authored', subscribed: 'Subscribed', 'open tasks': 'Open Tasks', 'all tasks': 'All Tasks' };

/**
 * Open a list of the task application from its menu: Assigned, Authored, Subscribed, Open Tasks or All Tasks.
 *
 * Example #1: When I open the task list "Assigned"
 * Example #2: When open the task list "All Tasks"
 * Example #3: And I open the task list "Authored"
 * Example #4: And open the task list "Open Tasks"
 * Example #5: When we open the task list "Subscribed"
 */
When(/^(I |we )*open the task list "([^"]*)"$/, async function (_who, name) {
  const label = QUERIES[String(name).trim().toLowerCase()];
  if (!label) throw friendly({ message: `The task application has no list "${name}".`, hint: `Its lists: ${Object.values(QUERIES).join(', ')}.` });
  await h.open(this, '/maniphest/');
  const page = this.page;
  await h.actOrExplain('open the task list', label, async () => {
    await page.locator('.phabricator-side-menu a.phui-list-item-href').filter({ hasText: h.exactly(label) }).first().click({ timeout: h.budget(this) });
    await page.locator('.phui-header-header').filter({ hasText: h.exactly(label) }).first().waitFor({ state: 'visible', timeout: h.budget(this) });
  }, 'The menu of the task application (Maniphest) lists its queries: Assigned, Authored, Subscribed, Open Tasks, All Tasks.');
});

/**
 * Search the tasks for words: the task application's search form ("Query"), as its Advanced Search has it. The words
 * are looked up in the tasks' titles and descriptions, as the site's search index has them.
 *
 * Example #1: When I search the tasks for "greting"
 * Example #2: When search the tasks for "newline"
 * Example #3: And I search the tasks for "Helo"
 * Example #4: And search the tasks for "greeting"
 * Example #5: When we search the tasks for "checklist"
 */
When(/^(I |we )*search the tasks for "([^"]*)"$/, async function (_who, wordsToFind) {
  await h.open(this, '/maniphest/query/advanced/');
  const page = this.page;
  const form = page.locator('form[action="/maniphest/query/advanced/"]').first();
  await h.actOrExplain('search the tasks for', wordsToFind, async () => {
    await form.locator('input[name="query"]').fill(wordsToFind, { timeout: h.budget(this) });
    await form.locator('button[type="submit"]').filter({ hasText: /^\s*Search\s*$/i }).first().click();
    await page.waitForURL(/\/maniphest\/query\/(?!advanced)[^/]+\/(#.*)?$/, { timeout: h.budget(this) * 2 });
  }, 'The search form of the task application (its Advanced Search) has a "Query" field and a "Search" button.');
});

/**
 * The list on the page shows (or does not show) a task by its title.
 *
 * Example #1: Then the task list should show "The usage line spells greeting as greting"
 * Example #2: Then the task list should not show "The release checklist of the greeting"
 * Example #3: And the task list should show "The greeting script says Helo instead of Hello"
 * Example #4: And the task list should not show "The greeting script ends without a newline"
 * Example #5: Then the task list should show "The release checklist of the greeting"
 */
Then(/^the task list should (not )?show "([^"]*)"$/, async function (notCase, title) {
  await h.assertPresence(this.page.locator('.phui-oi-list-view .phui-oi-link').filter({ hasText: h.exactly(title) }), notCase, {
    label: `the task "${title}" in the list`,
    hint: notCase ? 'A list shows only the tasks the account may see, of the query it is.' : 'A list shows the tasks of its query that the account may see; a search, the tasks with its words.',
    timeout: h.budget(this),
  });
});

/**
 * Open the workboard of a project (the scenario's, else the default one) and wait for its columns. A workboard shows
 * the open tasks; "with its closed tasks" shows them all (its "All Tasks").
 *
 * Example #1: When I open the workboard of the project "Webship site"
 * Example #2: When open the workboard
 * Example #3: And I open the workboard with its closed tasks
 * Example #4: And open the workboard of the project "Webship site" with its closed tasks
 * Example #5: When we open the workboard of the project "Webship site"
 */
When(/^(I |we )*open the workboard(?: of the project "([^"]*)")?( with its closed tasks)?$/, async function (_who, projectName, all) {
  const project = await h.findProject(this, projectName);
  this.phorge = this.phorge || {};
  this.phorge.project = project.name;
  await h.open(this, `/project/board/${project.id}/${all ? 'query/all/' : ''}`);
  await h.actOrExplain('open the workboard of', project.name, async () => {
    await this.page.locator('.phui-workpanel-view').first().waitFor({ state: 'visible', timeout: h.budget(this) });
  }, 'A project shows its workboard once it has one ("Create Workboard"); the account must be able to see the project.');
});

/**
 * A column of the open workboard lists (or does not list) a task's card, by the task's title.
 *
 * Example #1: Then the column "In Progress" should list "The greeting script says Helo instead of Hello"
 * Example #2: Then the column "Backlog" should not list "Webship test board"
 * Example #3: And the column "Done" should list "The greeting script ends without a newline"
 * Example #4: And the column "Backlog" should list "The usage line spells greeting as greting"
 * Example #5: Then the column "In Progress" should not list "The greeting script ends without a newline"
 */
Then(/^the column "([^"]*)" should (not )?list "([^"]*)"$/, async function (column, notCase, title) {
  const page = this.page;
  const panel = page.locator('.phui-workpanel-view').filter({ has: page.locator('.phui-header-header', { hasText: h.exactly(column) }) }).first();
  await h.actOrExplain('find the column', column, () => panel.waitFor({ state: 'visible', timeout: h.budget(this) }),
    'The workboard shows a column for each of the project\'s columns, by its name (Backlog, In Progress, Done on the sample project).');
  // The page draws the cards after it loads: the column's cards are there once any column has one, or after a moment.
  await page.locator('.phui-workpanel-view .phui-oi').first().waitFor({ state: 'attached', timeout: notCase ? 5000 : h.budget(this) }).catch(() => {});
  await h.assertPresence(panel.locator('.phui-oi').filter({ hasText: new RegExp(h.words(title), 'i') }), notCase, {
    label: `the card of "${title}" in the column "${column}"`,
    hint: 'A task is in one column of each workboard of its projects; it moves with "Move on Workboard" or on the board.',
    timeout: h.budget(this),
  });
});
