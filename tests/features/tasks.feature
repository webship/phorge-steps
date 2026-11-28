@tasks
Feature: One task, from its making to its close
  A member of the project makes a task and works it on its page: a comment, an assignee, a priority, a subscription, a
  project tag, a column of the workboard, its status up to resolved and back to open. Everything a scenario makes is
  named "Webship test …" and is put away after it.

  Scenario: A member creates a task in the project
    Given there is no task "Webship test create"
    And I am a logged in user with the "member" user
    When I create the task "Webship test create"
    Then the task should have the status "Open"
    And the task should be authored by "member"
    And the task should have the tag "Webship site"
    And the task should be in the column "Backlog"

  Scenario: A member works a task: a subscription, a comment, an assignee and a priority
    Given there is a task "Webship test work" in the project "Webship site"
    And I am a logged in user with the "member" user
    When I open the task "Webship test work"
    And I subscribe to the task
    And I add the comment "Checked on the test site" to the task
    And I assign the task to "member"
    And I change the priority of the task to "High"
    Then the task should show the comment "Checked on the test site" by "member"
    And the task should be assigned to "member"
    And the task should have the priority "High"
    And the task should be subscribed by "member"

  Scenario: A member tags a task and moves it on the workboard
    Given there is a task "Webship test board"
    And I am a logged in user with the "member" user
    When I open the task "Webship test board"
    And I add the tag "Documentation" to the task
    And I move the task to the column "In Progress"
    Then the task should have the tag "Documentation"
    And the task should be in the column "In Progress"
    When I open the workboard of the project "Webship site"
    Then the column "In Progress" should list "Webship test board"
    And the column "Backlog" should not list "Webship test board"

  Scenario: A member resolves a task and opens it again
    Given there is a task "Webship test close"
    And I am a logged in user with the "member" user
    When I open the task "Webship test close"
    And I change the status of the task to "Resolved"
    Then the task should have the status "Resolved"
    When I change the status of the task to "Open"
    Then the task should have the status "Open"

  Scenario: The sample task that was resolved shows its comment
    Given I am a logged in user with the "reader" user
    When I open the task "The greeting script ends without a newline"
    Then the task should have the status "Resolved"
    And the task should show the comment "Checked: the output ends with a newline now." by "member"
    And the task should be assigned to "owner"
