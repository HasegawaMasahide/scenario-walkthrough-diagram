# Scenario-driven walkthrough diagrams

[日本語](concept.md) | English

A state diagram or an architecture diagram puts everything that can happen on one page. A reader who wants to know what happens in one particular case has to trace the lines in their head, in the right order. The more lines there are, the harder this gets.

A **scenario-driven walkthrough diagram** keeps the layout of the whole diagram fixed and highlights only the current step of the scenario you picked. You move one step at a time with a button, and you never lose track of where you are in the whole.

Paper and images cannot do this, so the diagram is an interactive HTML page. Building one by hand takes effort, but an AI can produce it as a single file from a specification or from code.

## Diagram, scenario, step

The page has three layers.

- **Diagram**: every transition or message that can happen. Once drawn, it does not move.
- **Scenario**: one story on the diagram. Choose edge cases, outages, and forbidden actions as well as the normal case.
- **Step**: one move in the story. That is one transition in a state diagram, and one message in an architecture diagram.

The diagram and the scenarios come from the same data. If they were written separately, a scenario could use an edge that the diagram does not have, and nobody would notice. With shared data, a program can catch it.

The check works the other way too. If no scenario uses an edge, either a scenario is missing or the edge is not needed.

## Four levels of emphasis

The emphasis shows where you are, where you came from, and where you are going.

| Level | Meaning | Appearance |
|---|---|---|
| Current | The step you are on | Thick line in color |
| Done | Already passed | Thin line in the same color |
| Ahead | Used later in this scenario | Normal line |
| Unrelated | Not used in this scenario | Faded, but still there |

Unrelated parts stay visible so that the reader keeps a sense of place. If they disappeared, each scenario would feel like a separate diagram.

## Matching an existing diagram

If there is already an architecture diagram, follow it. That means the layout, and also the sublabels such as server counts and middleware, the colors and dashes of the edges, and the groups. When a familiar diagram looks different, readers have to work out again which node is which. Before the first step, everything is shown at the same strength, so it reads like an ordinary diagram.

There is one conflict. If the original uses color for the kind of edge, such as HTTP or SQL, that color competes with the emphasis. Painting the current edge in another color would hide its kind. So the colors of styles never change, and a highlight in the color of the task goes around the edge and the node of the current step. The color of the edge tells you the kind, and the highlight tells you the current step.

## Touching up the layout

The AI chooses the positions of the nodes when it writes the model. The result is usually readable, but it may not match what people find easy to look at. Asking for changes in words, such as "a little to the right", tends to take many rounds.

So people can move nodes and edges on the page. The result is written back to the model and not kept in a separate place. If it were separate, the next change by the AI would either lose the touch-up or leave an old layout behind.

## What goes inside the diagram

The content of the current step (the event of a transition, or the content of a message) goes next to the highlighted edge. In a table outside the diagram, it would send the reader's eyes back and forth. When you move step by step, only the current one is shown, because a request and its response often use the same edge.

Conditions, points to look at, and elapsed time go outside the diagram. Values that belong to a node, such as a row in the DB or the number of queued jobs, go inside that node and change with the steps.

The roles of a node go inside the node too. An API server, for example, might list "Post API" and "List API". Roles are always visible, and a row is colored only while it is in use. Two scenarios that go through the same server can then be told apart by the role that is at work.

## Showing steps together

Moving one step at a time is good for following what happens. The price is that the reader has to remember how distant steps relate. So there are also views that overlay several steps.

- **All**: every step of the scenario. Use it to see the whole process, or for paper and images.
- **Selected**: only the steps you pick. Use it to explain a relation between separate steps in one picture, such as another write that slips in between a read and a write.

Once steps are overlaid, there is no current position. Instead, each edge carries a number and its text, and the values inside nodes show a change such as `¥100 → ¥120`. Values depend on the order of execution, so the page always states which order it used.

The more steps you overlay, the closer the picture gets to a static diagram, and the harder it is to read. A good sequence is to look at everything first, then pick the steps that matter, and finally go through them one at a time.

## Concurrent tasks

A state diagram usually has one current position. In an architecture diagram, several things run at once. If the steps form a single list, parallel work looks sequential.

So the steps are split by task. A **task** is a piece of work with a fixed internal order, such as one request or one worker. When task A and task B have their own buttons, the reader can try different interleavings.

