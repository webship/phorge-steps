'use strict';

// Logging in and out, and the session's account.
//
// The site logs in on one form (the username or the email address, and the password: "Log In"), checks the new session
// on a page of its own and opens the page asked for; it keeps the session in its cookies, and logs out from its account
// menu (the person's picture, top right): "Log Out", which asks "Are you sure you want to log out?". The session's
// account is the one the site's Conduit API names for the browser's own cookies (user.whoami), so a step never guesses
// it from the page.

const { Given, When, Then, After, AfterAll } = require('@cucumber/cucumber');
const { friendly } = require('webship-js/tests/step-definitions/webship');
const h = require('./phorge-helpers');

/**
 * Log in as an account of the users registry (cucumber.js, worldParameters.users), or keep its session when it is the
 * browser's already.
 *
 * Example #1: Given I am a logged in user with the "member" user
 * Example #2: Given we are a logged in user with the "owner" user
 * Example #3: And I am a logged in user with the "reader" user
 * Example #4: And we are a logged in user with the "stranger" user
 * Example #5: Given we are a logged in user with the "member" user
 */
Given(/^(I am|we are) a logged in user with the "([^"]*)" user$/, async function (_who, handle) {
  await h.signInAs(this, handle);
});

/**
 * Log in through the form as an account of the users registry: a new session, whatever the browser held.
 *
 * Example #1: When I log in with the "member" user
 * Example #2: When log in with the "reader" user
 * Example #3: And I log in with the "owner" user
 * Example #4: And log in with the "stranger" user
 * Example #5: When we log in with the "member" user
 */
When(/^(I |we )*log in with the "([^"]*)" user$/, async function (_who, handle) {
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.submitLogin(this, user.username, user.password);
  const result = await h.waitForValue(() => h.currentAccount(this), (me) => h.sessionIs(this, me, user), h.budget(this));
  if (!result.ok) {
    const said = await h.loginSays(this);
    throw friendly({ message: `Logging in as "${handle}" (${user.username}) did not work${said ? `: the site says "${said}"` : ''}.`, hint: 'Check the account\'s username and password in worldParameters.users of cucumber.js, and that the account exists on the site and is enabled.' });
  }
});

/**
 * Log in through the form with a username and a password that need not be right: the step asserts nothing, a refusal
 * is read by the steps after it.
 *
 * Example #1: When I log in as "member" with the password "not-the-right-password"
 * Example #2: When log in as "nobody" with the password "dD.123123ddd"
 * Example #3: And I log in as "reader" with the password "not-the-right-password"
 * Example #4: And log in as "nobody" with the password "dD.123123ddd"
 * Example #5: When we log in as "member" with the password "not-the-right-password"
 */
