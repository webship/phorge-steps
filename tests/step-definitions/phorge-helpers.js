'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions and no hooks. It holds the plumbing the steps use and that
// another pack can require instead of copying: the wait budget, presence assertions with friendly errors, URL
// building, the users registry, signing in (the login form, and a session put back: its cookies), the site's own
// Conduit API as the managing account (the test content a scenario makes and puts away), the open task and its
// properties, and the tasks a scenario made, which are put away after it.
//
// Phorge destroys nothing through its web pages or its API: a task a scenario made is closed (Invalid) after it and
// keeps its title "Webship test …", which the site's tidy destroys for good (the Workspace's cmd-tools-phorge-cli.sh
// <site> --tidy, or the build script's TIDY_ONLY in CI).
//
// Everything here builds on webship-js's own helpers (`gotoUrl`, `smartSettle`, `waitForPageLoad`, `friendly`) so the
// steps behave like the core webship-js steps.

const { waitForPageLoad, friendly } = require('webship-js/tests/step-definitions/webship');

let playwright;
try { playwright = require('playwright'); } catch { playwright = require(require.resolve('playwright', { paths: [require.resolve('webship-js/package.json')] })); }

/**
 * The per-assertion wait budget: `minWaitTime.page` from cucumber.js, at least 15 seconds (the site's pages load their
 * parts after the page), so a slow screen does not fail an assertion that would pass a moment later. Kept below
 * webship-js's 45 second step timeout.
 *
 * @param {object} world
 * @returns {number}
 */
function budget(world) {
  return Math.max((world && world.minWaitTime && world.minWaitTime.page) || 0, 15000);
}

/**
 * Escape a literal string for use in a RegExp.
 *
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The source of a pattern for a text whose words may stand apart by any white space: a pattern of a locator tests the
 * element's whole text, where the site's markup can put two spaces or a line break between words.
 *
 * @param {string} text
 * @returns {string}
 */
function words(text) {
  return escapeRegExp(String(text).trim()).replace(/\s+/g, '\\s+');
}

/**
 * A RegExp that matches the whole text (ignoring surrounding space and case), for exact names and labels.
 *
 * @param {string} text
 * @returns {RegExp}
 */
function exactly(text) {
  return new RegExp('^\\s*' + words(text) + '\\s*$', 'i');
}

/**
 * Collapse runs of white space and trim.
 *
 * @param {string} text
 * @returns {string}
 */
function tidy(text) {
  return String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
}

/**
 * Run an action and rethrow its failure as a friendly error (action, target, cause and a hint) instead of
 * Playwright's raw timeout stack.
 *
 * @param {string} label
 * @param {string} target
 * @param {Function} fn
 * @param {string} hint
 */
async function actOrExplain(label, target, fn, hint) {
  try {
    return await fn();
  } catch (err) {
    if (err && err.stack === err.message && /Hint:/.test(err.message)) throw err;
    throw friendly({ action: label, target, cause: err, hint });
  }
}

/**
 * Wait until a locator has (or, with `notCase`, no longer has) a visible match and fail with a friendly error
 * otherwise: the wait and the assertion are one call, so content that arrives a moment late still passes.
 *
 * @param {import('playwright').Locator} locator
 * @param {string|null|undefined} notCase
 * @param {{label: string, hint: string, timeout: number}} options
 */
async function assertPresence(locator, notCase, { label, hint, timeout }) {
  try {
    await locator.first().waitFor({ state: notCase ? 'hidden' : 'visible', timeout });
  } catch {
    throw friendly({
      message: notCase ? `Expected not to see ${label}, but it is still on the page.` : `Expected to see ${label}, but it did not appear within ${timeout} ms.`,
      hint,
    });
  }
}

/**
 * Poll a reader until its value satisfies a test, and return the last value read, so a value that changes a moment
 * after the action (a status after a save) still passes: once a second, by default.
 *
 * @param {Function} read - async () => value
 * @param {Function} test - (value) => boolean
 * @param {number} timeout
 * @param {number} [every] - milliseconds between two reads
 * @returns {Promise<{ok: boolean, value: *}>}
 */
