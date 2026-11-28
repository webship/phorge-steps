@must-fail
Feature: Assertions that must fail
  Each scenario asserts something that is not true on the test site: its last step must fail with the message its
  description announces, and a hint. The scenarios only read; tests/check-must-fail.js runs them.

  Scenario: A session that is not the account named
    Fails with: Expected to be logged in as "Member Test", but the session is "Reader Test" (reader).
    Given I am a logged in user with the "reader" user
    Then I should be logged in as "Member Test"

  Scenario: A session that is there
    Fails with: Expected no session, but the site answers for "Reader Test" (reader).
    Given I am a logged in user with the "reader" user
    Then I should not be logged in

  Scenario: A login that worked is not refused
    Fails with: Expected to see the login's message "incorrect", but it did not appear within
    Given I am not logged in
    When I log in with the "reader" user
    Then the login should be refused with "incorrect"

  Scenario: A status the task does not have
    Fails with: Expected the status "Resolved", but the task has "Open".
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should have the status "Resolved"

  Scenario: A priority the task does not have
    Fails with: Expected the priority "Low", but the task has "High".
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should have the priority "Low"

  Scenario: A comment the task does not have
    Fails with: Expected to see the comment "No such comment was ever written", but it did not appear within
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should show the comment "No such comment was ever written"

  Scenario: A comment by somebody else
    Fails with: Expected the comment "Seen on the test site: the greeting prints Helo." by "member", but it is by owner (Owner Test).
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should show the comment "Seen on the test site: the greeting prints Helo." by "member"

  Scenario: An assignee the task does not have
    Fails with: Expected the task to be assigned to "member", but it is assigned to nobody.
    Given I am a logged in user with the "reader" user
    When I open the task "The usage line spells greeting as greting"
    Then the task should be assigned to "member"

  Scenario: A tag the task does not have
    Fails with: Expected the task to have the tag "Documentation", but its tags are "Webship site".
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should have the tag "Documentation"

  Scenario: A column the task is not in
    Fails with: Expected the task in the column "Done" of Webship site, but it is in "In Progress".
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should be in the column "Done"

  Scenario: A subscriber the task does not have
    Fails with: Expected "reader" among the task's subscribers, but they are member (Member Test).
    Given I am a logged in user with the "reader" user
    When I open the task "The usage line spells greeting as greting"
    Then the task should be subscribed by "reader"

  Scenario: An author who did not make the task
    Fails with: Expected the task to be authored by "member", but it is by owner (Owner Test).
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then the task should be authored by "member"

  Scenario: An account that may not edit the task is not offered it
    Fails with: Expected to be able to edit the task, but the task's page does not offer it.
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then I should be able to edit the task

  Scenario: An account that may edit the task is offered it
    Fails with: Expected not to be able to change the status of the task, but the task's page offers it.
    Given I am a logged in user with the "member" user
    When I open the task "The greeting script says Helo instead of Hello"
    Then I should not be able to change the status of the task

  Scenario: A task the account may see is not refused
    Fails with: Expected to see the site's "You Shall Not Pass" for T
    Given I am a logged in user with the "member" user
    Then I should be refused the task "The release checklist of the greeting"

  Scenario: A task the list does not show
    Fails with: Expected to see the task "The usage line spells greeting as greting" in the list, but it did not appear within
    Given I am a logged in user with the "member" user
    When I open the task list "Assigned"
    Then the task list should show "The usage line spells greeting as greting"

  Scenario: A task the list shows
    Fails with: Expected not to see the task "The greeting script says Helo instead of Hello" in the list, but it is still on the page.
    Given I am a logged in user with the "member" user
    When I open the task list "Assigned"
    Then the task list should not show "The greeting script says Helo instead of Hello"

  Scenario: A card the column does not have
    Fails with: Expected to see the card of "The usage line spells greeting as greting" in the column "Done", but it did not appear within
    Given I am a logged in user with the "reader" user
    When I open the workboard of the project "Webship site"
    Then the column "Done" should list "The usage line spells greeting as greting"

  Scenario: A card the column has
    Fails with: Expected not to see the card of "The usage line spells greeting as greting" in the column "Backlog", but it is still on the page.
    Given I am a logged in user with the "reader" user
    When I open the workboard of the project "Webship site"
    Then the column "Backlog" should not list "The usage line spells greeting as greting"