When(/^(I |we )*log in as "([^"]*)" with the password "([^"]*)"$/, async function (_who, username, password) {
  await h.dropSession(this);
  await h.submitLogin(this, username, password);
});

/**
 * Start with no session: the browser forgets its cookies.
 *
 * Example #1: Given I am not logged in
 * Example #2: Given we are not logged in
 * Example #3: And I am not logged in
 * Example #4: And we are not logged in
 * Example #5: Given I am not logged in
 */
Given(/^(I am|we are) not logged in$/, async function (_who) {
  await h.dropSession(this);
});

/**
 * Log out from the account menu (the person's picture, top right): its "Log Out", then "Log Out" again in the dialog
 * that asks whether to.
 *
 * Example #1: When I log out
 * Example #2: When log out
 * Example #3: And I log out
 * Example #4: And log out
 * Example #5: When we log out
 */
When(/^(I |we )*log out$/, async function (_who) {
  const page = this.page;
  if (!page.url().startsWith(h.siteRoot(this)) || /\/auth\/|\/logout\//.test(page.url())) await h.open(this, '/');
  await h.actOrExplain('log out', 'the account menu', async () => {
    await page.locator('a.phabricator-core-user-menu[href^="/p/"]').first().click({ timeout: h.budget(this) });
    await page.locator('a[href="/logout/"]').first().click({ timeout: h.budget(this) });
    const dialog = page.locator('form[action="/logout/"]').first();
    await dialog.locator('button[type="submit"]', { hasText: /Log Out/i }).first().click({ timeout: h.budget(this) });
    await page.waitForLoadState('domcontentloaded').catch(() => {});
  }, 'Logging out is the account menu\'s (the person\'s picture, top right) "Log Out", then "Log Out" in the dialog that asks whether to.');
  const result = await h.waitForValue(() => h.currentAccount(this).then((me) => me || false), (me) => me === false, h.budget(this));
  if (!result.ok) throw friendly({ message: 'Logging out did not end the session.', hint: 'The site still answers for an account after its Log Out.' });
});

/**
 * The session is this account's: its real name ("Member Test") or its username.
 *
 * Example #1: Then I should be logged in as "Member Test"
 * Example #2: Then should be logged in as "reader"
 * Example #3: And I should be logged in as "Owner Test"
 * Example #4: And should be logged in as "stranger"
 * Example #5: Then we should be logged in as "Member Test"
 */
Then(/^(I |we )*should be logged in as "([^"]*)"$/, async function (_who, who) {
  const wanted = String(who).toLowerCase();
  const result = await h.waitForValue(() => h.currentAccount(this), (me) => !!me && (me.name.toLowerCase() === wanted || me.username.toLowerCase() === wanted), h.budget(this));
  if (!result.ok) {
    throw friendly({ message: `Expected to be logged in as "${who}", but the session is ${result.value ? `"${result.value.name}" (${result.value.username})` : 'nobody\'s'}.`, hint: 'The session\'s account is the one the site\'s Conduit API names for the browser\'s cookies (user.whoami).' });
  }
});

/**
 * There is no session: the site answers no account for the browser's cookies.
 *
 * Example #1: Then I should not be logged in
 * Example #2: Then should not be logged in
 * Example #3: And I should not be logged in
 * Example #4: And should not be logged in
 * Example #5: Then we should not be logged in
 */
Then(/^(I |we )*should not be logged in$/, async function (_who) {
  const me = await h.currentAccount(this);
  if (me) throw friendly({ message: `Expected no session, but the site answers for "${me.name}" (${me.username}).`, hint: 'A refused login leaves no session; Log Out ends one.' });
});

/**
 * The login was refused with the site's message.
 *
 * Example #1: Then the login should be refused with "Username or password are incorrect."
 * Example #2: Then the login should be refused with "incorrect"
 * Example #3: And the login should be refused with "Username or password are incorrect."
 * Example #4: And the login should be refused with "are incorrect"
 * Example #5: Then the login should be refused with "Username or password"
 */
Then(/^the login should be refused with "([^"]*)"$/, async function (message) {
  await h.assertPresence(this.page.locator('.phui-info-severity-error').filter({ hasText: new RegExp(h.words(message), 'i') }), null, {
    label: `the login's message "${message}"`,
    hint: 'A refused login comes back to the login form with an error: "Username or password are incorrect."',
    timeout: h.budget(this),
  });
  const me = await h.currentAccount(this);
  if (me) throw friendly({ message: `The login was refused, but the site answers for "${me.name}".`, hint: 'A refused login leaves no session.' });
});

// The tasks a scenario made are put away after it, as the managing account: Phorge destroys nothing through its web
// pages or its API, so each is closed as Invalid and renamed "Webship test (put away) …"; the site's tidy destroys them.
After(async function () {
  const made = this.phorge && this.phorge.made;
  if (!made || !made.size) return;
  for (const [id, title] of made) {
    await h.putAway(this, id, title).catch((e) => console.warn(`[phorge-steps] the task T${id} the scenario made could not be put away: ${h.tidy(e && e.message).slice(0, 300)}`));
  }
  made.clear();
});

// The run's API clients end with it.
AfterAll(async function () {
  await h.managerContexts.dispose();
});