async function waitForValue(read, test, timeout, every = 1000) {
  const deadline = Date.now() + timeout;
  let value;
  for (;;) {
    try { value = await read(); } catch { value = undefined; }
    if (value !== undefined && test(value)) return { ok: true, value };
    if (Date.now() >= deadline) return { ok: false, value };
    await new Promise((resolve) => setTimeout(resolve, every));
  }
}

/**
 * The site root without a trailing slash.
 *
 * @param {object} world
 * @returns {string}
 */
function siteRoot(world) {
  return String(world.launchUrl).replace(/\/+$/, '');
}

/**
 * Join the site root and a path with exactly one slash. Absolute URLs pass through.
 *
 * @param {object} world
 * @param {string} url
 * @returns {string}
 */
function siteUrl(world, url) {
  if (!url) return siteRoot(world);
  if (/^https?:\/\//i.test(url)) return url;
  return siteRoot(world) + '/' + String(url).replace(/^\/+/, '');
}

/**
 * Open a page of the site and wait for it to settle; the answer of the page (its HTTP status) is kept for the steps
 * about a refusal.
 *
 * @param {object} world
 * @param {string} url
 */
async function open(world, url) {
  let response = null;
  // A page that is still going somewhere of its own (the site reloads a task's page after a change) aborts the
  // navigation asked for: it is asked again once that one has loaded.
  for (let attempt = 1; ; attempt += 1) {
    try {
      response = await world.page.goto(siteUrl(world, url), { waitUntil: 'domcontentloaded', timeout: budget(world) * 2 });
      break;
    } catch (err) {
      if (attempt >= 3 || !/ERR_ABORTED|interrupted by another navigation/i.test(String(err && err.message))) throw err;
      await world.page.waitForLoadState('domcontentloaded').catch(() => {});
    }
  }
  world.phorge = world.phorge || {};
  world.phorge.status = response ? response.status() : 0;
  await waitForPageLoad(world.page, (world.minWaitTime && world.minWaitTime.page) || 3000);
}

/**
 * A user of the `users` registry in cucumber.js (`worldParameters.users`): the username the site logs in with
 * (`username`), its password, and the real name the site shows beside it (`name`).
 *
 * @param {object} world
 * @param {string} handle
 * @returns {{username: string, password: string, name: string}}
 */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const entry = users[handle];
  if (!entry) {
    throw friendly({
      message: `The account "${handle}" is not in the users registry. Known accounts: ${Object.keys(users).join(', ') || '(none)'}.`,
      hint: `Add it to worldParameters.users in cucumber.js: users: { ${handle}: { username: '${handle}', password: process.env.PHORGE_${handle.toUpperCase()}_PASSWORD, name: '${handle}' } }. The account must exist on the site.`,
    });
  }
  if (!entry.password) {
    throw friendly({ message: `The account "${handle}" has no password in the users registry.`, hint: `Set PHORGE_${handle.toUpperCase()}_PASSWORD, or the password in worldParameters.users of cucumber.js.` });
  }
  return { username: String(entry.username || handle), password: String(entry.password), name: String(entry.name || entry.username || handle) };
}

// ---------------------------------------------------------------------------
// The session: the site keeps it in its cookies; Conduit answers for it
// ---------------------------------------------------------------------------

/** The form token of a page of the site (its forms carry it as __csrf__), or ''. */
function csrfOf(html) {
  const m = /name="__csrf__" value="([^"]+)"/.exec(String(html || ''));
  return m ? m[1] : '';
}

/**
 * One call of the site's Conduit API with a client's session: the session's form token from the home page, then the
 * call (Conduit takes a logged-in session with its form token). The answer: { result, error_code, error_info }.
 *
 * @param {import('playwright').APIRequestContext} request
 * @param {string} root
 * @param {string} method - "maniphest.search"
 * @param {object} params
 * @returns {Promise<{result: *, error_code: (string|null), error_info: (string|null)}>}
 */
async function conduitWith(request, root, method, params = {}) {
  const home = await request.get(`${root}/`, { failOnStatusCode: false, ignoreHTTPSErrors: true });
  const csrf = csrfOf(await home.text());
  const r = await request.post(`${root}/api/${method}`, {
    form: { __csrf__: csrf, params: JSON.stringify(params), output: 'json', __conduit__: '1' },
    failOnStatusCode: false,
    ignoreHTTPSErrors: true,
  });
  let answer = null;
  try { answer = await r.json(); } catch { answer = null; }
  return answer || { result: null, error_code: `HTTP ${r.status()}`, error_info: 'no JSON answer' };
}

