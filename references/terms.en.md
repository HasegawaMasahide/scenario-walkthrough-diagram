# Terms

[日本語](terms.md) | English

These are the names for the parts of a diagram. The documents, the page, the checker, and the agent's answers all use them. The "Model" column is the key in the model file. Its format is in [model.d.ts](model.d.ts).

![Names of the parts of a diagram](../docs/terms.en.png)

## What is drawn

| Term | 日本語 | Model | Meaning | Also called |
|---|---|---|---|---|
| **node** | ノード | `nodes` | One thing in the diagram, such as a server, a DB, or a state | box, block, component |
| **edge** | エッジ | `edges` | The path of a message or a transition between two nodes | line, arrow, connector |
| **group** | グループ | `groups` | A frame around several nodes. Groups can be nested | frame, boundary |
| **layout** | レイアウト | `x` `y`, `route` `shift` `at` | The positions of nodes and edges. Adjust layout moves them | |
| **route** | ルート | `route` | The directions an edge takes from node to node | path, bend |
| **via** | 経由ノード | `via` | A node that an edge passes through, such as a load balancer | |
| **label** | ラベル | `label` | The name of a node or a group | name |
| **sublabel** | サブラベル | `sub` | Rows under the label of a node, such as the number of servers or the middleware | caption |
| **role** | ロール | `roles` | A job that a node does. Roles are listed in the node and colored while in use | function, duty |
| **value** | 値 | `show` | Data held by a node. Shown in the node, and changes with the steps | state, contents |
| **style** | スタイル | `styles` | A kind of look for nodes, edges, groups, and rows: color, background, width, dashes, bold | color, kind |
| **legend** | 凡例 | `legend` | The list of styles under the diagram | |

## What moves

| Term | 日本語 | Model | Meaning | Also called |
|---|---|---|---|---|
| **scenario** | シナリオ | `scenarios` | One story on the diagram, such as the normal case or an outage | case |
| **task** | タスク | `tasks` | Work with a fixed internal order, such as one request or one worker. Named `A`, `B`, and so on. Not a to-do or an ECS task | flow, thread, lane |
| **step** | ステップ | `steps` | One move in a task: one message or one transition. Referred to by number, such as `A3` | |
| **text** | テキスト | `text` | A few words for what a step does, shown next to the edge | |
| **notes** | 補足 | `info` | Conditions or sources of a step, shown outside the diagram | |
| **order** | 順序 | `startAt`, `presets` | The steps of all tasks in one sequence, such as `A1 → B1 → A2` | interleaving |
| **range** | 区間 | `'A3-A4'` | Consecutive steps of one task | |
| **dependency** | 依存 | `after` | Cannot continue until a step of another task is done | |
| **exclusion** | 排他 | `exclusive` | Cannot continue while another task is inside a range | lock |
| **wait** | 待ち合わせ | | A dependency or an exclusion | synchronization |
| **interruption** | 割り込み | `watch` | A step of another task that runs in the middle of a range | |
| **result** | 結果 | `result` | What is true after the last step | outcome |
| **inconsistent** | 不整合 | `bad` | A wrong result | failure |

## How it is shown

| Term | 日本語 | Model | Meaning | Also called |
|---|---|---|---|---|
| **kind of diagram** | 図の種類 | `type`, `views` | Architecture, state, or sequence | view |
| **display mode** | 表示モード | `display` | How many steps you see at once. Step by step shows one at a time, All shows every step together, and Selected shows the steps you pick together | |
| **current step** | 現在のステップ | | The step each task advanced to last | |
| **highlight** | ハイライト | | The color around styled edges and nodes that marks the current step | band |
| **chapter** | 章 | `chapters` | Scenarios and headings for one part of a document. Chapters share the diagram | |

## While making one

| Term | 日本語 | Meaning |
|---|---|---|
| **model** | モデル | The data for the diagram and its scenarios, in `<topic>.model.mjs` |
| **AI model** | AIモデル | What the agent in the chat runs on, such as Sonnet or Opus. Always say "AI model", to keep it apart from the model of the diagram |
| **check** | チェック | Looking for mistakes in the model and for orders with an inconsistent result |
| **ERROR** | エラー | A problem that has to be fixed before the HTML can be written |
| **WARNING** | 警告 | Something for a person to look at and decide |

## Pointing at a part of the diagram

Labels and looks are easy to mix up. The key in the model, or the number of the step, is unambiguous.

- Move the node `db` out of the group "Our network"
- Give the edge `aq` a route that does not cross the node `queue`
- Shorten the text of `A3`
- Make `A3-A4` and `B2` exclusive
