@lists
Feature: The lists of tasks, the search and the workboard
  The task application lists the tasks an account is assigned, has made or follows, the open ones and all of them; its
  search finds a task by its words; the project's workboard shows each task in its column.

  Scenario: The lists of a member
    Given I am a logged in user with the "member" user
    When I open the task list "Assigned"
    Then the task list should show "The greeting script says Helo instead of Hello"
    And the task list should not show "The usage line spells greeting as greting"
    When I open the task list "Authored"
    Then the task list should show "The usage line spells greeting as greting"
    And the task list should not show "The greeting script says Helo instead of Hello"

  Scenario: The search finds a task by a word of its title
    Given I am a logged in user with the "member" user
    When I search the tasks for "greting"
    Then the task list should show "The usage line spells greeting as greting"
    And the task list should not show "The greeting script says Helo instead of Hello"

  Scenario: The workboard of the sample project shows its open tasks, and with its closed ones all of them
    Given I am a logged in user with the "reader" user
    When I open the workboard of the project "Webship site"
    Then the column "Backlog" should list "The usage line spells greeting as greting"
    And the column "In Progress" should list "The greeting script says Helo instead of Hello"
    And the column "Backlog" should not list "The greeting script says Helo instead of Hello"
    And the column "Done" should not list "The greeting script ends without a newline"
    When I open the workboard of the project "Webship site" with its closed tasks
    Then the column "Done" should list "The greeting script ends without a newline"