/**
 * The account of a client's session, as Conduit says it (user.whoami): { phid, username, name } or null, asked with
 * the client's own cookies.
 *
 * @param {import('playwright').APIRequestContext} request
 * @param {string} root
 * @returns {Promise<{phid: string, username: string, name: string}|null>}
 */
async function accountOf(request, root) {
  const a = await conduitWith(request, root, 'user.whoami');
  const me = a && a.result;
  return me && me.phid ? { phid: String(me.phid), username: String(me.userName || ''), name: String(me.realName || me.userName || '') } : null;
}

/** The account of the browser's session, apart from its page: { phid, username, name } or null. */
async function currentAccount(world) {
  return accountOf(world.context.request, siteRoot(world));
}

/** Whether the session is an account of the registry's, by its username or its real name. */
function sessionIs(world, account, user) {
  if (!account) return false;
  return account.username.toLowerCase() === user.username.toLowerCase() || account.name.toLowerCase() === user.name.toLowerCase();
}

/** The real name of the browser's session, or '' for none. */
async function currentUser(world) {
  const me = await currentAccount(world);
  return me ? me.name : '';
}

/** The browser forgets its session: its cookies. */
async function dropSession(world) {
  await world.context.clearCookies();
}

/**
 * Fill and submit the login form: the username, the password, then Log In. Phorge checks the new session on a page of
 * its own (/auth/validate/) and then opens the page asked for.
 */
async function submitLogin(world, username, password) {
  await open(world, '/auth/start/');
  const page = world.page;
  const form = page.locator('form').filter({ has: page.locator('input[name="password"]') }).first();
  await form.locator('input[name="username"]').waitFor({ state: 'visible', timeout: budget(world) });
  await form.locator('input[name="username"]').fill(username);
  await form.locator('input[name="password"]').fill(password);
  await form.locator('button[type="submit"], button:not([type])').first().click();
  await page.waitForLoadState('domcontentloaded').catch(() => {});
}

/** What the login form says, or '': its errors. */
async function loginSays(world) {
  return tidy(await world.page.locator('.phui-info-view, .phui-info-severity-error, .aphront-error-view').first().innerText({ timeout: 1500 }).catch(() => ''));
}

const sessions = new Map();

/**
 * Sign in with an account of the users registry and make sure the session is that account's. An account that is
 * already signed in is kept; an account that signed in earlier in the run gets its session back (its cookies);
 * otherwise the account goes through the login form.
 *
 * @param {object} world
 * @param {string} handle
 */
async function signInAs(world, handle) {
  const user = resolveUser(world, handle);
  const key = siteRoot(world) + '|' + handle;
  if (sessionIs(world, await currentAccount(world), user)) return;
  await dropSession(world);
  const saved = sessions.get(key);
  if (saved) {
    await world.context.addCookies(saved);
    if (sessionIs(world, await currentAccount(world), user)) return;
    sessions.delete(key);
    await dropSession(world);
  }
  await submitLogin(world, user.username, user.password);
  const result = await waitForValue(() => currentAccount(world), (me) => sessionIs(world, me, user), budget(world));
  if (!result.ok) {
    const said = await loginSays(world);
    throw friendly({
      message: `Logging in as "${handle}" (${user.username}) did not work${said ? `: the site says "${said}"` : `; the page is ${world.page.url()}`}.`,
      hint: 'Check the username and the password of this account in worldParameters.users of cucumber.js, and that the account exists on the site and is enabled.',
    });
  }
  sessions.set(key, await world.context.cookies());
}

// ---------------------------------------------------------------------------
// The site's own Conduit API, as the managing account
// ---------------------------------------------------------------------------

const apiContexts = new Map();

/**
 * The run's own client of the site's Conduit API, apart from the browser and its cookies, logged in as the managing
 * account (worldParameters.manager) through the site's login form, as a browser goes through it.
 *
 * @param {object} world
 * @returns {Promise<import('playwright').APIRequestContext>}
 */