Take a product page view (5 steps) that overlaps with a price update (4 steps). There are 126 possible orders, and 12 of them leave the old price in the cache. It happens when the update finishes both its DB write and its cache delete after the view has read the DB and before the view has written the cache. Even with nine steps, this is hard to spot in a written specification.

A program can enumerate the orders, so nobody has to try all 126. The diagram is for replaying an order that was found and seeing why it breaks.

## Waits

Once the tasks are separate, you have to write down how they depend on each other. A worker cannot start until a job is in the queue. Without that rule, the diagram would replay orders that can never happen.

There are two kinds of wait.

- **Dependency**: cannot continue until a particular step of another task is done. Example: the worker cannot take a job before it is queued.
- **Exclusion**: cannot continue while another task is inside a particular range. Example: the update cannot write the DB between the moment the view reads the price and the moment it caches it.

A waiting task looks different in the diagram, and the next edge says what it is waiting for.

The price example can be described as a missing exclusion. Make the range in the view and the DB write in the update exclusive, and all 12 inconsistent orders disappear. In a review, then, the question to ask is whether the diagram needs another wait. A lock is not the only way to implement one. The diagram shows which order has to be protected, and how to protect it is a separate decision.

## Which diagram shows what

The same data can produce several kinds of diagram. Switching between them keeps your position. The switch is a single toggle, so pressing the same spot flips back and forth and you can compare two diagrams of the same moment without moving the mouse.

| Diagram | One step is | Easy to see | Hard to see |
|---|---|---|---|
| State | One transition | The current state and what can come next | Exchanges between several actors |
| Architecture | One message | What is running where right now | The order so far |
| Sequence | One message | What happened in which order, and what overlapped | The overall structure |

For concurrent tasks, have both the architecture and the sequence diagram. Use the first to see where things are and the second to check the order.

## Where it does not fit

- A process with only one path. A static diagram or a numbered list is enough.
- Diagrams with more than about 15 nodes. Emphasis does not make them readable, so split them. The number is a rule of thumb.
- A step is treated as something that cannot be interrupted. If an interruption between a query and its response matters, split it into two steps.
- The enumeration covers only what is in the model. Confirm in the code and with tests that the implementation matches.

## Where the idea came from, and related work

The idea of playing a diagram by scenario and step did not start here.
It came from a post on social media. The author had asked an AI to write a state diagram as HTML and to switch the highlighted part by scenario and step.
We have not been able to find that post again. It was probably by someone trying out architecture-diagram-skill, listed below. If you know the post, please open an [issue](https://github.com/HasegawaMasahide/scenario-walkthrough-diagram/issues).

Tools that play a diagram:

- [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill): an agent skill that makes an architecture diagram in HTML. You pick a scenario tab and it plays step by step. Its first commit is from May 2026, more than half a year before this skill.
- [archify](https://github.com/tt-a1i/archify): an agent skill that makes interactive diagrams from descriptions, plans, and code. It can play parts of a diagram in the order of an explanation.
- [prototype in mattpocock/skills](https://github.com/mattpocock/skills/blob/main/docs/engineering/prototype.md): an agent skill that makes an HTML page for testing a state model. It lists the buttons to press for each scenario.
- [Flows in IcePanel](https://docs.icepanel.io/features/flows): part of a service for managing architecture diagrams. It highlights one step at a time on a diagram you have already drawn.

Tools that search every order:

- Model checking: a family of methods that search all the states a system can reach. Running through every order, as this skill does, is a very small version of it. Dedicated tools such as [TLA+](https://lamport.azurewebsites.net/tla/tla.html) can verify far more.
- [statechart](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/statechart/SKILL.md): a skill that checks a TLA+ model, draws it as a Mermaid state diagram, and reports the shortest paths to a bug.

Ideas:

- The [dynamic diagram](https://c4model.com/diagrams/dynamic) of the C4 model: numbered interactions on top of an architecture diagram.
- [Using Claude Code: The unreasonable effectiveness of HTML](https://claude.com/blog/using-claude-code-the-unreasonable-effectiveness-of-html) by Thariq Shihipar: why it helps to have an AI explain things in HTML.

What this skill adds is that concurrent work can be advanced separately, and that the broken orders found by the search can be played back on the same diagram right away.
