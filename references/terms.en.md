# Terms

[日本語](terms.md) | English

These are the names for the parts of a diagram. The documents, the page, the checker, and Claude's answers all use them. The "Model" column is the key in the model file. Its format is in [model.d.ts](model.d.ts).

![Names of the parts of a diagram](../docs/terms.en.png)

## What is drawn

| Term | 日本語 | Model | Meaning | Also called |
|---|---|---|---|---|
| **node** | 要素 | `nodes` | One thing in the diagram, such as a server, a DB, or a state | block, component |
| **box** | 箱 | `x` `y` `w` `h` | The rectangle drawn for a node. Use it for position, size, and contents | |
| **edge** | 線 | `edges` | The path of a message or a transition between two nodes | line, arrow, connector |
| **layout** | 配置 | `x` `y`, `route` `shift` `at` | The positions of boxes and edges. Adjust layout moves them | |
| **bend** | 曲げ方 | `route` | The directions an edge takes from box to box | path |
| **via** | 経由 | `via` | A node that an edge passes through, such as a load balancer | |
| **frame** | 枠 | `groups` | A rectangle around several nodes. Frames can be nested | group, boundary |
| **caption** | 添え書き | `sub` | Rows under the node name, such as the number of servers or the middleware | description |
| **role** | 役割 | `roles` | A job that a node does. Roles are listed in the box and colored while in use | function, duty |
| **value** | 値 | `show` | Data held by a node. Shown in the box, and changes with the steps | state, contents |
| **style** | スタイル | `styles` | A kind of look for boxes, edges, frames, and rows: color, background, width, dashes, bold | color, kind |
| **legend** | 凡例 | `legend` | The list of styles under the diagram | |

## What moves

| Term | 日本語 | Model | Meaning | Also called |
|---|---|---|---|---|
| **scenario** | シナリオ | `scenarios` | One story on the diagram, such as the normal case or an outage | case |
| **flow** | 流れ | `flows` | Work with a fixed internal order, such as one request or one worker. Named `A`, `B`, and so on | thread, lane |
| **step** | ステップ | `steps` | One move in a flow: one message or one transition. Referred to by number, such as `A3` | |
| **text** | 文言 | `text` | A few words for what a step does, shown next to the edge | label |
| **notes** | 補足 | `info` | Conditions or sources of a step, shown outside the diagram | |
| **order** | 順序 | `startAt`, `presets` | The steps of all flows in one sequence, such as `A1 → B1 → A2` | interleaving |
| **range** | 区間 | `'A3-A4'` | Consecutive steps of one flow | |
| **dependency** | 依存 | `after` | Cannot continue until a step of another flow is done | |
| **exclusion** | 排他 | `exclusive` | Cannot continue while another flow is inside a range | lock |
| **wait** | 待ち合わせ | | A dependency or an exclusion | synchronization |
| **interruption** | 割り込み | `watch` | A step of another flow that runs in the middle of a range | |
| **result** | 結果 | `result` | What is true after the last step | |
| **inconsistent** | 不整合 | `bad` | A wrong result | failure |

## How it is shown

| Term | 日本語 | Model | Meaning | Also called |
|---|---|---|---|---|
| **kind of diagram** | 図の種類 | `type`, `views` | Architecture, state, or sequence | view |
| **display** | 表示 | `display` | How many steps you see at once: Step by step, All, or Selected | mode |
| **combined display** | まとめた表示 | | All or Selected | overlay |
| **current step** | 現在のステップ | | The step each flow advanced to last | |
| **band** | 帯 | | The color around styled edges and boxes that marks the current step | highlight |
| **chapter** | 章 | `chapters` | Scenarios and headings for one part of a document. Chapters share the diagram | |

## While making one

| Term | 日本語 | Meaning |
|---|---|---|
| **model** | モデル | The data for the diagram and its scenarios, in `<topic>.model.mjs` |
| **check** | 検査 | Looking for mistakes in the model and for orders with an inconsistent result |
| **ERROR** | 誤り | A problem that has to be fixed before the HTML can be written |
| **CHECK** | 確認 | Something for a person to look at and decide |

## Pointing at a part of the diagram

Names and looks are easy to mix up. The key in the model, or the number of the step, is unambiguous.

- Move the node `db` out of the frame "Our network"
- Route the edge `aq` so that it does not cross the box `queue`
- Shorten the text of `A3`
- Make `A3-A4` and `B2` exclusive