async function apiContext(world) {
  const root = siteRoot(world);
  const handle = (world.parameters && world.parameters.manager) || 'owner';
  const user = resolveUser(world, handle);
  const key = root + '|' + handle;
  const known = apiContexts.get(key);
  if (known && sessionIs(world, await accountOf(known, root), user)) return known;
  if (known) { await known.dispose().catch(() => {}); apiContexts.delete(key); }
  const request = await playwright.request.newContext({ ignoreHTTPSErrors: true });
  const form = await request.get(`${root}/auth/start/`, { failOnStatusCode: false });
  await request.post(`${root}/auth/login/password:self/`, {
    form: { __csrf__: csrfOf(await form.text()), __form__: '1', username: user.username, password: user.password },
    failOnStatusCode: false,
  });
  if (!sessionIs(world, await accountOf(request, root), user)) {
    await request.dispose().catch(() => {});
    throw friendly({
      message: `The managing account "${handle}" (${user.username}) could not log in to reach the site's Conduit API.`,
      hint: 'worldParameters.manager names an account of the users registry: a member of the projects the features use; its password must be right and the account enabled.',
    });
  }
  apiContexts.set(key, request);
  return request;
}

/** The run's API clients, and their end. */
const managerContexts = {
  async dispose() {
    for (const c of apiContexts.values()) await c.dispose().catch(() => {});
    apiContexts.clear();
  },
};

/**
 * One call of the site's Conduit API as the managing account: its result, or a friendly error that says what was asked.
 *
 * @param {object} world
 * @param {string} method - "maniphest.edit"
 * @param {object} params
 * @param {string} what - what the call does, for the error ("make the task …")
 * @returns {Promise<*>}
 */
async function api(world, method, params, what) {
  const request = await apiContext(world);
  const a = await conduitWith(request, siteRoot(world), method, params);
  if (a.error_code) {
    throw friendly({
      message: `Could not ${what}: the site answered ${a.error_code}${a.error_info ? ` (${a.error_info})` : ''}.`,
      hint: 'The managing account (worldParameters.manager) must be a member of the projects the features use.',
    });
  }
  return a.result;
}

/** A project of the site by its name, as the managing account sees it: { id, phid, name }. */
async function findProject(world, which) {
  const wanted = String(which || (world.phorge && world.phorge.project) || (world.parameters && world.parameters.project) || '').trim();
  const data = await api(world, 'project.search', { constraints: { name: wanted } }, `find the project "${wanted}"`);
  const hit = (Array.isArray(data && data.data) ? data.data : []).find((p) => exactly(wanted).test(String(p.fields && p.fields.name)));
  if (!hit) {
    throw friendly({ message: `No project "${wanted}" the managing account sees.`, hint: 'Name the project by its name, as the site lists it ("Webship site").' });
  }
  return { id: Number(hit.id), phid: String(hit.phid), name: String(hit.fields.name) };
}

/** The tasks of a project with this title, in any status, the newest first (ten pages of a hundred at most). */
async function findTasks(world, project, title) {
  const found = [];
  let after = null;
  for (let page = 0; page < 10; page += 1) {
    const data = await api(world, 'maniphest.search', {
      constraints: { projects: [project.phid] }, attachments: { projects: true }, order: 'newest', limit: 100, ...(after ? { after } : {}),
    }, `read the tasks of ${project.name}`);
    found.push(...(Array.isArray(data && data.data) ? data.data : []).filter((t) => exactly(title).test(String(t.fields && t.fields.name))));
    after = data && data.cursor && data.cursor.after;
    if (!after) break;
  }
  return found;
}

/** A task by its title or its number ("T12", "12"), in a project (the scenario's, else the default one). */
async function taskNamed(world, which, projectName) {
  const project = await findProject(world, projectName);
  const number = /^[Tt]?([1-9][0-9]{0,9})$/.exec(String(which).trim());
  if (number) {
    const data = await api(world, 'maniphest.search', { constraints: { ids: [Number(number[1])] } }, `read the task T${number[1]}`);
    const t = data && Array.isArray(data.data) ? data.data[0] : null;
    if (t) return { ...t, project };
  }
  const list = await findTasks(world, project, which);
  if (!list.length) {
    throw friendly({ message: `No task "${which}" in ${project.name}.`, hint: 'Name a task by its title or by its number ("T1"); a scenario makes its own with Given there is a task "Webship test …".' });
  }
  return { ...list[0], project };
}

/** A task a scenario made is put away after it: its number and its title. */
function remember(world, id, title) {
  world.phorge = world.phorge || {};
  world.phorge.made = world.phorge.made || new Map();
  world.phorge.made.set(String(id), String(title || ''));
}

/**
 * Put a task away, as the managing account: Phorge destroys nothing through its API, so the task is closed (Invalid)
 * and named "Webship test (put away) …", so its title is free again; the site's tidy destroys it for good.
 */
async function putAway(world, id, title) {
  const name = /^Webship test \(put away\)/i.test(title) ? title : `Webship test (put away) ${String(title).replace(/^Webship test\s*/i, '')}`.trim();
  await api(world, 'maniphest.edit', {
    objectIdentifier: `T${Number(id)}`,
    transactions: [{ type: 'status', value: 'invalid' }, { type: 'title', value: name.slice(0, 255) }],
  }, `put the task T${id} away`);
}

/** Make a task in a project, as the managing account; it is put away after the scenario. */
async function makeTask(world, project, title) {
  const data = await api(world, 'maniphest.edit', {
    transactions: [
      { type: 'title', value: title },
      { type: 'description', value: `${title}: made by a test scenario.` },
      { type: 'projects.set', value: [project.phid] },
    ],
  }, `make the task "${title}" in ${project.name}`);
  const id = data && data.object && data.object.id;
  if (!(Number(id) > 0)) throw friendly({ message: `The task "${title}" was not made in ${project.name}.`, hint: 'The managing account must be able to make tasks.' });
  remember(world, id, title);
  return { id: Number(id), phid: String(data.object.phid), fields: { name: title }, project };
}

/** The task the scenario opened, as the site has it now (its status, owner, projects, subscribers and columns). */
async function taskNow(world) {
  const id = world.phorge && world.phorge.task;
  if (!id) throw friendly({ message: 'No task is open.', hint: 'Open one first: When I open the task "…".' });
  const data = await api(world, 'maniphest.search', { constraints: { ids: [Number(id)] }, attachments: { projects: true, subscribers: true, columns: true } }, `read the task T${id}`);
  return data && Array.isArray(data.data) ? data.data[0] : null;
}

/** The comments of the open task, the oldest first: [{ author: phid, text }]. */
async function commentsNow(world) {
  const t = await taskNow(world);
  const data = await api(world, 'transaction.search', { objectIdentifier: String(t.phid), limit: 100 }, `read the comments of T${world.phorge.task}`);
  return (Array.isArray(data && data.data) ? data.data : []).filter((x) => x.type === 'comment' && Array.isArray(x.comments) && x.comments.length)
    .map((x) => ({ author: String(x.authorPHID || ''), at: Number(x.dateCreated || 0), text: String(x.comments[0].content && x.comments[0].content.raw || '') }))
    .sort((a, b) => a.at - b.at);
}

/** People by their PHIDs, as the managing account sees them: Map(phid → { username, name }). */
async function people(world, phids) {
  const wanted = [...new Set(phids.filter(Boolean))];
  if (!wanted.length) return new Map();
  const data = await api(world, 'user.search', { constraints: { phids: wanted } }, 'read the accounts');
  return new Map((Array.isArray(data && data.data) ? data.data : []).map((u) => [String(u.phid), { username: String(u.fields.username), name: String(u.fields.realName || u.fields.username) }]));
}

/** Whether a person ({ username, name }) is the one named: by username or real name. */
function personIs(person, who) {
  return !!person && (exactly(who).test(person.username) || exactly(who).test(person.name));
}

/** Open a task on its own page (/T<n>) and wait for its title. */
async function openTask(world, task) {
  world.phorge = world.phorge || {};
  world.phorge.task = String(task.id);
  world.phorge.title = String(task.fields && task.fields.name || '');
  world.phorge.project = task.project ? task.project.name : world.phorge.project;
  await open(world, `/T${task.id}`);
  await actOrExplain('open the task', `T${task.id}`, async () => {
    await world.page.locator('.phui-header-view .phui-header-header').filter({ hasText: new RegExp(words(world.phorge.title)) }).first().waitFor({ state: 'visible', timeout: budget(world) });
  }, 'The task\'s page did not show its title: the account must be able to see the task.');
}

/**
 * A property of the open task's side panel ("Assigned To", "Authored By", "Project Tags", "Subscribers"): its text, or
 * ''. The panel shows each property under its name.
 *
 * @param {object} world
 * @param {string} name
 * @returns {Promise<string>}
 */
async function propertyOf(world, name) {
  const panel = world.page.locator('.phui-curtain-panel').filter({ has: world.page.locator('.phui-curtain-panel-header', { hasText: exactly(name) }) }).first();
  return tidy(await panel.locator('.phui-curtain-panel-body').first().innerText({ timeout: 2000 }).catch(() => ''));
}

/** What the open task's header says of its status and priority: "Open, Needs Triage", "Closed, Resolved". */
async function headerTag(world) {
  return tidy(await world.page.locator('.phui-header-view .phui-tag-view').first().innerText({ timeout: 2000 }).catch(() => ''));
}

// ---------------------------------------------------------------------------
// The comment form of a task: its actions ("Add Action..."), then "Set Sail for Adventure"
// ---------------------------------------------------------------------------

/** The comment form of the open task's page. */
function commentForm(world) {
  return world.page.locator('form[action*="/comment/"]').filter({ has: world.page.locator('textarea[name="comment"]') }).first();
}

/** The labels of the actions the comment form offers in its "Add Action..." menu: "Change Status", "Assign / Claim", … */
async function actionsOffered(world) {
  const select = commentForm(world).locator('select[aria-label="Comment Action Options"]').first();
  if (!(await select.count())) return [];
  return (await select.locator('option:not([disabled])').allInnerTexts()).map(tidy).filter((t) => t && !/^Add Action/i.test(t));
}

/** Add an action to the comment form from its "Add Action..." menu, and return its row. */
async function addAction(world, label) {
  const form = commentForm(world);
  const select = form.locator('select[aria-label="Comment Action Options"]').first();
  try {
    await select.waitFor({ state: 'visible', timeout: budget(world) });
    await select.selectOption({ label }, { timeout: budget(world) });
  } catch (err) {
    const offered = await actionsOffered(world).catch(() => []);
    throw friendly({
      action: 'add the action', target: label, cause: err,
      hint: offered.length ? `The comment form's "Add Action..." menu offers what the account may do: ${offered.join(', ')}.` : 'The task\'s page has no comment form with actions: the account may not edit the task.',
    });
  }
  const row = form.locator('.phui-comment-action').filter({ has: world.page.locator('.aphront-form-label', { hasText: exactly(label) }) }).first();
  await row.waitFor({ state: 'visible', timeout: budget(world) });
  return row;
}

/**
 * Type a name into a tokenizer (a row's, or a form's) and take the site's suggestion for it; with `only`, the tokens it
 * held are removed first (a tokenizer of one value, as the assignee's).
 */
async function pickToken(world, scope, text, only = false) {
  const page = world.page;
  const input = scope.locator('input.jx-tokenizer-input').first();
  await actOrExplain('choose', text, async () => {
    if (only) {
      for (let i = await scope.locator('.jx-tokenizer-token').count(); i > 0; i -= 1) {
        await scope.locator('.jx-tokenizer-token a.jx-tokenizer-x').first().click({ timeout: budget(world) });
      }
    }
    await input.click({ timeout: budget(world) });
    await input.pressSequentially(String(text), { delay: 30 });
    const hit = page.locator('.jx-typeahead-results a').filter({ hasText: new RegExp(words(text), 'i') }).first();
    await hit.waitFor({ state: 'visible', timeout: budget(world) });
    await hit.click();
    await scope.locator('.jx-tokenizer-token').filter({ hasText: new RegExp(words(text), 'i') }).first().waitFor({ state: 'visible', timeout: budget(world) });
  }, `The site suggests what an account may choose as you type: a person by their username, a project tag by its name; "${text}" must be one the site has.`);
}

/**
 * Submit the comment form ("Set Sail for Adventure") and wait for the site's answer. An action that changes nothing
 * makes the site ask what to do: with other actions or a comment, they are applied ("Apply Remaining Actions", "Post
 * Comment"); with nothing else, the step fails with what the site says. The task's page opens again, so what follows
 * reads it as it is now.
 */
async function submitComment(world) {
  const page = world.page;
  const form = commentForm(world);
  // The form's own answer, not one of the previews it asks for as actions are added and words typed (the same address,
  // with __preview__=1): a preview's answer is no sign that the change was made.
  const posted = () => page.waitForResponse((r) => r.request().method() === 'POST' && /\/comment\/?(\?|$)/.test(r.url())
    && !/(^|&)__preview__=1(&|$)/.test(r.request().postData() || ''), { timeout: budget(world) * 2 });
  let answer = posted();
  await actOrExplain('submit the comment form', 'Set Sail for Adventure', async () => {
    await form.locator('button[type="submit"]').filter({ hasText: /Set Sail for Adventure/i }).first().click({ timeout: budget(world) });
  }, 'The comment form is below the task\'s timeline; its button is "Set Sail for Adventure".');
  let text = await (await answer).text().catch(() => '');
  if (/aphront-dialog-view/.test(text)) {
    const dialog = page.locator('.jx-client-dialog .aphront-dialog-view, .aphront-dialog-view').filter({ hasText: /No Effect|Post as Comment|Empty Comment/i }).last();
    await dialog.waitFor({ state: 'visible', timeout: budget(world) });
    const said = tidy(await dialog.innerText().catch(() => ''));
    const go = dialog.locator('button[type="submit"]').filter({ hasText: /Apply Remaining Actions|Post Comment/i }).first();
    if (await go.count()) {
      answer = posted();
      await go.click();
      text = await (await answer).text().catch(() => '');
    } else {
      await dialog.locator('a, button').filter({ hasText: /Cancel/i }).first().click().catch(() => {});
      throw friendly({ message: `The site did not apply the action: "${said.slice(0, 300)}".`, hint: 'An action that changes nothing has no effect: the task has that value already.' });
    }
  }
  // The site reloads the task's page after a change: that is let finish before the page is opened again.
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  const id = world.phorge && world.phorge.task;
  if (id) await openTask(world, { id, fields: { name: world.phorge.title }, project: world.phorge.project ? { name: world.phorge.project } : null });
}

/** Choose an option of a select by its label (case and space aside), or fail with the options it has. */
async function chooseOption(world, select, text, what) {
  await select.waitFor({ state: 'visible', timeout: budget(world) });
  // A workboard's columns are marked: ● the task's own, ○ the others.
  const options = await select.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, label: (o.textContent || '').replace(/^[^\p{L}\p{N}]+/u, '').trim() })));
  const hit = options.find((o) => exactly(text).test(o.label));
  if (!hit) {
    throw friendly({ message: `There is no ${what} "${text}" to choose.`, hint: `The ${what}s offered: ${options.map((o) => o.label).filter(Boolean).join(', ') || 'none'}.` });
  }
  await select.selectOption(hit.value);
}

/** The curtain's action of the open task's page ("Edit Task", "Subscribe"…): its item. */
function curtainAction(world, label) {
  return world.page.locator('li.phabricator-action-view').filter({ has: world.page.locator('.phabricator-action-view-item', { hasText: exactly(label) }) }).first();
}

/** The project of the open task the scenario works in, as the managing account sees it. */
async function projectNow(world) {
  return findProject(world, world.phorge && world.phorge.project);
}

module.exports = {
  budget,
  escapeRegExp,
  exactly,
  words,
  tidy,
  actOrExplain,
  assertPresence,
  waitForValue,
  siteRoot,
  siteUrl,
  open,
  resolveUser,
  csrfOf,
  conduitWith,
  accountOf,
  currentAccount,
  sessionIs,
  currentUser,
  dropSession,
  submitLogin,
  loginSays,
  signInAs,
  apiContext,
  managerContexts,
  api,
  findProject,
  findTasks,
  taskNamed,
  remember,
  putAway,
  makeTask,
  taskNow,
  commentsNow,
  people,
  personIs,
  openTask,
  propertyOf,
  headerTag,
  commentForm,
  actionsOffered,
  addAction,
  pickToken,
  submitComment,
  chooseOption,
  curtainAction,
  projectNow,
  friendly,
};
