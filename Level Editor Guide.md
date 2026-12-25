# Level Editor Guide
Disclaimer: This is written by AI.

Each section is a sequence of steps: **what you press → what you do → what happens**. Keys only work while the level is paused (not playtesting) and no popup is open, unless stated otherwise. Experienced builders can jump to the [keybind summary](#10-keybind-summary). Every key can be changed in **Settings → Keybinds**; this guide uses the default keys.

---

## 1. Camera & Mouse

| Input | Result |
|---|---|
| Left-drag / middle-drag | Pan the camera |
| Right-drag | Rotate the camera |
| Mouse wheel | Zoom in/out |
| **Shift+arrows** (held) | Pan the camera |
| **Ctrl+arrows** (held) | Rotate the camera |
| **Alt+↑** / **Alt+↓** (held) | Zoom in/out |
| **[** | Reset the camera: moves the point it orbits around back to Z = 0 and centres on it (not on the player), unrotated, at the level's zoom |
| **]** | Popup to type an exact camera X/Y (the view direction is kept) |

The camera keys move the camera smoothly while held and stop as soon as you let go of the arrow or the modifier. On Mac, Ctrl+arrows are taken by the system, so rebind them in **Settings → Keybinds**.

---

## 2. Placing, Selecting, Deleting

The **Draw** tool (pencil) is active by default.

| You do | With nothing selected | With a block selected |
|---|---|---|
| Left-click empty space | Places a new block of the current type, at **Current Z** | Deselects (click again to place) |
| Left-click a block | Selects it (gizmo appears) | Selects that block instead |
| Right-click a block (no drag) | Deletes it | Deletes it |

- **Erase** tool (eraser icon): left-click deletes blocks until you switch back to Draw.
- **Shift+N** deselects, same as clicking empty space.
- **X** deletes the selected block.
- While a multiselection is selected, clicking one of its blocks keeps the whole multiselection selected (see [Multiselect](#multiselect-m)).
- **Ctrl+click** (**Cmd+click** on Mac) a block → adds it to a multiselection (see [Multiselect](#multiselect-m)). Ctrl+clicking empty space does nothing; it doesn't place a block.
- **Choose the block type** with the left toolbar column (see [Block Types](#block-types)) or by holding **A**:
  - With a block selected, picking a type **changes that block** to the new type.
  - New blocks always use the last type picked.
- **Hold A** → a 4×4 grid appears → hover a tile to preview it on the selected block → release A to apply it (one undo step). Release without hovering a tile to change nothing.
  - The arrow keys also move the highlight: the first press highlights row 2, column 2 (Resize), later presses move it and stop at the grid's edges. Releasing A picks the highlighted tile, same as hovering it.

### Block Types

| Type | When the player touches it |
|---|---|
| Cube | Solid block (or a death block, see section 9) |
| Tip | Shows its text in a popup, then disappears |
| Bounce | Launches the player; a taller block bounces harder |
| Checkpoint | Saves the respawn point |
| Spike | Kills the player |
| Resize | Sets the player's size to the block's size |
| Direction | Pushes the player in the direction the block faces |
| Gravity | Rotates gravity to match the block's rotation |
| Grapple | Switches the player to grapple mode (rope) |
| Finish | Completes the level |
| Reset | Resets player state; choose what with its gear button (section 9) |
| Shrink | Halves the player's size, then disappears |
| Grow | Doubles the player's size, then disappears |
| Control | Switches the player to control mode (move with left/right); set Platformer Friction with its gear button (section 9) |
| Power | Gives unlimited jumps |
| Teleport | Moves the player to the `X, Y` written in the block's text |

### Current Z
The **Current Z** textbox (top toolbar) is the depth new blocks are placed at.
- Type a value → Enter → new blocks now spawn at that Z.
- Select a block → press **0** → that block moves to Current Z.
- Only blocks at Z = 0 collide with the player. Anything else is decoration (unless the level uses **3D Physics**, section 8).

---

## 3. Moving & Shaping a Block

Select a block → pick a tool → drag the gizmo.

| Key | Tool | Drag result |
|---|---|---|
| **T** or **G** | Move | Moves the block |
| **S** | Scale | Resizes the block. Press **S** again to cycle the scale lock (below) |
| **R** | Rotate | Rotates the block. Press **R** again to show/hide the X/Y axes. Dragging steps 15° × (**Editor Snap** ÷ 8), so 15° at the default snap of 8, 30° at 16 and 7.5° at 4; a snap of 1 or off turns free |
| **F** | Putty | Drag an end point to stretch and turn the block, or drag its line to move it. Hold **Shift** while dragging an end to keep the angle and only change the length |
| Hold **Q** | Drag-move | Grab any block under the cursor and slide it, no selection needed |

- **Duplicate:** **D** → a copy appears one block above the original, and the copy is selected.
- **Repeat a duplication:** hold **Shift** (either one) and drag a block with the Move gizmo → a copy is left behind at the start point. Then press **D** → another copy appears at that same offset. Repeat as needed: every **D** keeps stepping by the same offset, because selecting the new copy doesn't forget it. The offset goes back to one block above (16 units up) when you select or deselect a block yourself: clicking a block, clicking a grouped block, clicking off, or deselecting with the keybind.
- **Copy colour:** select block A → **Shift+click** block B → B gets A's colour, opacity and death-block setting. Only a real click copies: Shift is also a drag modifier (putty angle lock, duplicate-while-dragging), so letting go over another block at the end of a gizmo drag, a putty drag or a camera drag copies nothing.
- **Flip:** press **B** → overlay shows *Flip (Pending)* → press **B** (flip vertical: upside down) or **N** (flip horizontal: mirrored left-right). Any other key cancels the flip.
  - A flip turns the block for real, so its **effect** flips with its picture: a flipped Direction block pushes the way its arrow now points, a Gravity block pulls the way it now faces, and an upside-down Spike kills on the side its spikes are on. Sizes never change. (Power blocks are the exception — their bolt has no mirror image, so they only flip visually, which changes nothing about what they do.)
- **Intangible:** **K** → turns **Intangible** on/off for the selected block (section 9).
- **Exact position:** with a block selected, type `X, Y, Z` into the coordinates box → Enter.

### Scale lock
1. Pick the Scale tool (**S**).
2. Press **S** again → cycles *Scale (Unlocked)* → *Scale (Locked XY)* → *Scale (Locked XYZ)*. The overlay shows the current state whenever the Scale tool is active and no other editor action is running.
3. With a lock on, dragging one axis of the gizmo, or scaling with the arrow keys, scales all the locked axes by the same factor, relative to the size when the drag or arrow press started.

The lock for single blocks is one editor-wide setting: it stays the same across selections until you cycle it. A multiselection's lock starts *Unlocked* each time it's selected (section 6).

### Custom rotation pivot
1. Select a block (or a multiselection).
2. Press **.** → overlay shows *Set Pivot*.
3. Click anywhere (a left click that doesn't drag — pan or orbit the camera as much as you like first, the pivot stays armed and nothing is placed) → an orange marker appears there, snapped the same way block placement is: on grid snap it lands on the grid at your snap size, on Vertex, Centre or Vertex-Edge snap it jumps to the nearest block vertex, end-centre or edge point in range (and otherwise stays exactly where you clicked).
4. Press **R** and rotate → the selection spins around the marker.

The pivot stays for further rotations. It's removed when you leave Rotate for another tool, when you deselect, select another block, or finish a move/scale/putty drag with the mouse (arrow keys keep it), and when the block you placed it on is deleted — so an undo that rebuilds that block clears the pivot too. The marker is hidden while a playtest is running, since playing deselects everything, and comes back when you pause or stop.

With a multiselection selected, **.** works the same way, and the whole selection box re-centres on the marker: the selection then rotates, and also scales and moves, relative to the marker for the rest of that transform. Placing it closes off the edits made so far as their own undo step.

### Arrow keys
Select a block (or a multiselection, or hover a block with Hover Preview on) → pick a tool → press **←/→/↑/↓** → the block is edited with that tool, one step per press. Holding the key repeats the step.

| Tool | 2D (default) | 3D (**Tab**) |
|---|---|---|
| Move | **←/→** move along X, **↑/↓** along Y | **↑/↓** move along Z (**↑** = towards the default camera). **←/→** do nothing |
| Scale | **←/→** scale X, **↑/↓** scale Y | **↑/↓** scale Z. **←/→** do nothing |
| Rotate | **←/→** rotate around Z (**→** = clockwise). **↑/↓** do nothing | **←/→** rotate around Y, **↑/↓** around X |
| Putty | Moves the selected end point along X/Y | **↑/↓** move it along Z. **←/→** do nothing |

- **Step size:** Move, Scale and Putty step to the next snap line (**Editor Snap**). Rotate turns by the same step as dragging the gizmo — 15° × (**Editor Snap** ÷ 8), so 15° at the default snap of 8, 30° at 16 and 7.5° at 4 — or 1° at a snap of 1, measured from the angle the block is already at rather than onto whole multiples. Scale can't shrink below one step.
- **Snap 0 (free placement):** holding an arrow glides Move/Scale/Putty smoothly (16 units per second, in 1/32-unit steps) from press to release; a tap moves one 1/32 step. Rotate still steps.
- **Arrow Keys Fine Control** (**Settings → Level Editor**, off by default): arrows step 1 unit (1° for Rotate) instead of following the snap. Mouse snapping is unaffected.
- **Tab** switches between 2D and 3D for every tool. While 3D is on, the overlay shows *3D Arrow Keys*. It turns off by itself whenever nothing is selected or hover-previewed (saving and pressing **Play** both deselect).
- **Putty:** the arrows move one end point, drawn in a darker colour. **Shift+Tab** switches to the other end.
- **Rotate** spins around the custom pivot (above) if one is set.

### Saved Groups
Saved groups are copied blocks that are kept between levels. They keep [stored-group](#stored-groups) nesting: pasting recreates the stored groups (a paste that is a single group selects that group).

| Key | Result |
|---|---|
| **Ctrl+Alt+C** | Copy to Saved Groups: saves the selected block, or the selected multiselection, as a new group at the front of the list. Up to 16 groups are kept: saving more deletes the last one in the grid |
| **Ctrl+Shift+V** | Paste from Saved Groups: opens a translucent grid of group thumbnails (below) |
| **Ctrl+Alt+V** | Paste Latest Saved Group: pastes the first group in the grid without opening it |

1. Select a block or a multiselection → **Ctrl+Alt+C** → the group is saved with a thumbnail: a front-on picture of only its blocks.
2. In any level, **Ctrl+Shift+V** → click a tile → the group is pasted.
3. The pasted blocks are centred on the camera's orbit point at **Current Z**, shifted to stay on the grid, and selected as a multiselection (a single block is just selected), ready to move. The paste is one undo step.

**In the grid:**
- Drag a tile onto another to move it there. The first tile is the one **Ctrl+Alt+V** pastes.
- Pencil button → *Edit as level* (below). Trash button → deletes that group straight away.
- **Delete All** → asks for confirmation, then deletes every group.

Very long groups have their long side squashed in the thumbnail so they stay readable. If only one or two blocks are far longer than the rest, they're cut off at the thumbnail's edge instead.

**Edit as level:**
1. Pencil button on a tile → the group opens as its own level (its stored groups shown), with the current level's theme and properties and the player standing on top of it. The overlay shows *Editing Saved Group (exit returns to level)*.
2. Edit it as normal. Saving (**Ctrl+S**, the save icon or autosave) writes the blocks back to the group (stored groups included) and retakes its thumbnail.
3. **Esc** / **E** → asks to save if there are unsaved changes, then returns to the level you were editing, with its unsaved changes, undo history and camera kept.

The pencil button is hidden while editing a group, so groups can't be opened from inside another group. Teleport destinations aren't shifted when a group is pasted somewhere else (same as **D**).

---

## 4. Undo, Save, Exit

| Key | Result |
|---|---|
| **Ctrl+Z** / **Ctrl+Shift+Z** | Undo / redo. Ignored while a mode (Multiselect's Box Select, etc.) is active, except Fast/Thin/Draw Build, where both work (section 6). Finish it with **C** or cancel it with **V** first. With a multiselection selected, it's deselected first (its changes are kept), then the undo/redo happens |
| **Ctrl+S** or save icon | Save. The camera and zoom stay where they are, and blocks aren't reset (during a playtest, their start positions are saved). A selected multiselection keeps its changes |
| **Esc** or **E** | Exit the editor (asks to save if you have unsaved changes) |
| Eye icon | Save Screenshot: downloads a 1280×720 image of the current view |
| Gear icon | Open Settings. **Esc** always closes it; **E** closes it unless a slider, checkbox or text field has focus |

**Undo steps:**
- Back-to-back moves of the same block (gizmo drags, **Q** drag-move, arrow presses and glides) undo as one step. Any other edit, moving a different block, or saving starts a new step.
- Arrow edits with Scale, Rotate or Putty on one block merge the same way, one step per tool.
- Everything done to a multiselection between selecting and deselecting it is one step (section 6).

Autosave can be turned on in **Settings → Level Editor → Autosave**.

---

## 5. Playtesting

| Button / key | Result |
|---|---|
| **Play** (▶) | Starts the level. If the run was paused, it continues where it stopped. Clicking it while the run is already playing does nothing, so a stray click can't throw the run away: use **Restart** (⏪) to start over |
| **Pause** (⏸), or **Esc** / **E** while playing | Freezes the run and gives back the editor tools; camera moves to the player |
| **Restart** (⏪) | Everything goes back to its start position, checkpoint cleared, run paused; the next **Play** starts fresh. A checkpoint set as the start position (below) stays set, so the player goes back to it and the camera follows |

While playing: **A/D** or arrows move, **Space/W/↑/Enter** jump, **R** restarts the run, **C** respawns at your last checkpoint.

The editor's mouse tools are inert while a run is playing: an armed build tool, Cut Out, Chain stage or pivot placement doesn't act on a gameplay click, and doesn't swallow it either, so the grapple and the rest of the controls keep working. The mode is still waiting where you left it when you pause. **Q** drag-move is the exception and still drags blocks mid-run.

The palette command *Play Without Camera Lock* starts the same run but keeps the editor camera and ignores the mouse (section 6).

While paused, the first time you select, hover-preview (Hover Preview on), grab with **Q**, or box-select-and-transform a block (or the player) that the run moved, it jumps back to its start position and start state (e.g. the player's mode) before you edit it, so edits and saves never keep where the run left it. Objects you don't touch stay where the run left them, and **Play** continues the run.

### Start from a checkpoint (temporary)
1. Select a **Checkpoint** block.
2. Click its **Set as start position** button (play icon).
3. Press **Play** → you spawn at that checkpoint. **R** while playing also respawns you there.

This is never saved with the level. It survives **Restart** (⏪) as well, so every run starts there until you leave the level, which clears it.

---

## 6. Modes

Only one of these can be active at a time. The top-right overlay shows which one. **V** always cancels the active mode. With no mode active, **V** turns off a toggle instead (section 7).

### Command Palette (P)
1. **P** → a translucent popup opens with a search bar and a list of commands (alphabetical when the search is empty).
2. Type to filter → the closest matches move to the top. Case doesn't matter, and small typos (e.g. *tihn*) are still found.
3. **↑ / ↓** → move the highlight. **Enter** (or click) → run the highlighted command. **Esc** or clicking outside → close.
4. Hover a command → a short description of what it does appears.

Fast Build, Thin Build, Draw Build, Chain, Cut Out, Hover Preview, Set Editor Snap, Manage Layers, Arrow Keys Fine Control, Grid, Debug Mode, Teleport Block Visualizer, Player Route, Reset Editor State and Play Without Camera Lock have no key of their own, so they're run from the palette. The palette also lists the other press-once editing keys except the basics (tools, undo/redo, confirm/cancel, delete, save, exit): e.g. Duplicate, Toggle Intangibility, Flip Horizontal, Reset Camera. Running one does exactly what its key does. Held keys (**A**, **Q**, **Shift**) aren't listed. Commands that switch something on and off start with *Toggle*.

*Toggle Arrow Keys Fine Control*, *Toggle Grid* and *Toggle Debug Mode* flip and save the matching setting (**Arrow Keys Fine Control**, **Show Grid**, **Debug Mode**), same as its Settings checkbox. Debug Mode shows/hides hitboxes straight away, and while it's on, runs don't count as verified.

*Toggle Teleport Block Visualizer* is the exception: it only shows/hides the teleport lines for this editing session and leaves the **Teleport Block Visualizer** checkbox (**Settings → Graphics → Developer Tools**, off by default) as it is. The checkbox draws a thin cyan line from the centre of every teleport block to where it sends you, in the editor and while playing, and like Debug Mode it stops runs counting as verified. A teleport with a blank or unreadable destination draws no line, and a `#` in a coordinate keeps the block's own value for that axis, so the line only spans the axes that change. Leaving the level puts the lines back to whatever the checkbox says.

*Toggle Player Route* draws a thin gold line through the player's position on every physics tick, so you can see the exact path a run took. It has no setting of its own: it starts off in every level, and turning it on starts a fresh, empty route. Points are recorded only while a run is actually playing, so nothing is recorded or drawn while you edit, and nothing at all is recorded while the command is off. Restarting (**R**, the rewind button, or dying without a checkpoint) leaves the route you just drew on screen, so you can study where the attempt went while the level sits at its start; it's replaced by the new route on the first tick the new attempt actually plays, not on the restart itself. Respawning at a checkpoint keeps the route, but throws away the try that failed: the line is cut back to where you first touched that checkpoint, so every dead end out of it disappears and what stays is the approach plus the attempt that actually carried on. Touching the same checkpoint again later doesn't move that cut point, and each checkpoint keeps its own, so cutting back to a later one leaves an earlier one's intact. A run that touches a checkpoint and never dies is left exactly as recorded. Teleport blocks draw a straight segment across the jump the same way. A very long run keeps its whole shape rather than stopping: past about nine minutes of ticks the route keeps every other point and records half as often, and does so again each time it fills up. Turning the command off frees the line, and leaving the level or loading another one turns it off.

*Reset Editor State* puts the editor back to how entering the level leaves it, without touching the level itself. It cancels whatever mode is running (Fast/Thin/Draw Build, Chain, Cut Out, the block-type picker), though a selected multiselection is confirmed rather than undone, so group edits are kept. It then clears a pending flip, held keys, **Q** drag-move, Force Build, Hover Preview, 3D Arrow Keys, the Erase tool, the putty arrow end and axis, snap (back to Off) and the scale lock (back to Unlocked), deselects everything with its gizmo, custom pivot and duplicate offset, and sets **Current Z** back to 0, the block type back to Cube and the tool back to Move. Hitboxes and the teleport lines go back to what their settings say, and the player route goes back to off. Your saved **Settings → Level Editor** values (snap size and the rest), the camera, the level's blocks and properties, and the undo history are all left alone, so an unwanted reset can't be undone but costs nothing either. It does nothing while a run is playing or a popup is open. Leaving the level editor runs the same reset, so every tool, mode and toggle (snap included) starts fresh the next time you open a level.

*Play Without Camera Lock* starts a playtest exactly like **Play** (section 5) — same physics, same temporary start position — with two differences: the camera stays exactly where you left it instead of locking onto the player, and the mouse does nothing for gameplay. The view isn't recentred, the zoom isn't reset, a gravity block doesn't roll it, and orbiting stays on, so you can keep moving the camera around while the run plays. Everything is keyboard-only: cube and platformer play as normal from the keys, and the player still turns into a spider where the level says so, but its grapple never fires because clicking no longer reaches the player. A run played this way never counts as verified. The unlocked camera lasts for that run only: pausing or restarting ends it, and the next **Play** locks the camera onto the player again.

*Set Editor Snap* opens a popup to type an exact **Editor Snap** size (0 is free placement), saved like the Settings box. The textbox is focused with its value selected as soon as the popup opens, so you can type straight over it, and **Enter** confirms.

**Fast searches:** typing one of these exactly always puts its command at the top:

| Type | Runs |
|---|---|
| `afc` | Toggle Arrow Keys Fine Control |
| `ch` | Chain |
| `co` | Cut Out |
| `dw` | Toggle Fast Build: Draw |
| `fd` | Toggle Fast Build: Full |
| `hp` | Toggle Hover Preview |
| `ml` | Manage Layers |
| `pwc` | Play Without Camera Lock |
| `res` | Reset Editor State |
| `ses` / `snap` | Set Editor Snap |
| `tdm` | Toggle Debug Mode |
| `tgd` | Toggle Grid |
| `tn` | Toggle Fast Build: Thin |
| `tpr` | Toggle Player Route |
| `ttv` | Toggle Teleport Block Visualizer |

Besides typing the start of a name, you can type the first letters of its words (`co`, `hp`) or a few of its letters in order (`fd`, `tn`).

### Multiselect (M)
Edits several blocks as one.
1. **M** → overlay: *Multiselect · Box Select*.
2. Left-drag a box → every block it touches gets a faint white outline.
3. Release → the boxed blocks become a multiselection and are selected straight away, ready for the gizmo (overlay: *Multiselect · Transform*). A solid white outline surrounds the whole box, and each block in it keeps its faint outline. Pressing **C** during the drag finishes the same way, as long as something is boxed. A box that touches nothing keeps Box Select going.
4. Edit the multiselection:
   - **T/G**, **S**, **R**: move, scale, rotate the whole multiselection.
   - **S** again while scaling: cycles *Scale (Unlocked)* → *Locked XY* → *Locked XYZ* (see [Scale lock](#scale-lock)). Starts *Unlocked* each time a multiselection is selected.
   - Hold **Q** and drag: slides the whole multiselection.
   - Arrow keys: edit it with the active tool (section 3).
   - **D**: duplicates it; the copies become the new multiselection and are selected.
   - **D** during a move-drag: stamps a copy at the current spot and keeps dragging.
   - **K**: turns **Intangible** on for every block in it, or off if every block already has it.
   - Left toolbar **Color**, **Opacity** and **Death Block**: apply to every block in it.
   - **Shift+click** any block: copies its colour onto every block in it.
   - **B,B** / **B,N**: flips it, mirroring across the selection box's own planes, so a rotated box (a rotated stored group) flips along the way it stands rather than along the world's axes. Each block in it flips the same way a single block does, effects included (section 3).
   - **X**: deletes every block in it immediately.
5. Deselect it → the multiselection ends. Its blocks go back to being normal blocks, keeping their new positions, sizes, rotations and other edits, and all its edits since you selected it become a single undo step. To deselect, click empty space, click a block outside it, or press **Shift+N** or **C**.
   Or **V** → cancels instead: everything changed since it was selected goes back, including blocks added or removed with Ctrl+click.

**M** with a multiselection selected deselects it (keeping its changes) and starts a new Box Select. **M** during Box Select cancels it.

**Shift+N** during Box Select empties the box and stays in Box Select.

**Ctrl+click** (**Cmd+click** on Mac) a block:
- With a multiselection selected → adds the block, or removes it if it's already in.
- With a single block selected → makes a multiselection of both.
- With nothing selected → selects that block (Ctrl+click more blocks to build a multiselection).

Ctrl+clicking empty space does nothing.

A selection of only one member (from Box Select, Ctrl+click, etc.) is that member: a single stored group is selected as the group, and a single block is selected as a plain block with its normal gizmo, not as a multiselection. E.g. Ctrl+clicking blocks out of a multiselection until one remains leaves that block selected normally.

While a multiselection is selected, clicking one of its blocks keeps the whole multiselection selected. Its blocks can't be selected on their own until you deselect it (or **Alt+click** a block inside a stored group, below).

With stored groups (Alt makes no difference):
- Ctrl+click on a block in the selection removes the selection member holding it: the block itself if it's a direct member, or the nested group it's in. Nothing is ungrouped; only the selection changes.
- A selected stored group counts as a selection of its direct members. Example: T = [G, b1, b2] is selected; Ctrl+click b1 → G and b2 stay selected; Ctrl+click a block inside G → b1 and b2 stay selected.
- Ctrl+click on a block outside the selection adds it with its largest group that holds nothing already selected (with nothing selected, a grouped block adds its outermost group; re-adding b1 above adds just b1, not T).

### Stored Groups
Groups are saved in the level file and come back when it's opened in the editor. They can contain other groups.

| Key | Result |
|---|---|
| **Ctrl+G** (palette: *Group*) | Turns a multiselection of 2+ members into a stored group |
| **Ctrl+Shift+G** (palette: *Ungroup*) | Splits the selected group one level (nested groups stay grouped). With a multiselection containing groups, splits each one level. The members stay selected |

- **Selecting:** clicking a grouped block selects its outermost group as a multiselection (move, rotate, scale, duplicate, delete it as usual). Box Select also picks the whole outermost group; Ctrl+click follows the rules above. Selecting exactly one group selects that group itself.
- **Alt+click** selects just that block (the only way to select a single block inside a group). Editing a block keeps it in its group; deleting it removes it from the group, and empty groups disappear.
- **One-member groups collapse:** a group left with one member (e.g. after deleting, erasing or cutting out a block, or grouping one of its members elsewhere) dissolves straight away, and that member takes its place (inside the group around it, or as a top-level block/group). One-member groups loaded from level files, undo/redo history or Saved Groups collapse too.
- **Q** drag-move on a grouped block drags its whole outermost group. While playtesting, **Q** drags the single block.
- **Erase** (Erase tool, right-click) on a grouped block erases its whole outermost group.
- **D** on a selection containing groups copies the grouping. Changing a grouped block's type, or cutting it out, keeps the block/pieces in the group. Undo/redo restores groups.
- **Hover Preview** attaches to groups: hovering a grouped block shows the gizmo on its whole outermost group, with the group's outlines, if no other editor action or multiselection is active. Dragging the gizmo or pressing an arrow key selects that group as the multiselection, and it stays selected afterwards like a click.
- **A group remembers its rotation:** rotating a selected stored group is kept on the group, so selecting it again gives a tight box standing the way you left it instead of an axis-aligned one, and its gizmo, flips and scaling follow that box. Grouping blocks that were rotated loose (**Ctrl+G** on a rotated multiselection) still gives an axis-aligned box, because at that point the rotation sits in the individual blocks, not in the group.
- Groups are editor-only: played from the normal level picker, they're flattened into individual blocks. In the level file they're nested `{ "class": "group", "children": [...] }` entries inside `children`, listed at the position of the group's first block; a rotated one also stores its `boxRotation` (in radians). Both are kept in `.bxl` files too.
- **Layers:** a stored group sits in one layer as a whole (section 6) — every block in it follows the group's own Z, so no part of a group is ever hidden on its own.

**Hover Preview** (section 7) still works during Box Select: hovering a block shows its normal gizmo, and pressing on that gizmo edits the block instead of starting a box. Arrow keys edit the hovered block. The hover gizmo is dropped when a multiselection is selected or Multiselect ends, and Hover Preview stays off while a multiselection is selected.

### Fast Build (palette)
1. **P** → *Toggle Fast Build: Full* → overlay: *Fast Build · Create*.
2. Click → a block is placed. Move the mouse to set its **size**.
3. Click → move the mouse to set its **rotation**.
4. Click → move the mouse to set its **position**.
5. Click → the block is finished, and step 2 starts again for the next block.

- **V** mid-block goes back one step. Going back from step 2 discards that block.
- **V** again with no click since the last **V** → discards the block in progress and turns Fast Build off.
- **V** before step 2 (no block in progress) turns Fast Build off.
- Running *Toggle Fast Build: Full* from the palette again discards the block in progress and turns Fast Build off.

### Thin Build (palette)
1. **P** → *Toggle Fast Build: Thin* → overlay: *Thin Build*.
2. Right-drag from start to end → a one-block-wide strip follows the drag.
3. Release → the strip is placed. Repeat for more strips.
4. **V**, or running *Toggle Fast Build: Thin* from the palette again → Thin Build turns off.

### Draw Build (palette)
1. **P** → *Toggle Fast Build: Draw* → overlay: *Draw Build*.
2. Right-drag → one-block-wide strips are laid along the path you draw, joined end to end.
3. Release → the stroke is placed as one undo step. Repeat for more strips.
4. **V**, or running *Toggle Fast Build: Draw* from the palette again → Draw Build turns off (a stroke in progress is discarded).

**Ctrl+Z** in Fast, Thin or Draw Build undoes the latest block addition and the mode stays on: a block or stroke still in progress is discarded first, otherwise the last placed block (or stroke) is undone. **Ctrl+Shift+Z** redoes it (a block or stroke in progress is discarded first).

In Fast, Thin or Draw Build, hold **X** (the Delete key, rebindable) and left-click a block to erase it, like the eraser (a grouped block erases its whole group). Each erase is one undo step. A click that drags the camera doesn't erase, and the block still being placed can't be erased this way (**V** discards it). While any of these modes is on, pressing **X** no longer deletes the selected block.

**Settings → Level Editor → Draw Build Density** sets how many mouse moves pass between strip points (higher = fewer, longer strips).

With **Centre Snap** on, Thin and Draw Build place strips by their end-centres, ready for Chain (section 7).

### Chain (palette)
Makes a row of blocks sag into a hanging shape (like a rope bridge), then freezes it.
1. Line blocks up end to end, overlapping so their end-centres sit on each other (use **Centre Snap**, below) — or lay them with Thin/Draw Build in Centre Snap, which does it for you.
2. **P** → *Chain* → drag a box around the blocks.
3. Release → *Mark Anchors*: the boxed blocks keep their faint white outlines. Click a block to toggle it as an **anchor** (stays fixed); anchors turn white (cyan if the block is already white), the other blocks keep their own colour. **Ctrl+click** a block to add it to or remove it from the chain.
4. **C** (needs 2+ blocks) → *Loading…* → the blocks settle under gravity and are frozen in place as normal static blocks. Or **V** → cancels.

Two blocks are linked only when their ends meet *exactly*: an end-centre of one sitting on an end-centre of the other. An end-centre is half the block's width in from the end face, so a linked pair overlaps by one full width, with their end caps on top of each other — **Centre Snap** lines this up for you, and Thin/Draw Build in Centre Snap lays whole runs of blocks like it. Blocks merely butted together face to face are one width apart at their end-centres, so they don't link. A block needs real end-centres to link at all, which means being more than twice as long as it is wide; a squarish block (a cube, a 1×2 bar) falls back to its own centre, so in practice it can't be chained — stretch it past twice its width first.

Blocks away from Z = 0 and tilted blocks (X/Y rotation) can't be linked. If nothing in the selection links at all, the chain is abandoned: a popup says so and the level is left exactly as it was, with no undo step to take back.

### Cut Out (palette)
1. Select the block to cut.
2. **P** → *Cut Out* → overlay: *Cut Out*.
3. Click a second block → its X/Y footprint is cut out of the first block, which is replaced by up to 4 pieces. The second block is used up.

The second block only has to overlap the first; it can stick out past its edges, e.g. a long thin block laid across a big one cuts a channel through it. It can't cover the whole first block.

Clicking empty space, clicking the same block, or **V** cancels. Only a left click that doesn't drag counts, so you can pan or orbit the camera freely while it's armed — a camera drag neither picks a block nor cancels. Tilted blocks (X/Y rotation) can't be cut.

### Manage Layers (palette)
Hides ranges of Z so you can work on the blocks behind them. No default key, but it can be bound in **Settings → Keybinds**.
1. **P** → *Manage Layers* (or type `ml`) → a translucent *Layers* menu opens.
2. Each row is one layer: a 3×2 dots handle (drag it to reorder rows), an eye button (*Visible*), a lower-end *Inclusive/Exclusive* dropdown, the lowest Z, the highest Z, an upper-end *Inclusive/Exclusive* dropdown, and a delete button.
3. The wide **+** button at the bottom adds a layer. It starts visible and covers just the **Current Z** value.
4. A button at the top right of the menu reads **Show All** and makes every layer visible; once all layers are visible it reads **Hide All** and hides every layer. It only appears when there is at least one layer.

- A block is hidden only when at least one layer contains its Z and every layer containing it is hidden. Blocks in no layer are always shown. The player is never hidden.
- A stored group counts as one object: every block in it is placed by the group's own Z (the first block it holds), so a group is shown or hidden as a whole.
- Hiding only applies while editing, never during playtests or gameplay.
- Hidden blocks can't be clicked, hover-previewed or marquee-selected. A selected block stays drawn until it's deselected.
- Moving a block with the move gizmo snaps its Z to the nearest visible Z, ignoring the snap size. That is a range's exclusive end exactly, or the nearest whole number just past an inclusive end. Arrow keys moving along Z (3D arrow mode) skip past hidden ranges in the direction of the move, landing the same way (not on the snap grid).
- **Current Z** isn't affected by layers.
- A level with no layers saved starts with these default layers, all visible: `[0, 0]`, `[-56, 0)`, `(-∞, -56)`, `(0, 56]`, `(56, ∞)`. Square bracket = Inclusive end, round = Exclusive.
- The lowest/highest Z boxes accept `inf`, `infinity` or `∞` (with an optional `-`) for an infinite end, and show it as `∞` / `-∞`.
- Layers are a level property, saved in the level file's properties as a `layers` list with one object per layer holding all its settings (`visible`, `minInclusive`, `min`, `max`, `maxInclusive`; an infinite end is stored as `null`). They're always written on save, even when they're the defaults or empty. Every layer change (visibility, Show/Hide All, ends, Z values, add, delete, reorder) is an undo/redo step like other level properties (typing in a Z box is one step per box) and counts as an unsaved edit, so exiting prompts to save.

---

## 7. Toggles

These stay on until pressed (or run) again, and work alongside everything else.

**V** turns off one thing per press, so pressing it repeatedly turns everything off: the active mode (section 6) first, then Force Build, Hover Preview, 3D Arrow Keys (back to 2D), and finally the Erase tool (back to Draw). With a flip pending, **V** only cancels the flip. **V** never deselects.

| Key | Overlay | When on |
|---|---|---|
| **N** | *Force Build* | Clicking a block places a new block there instead of selecting it. Shift+click colour copy is unavailable |
| **P** → *Toggle Hover Preview* | — | Hovering a block shows its gizmo; drag it or use the arrow keys without selecting it (on a grouped block it attaches to the whole group and selects it, section 6). The gizmo only jumps to another block when the cursor moves or the camera keys move the camera (then the centre of the screen counts as the cursor), so a block you move from under a still cursor stays attached. Works in Multiselect's Box Select (section 6), but not while a multiselection is selected or during Chain's *Mark Anchors* stage |
| **Tab** | *3D Arrow Keys* | Arrow keys edit in 3D (section 3). Turns off when nothing is selected |
| **,** | *Vertex Snap* / *Centre Snap* / *Vertex-Edge Snap* | Cycles Off → Vertex Snap → Centre Snap → Vertex-Edge Snap → Off. Placed and dragged blocks snap to other blocks' corners (Vertex), end-centres (Centre) or edges (Vertex-Edge) instead of the grid |

**Snapping a multiselection:** a selected multiselection snaps too, on all three transforms, matching its members' corners (or end-centres, or corners onto edges) against blocks outside the selection. Group rotation turns around the selection box's centre, or around the custom pivot (section 3) if one is set.

**Snapping while rotating:** with Vertex, Centre or Vertex-Edge snap on, dragging the Rotate gizmo's X, Y or Z ring turns the block freely and snaps it on as soon as an alignment comes within reach — the same angle the grid mode would have stepped by (15 degrees at Editor Snap 8). An alignment is an angle at which one of the block's corners (or end-centres, or a corner on another block's edge) lands on a target, so only targets sitting about as far from the centre of the turn as the corner is can be reached — how far away the other block is doesn't matter otherwise. The angle the drag started from never pulls the block back, so it is never stuck. This works for a single block, around a custom pivot (the block keeps orbiting the marker), and for a multiselection turning around its box centre. The free screen-space ring and arrow-key rotation don't snap.

**End-centres:** a block that's more than twice as long as it is wide has an end-centre near each end. Other blocks use their middle. Centre Snap is how you line blocks up end to end for Chain.

**Thin/Draw Build in Centre Snap:** where you press and where you drag to become the strip's end-centres, not its end faces, so each end of the strip sticks out half its thickness past them. Both points snap to other blocks' end-centres (the same points Chain links). Draw Build strokes therefore overlap by one thickness at each joint with their end-centres meeting, so a drawn stroke can be chained straight away. With Vertex Snap or no snap, the strip's ends are its end faces.

**Putty in Centre Snap:** dragging one end point snaps that end's end-centre (half the block's width in from the end point) to other blocks' end-centres, the same points Chain links, so the end point itself lands half a width past the matched point. The other end's end-centre stays exactly where it was (its end point swings around it), so a chain joint there stays linked; this also applies to moving an end point with the arrow keys. Dragging the whole line already matches end-centres. Putty along Z and Vertex Snap work as before.

A squarish block (no more than twice as long as it is wide) has no separate end-centres of its own, so its putty end-centre, half a width in from the end point, isn't the same point Chain would use — and Chain can't link it at all. Stretch it past twice its width before lining it up with end-centres.

**Vertex-Edge Snap:** corners snap onto other blocks' *edges*, not just their corners — the nearest point anywhere along one of a block's 12 edges, so a block can sit part-way along another's edge. It also works the other way round: one of the moving block's own edges snaps onto another block's corner, so a long block can be laid across a corner without a corner of its own being near one. A corner is simply the end of an edge, so corner-to-corner snapping still happens whenever a corner is the nearest point; it gets no preference, and a nearer mid-edge point wins. Both directions apply to a multiselection's members too. Edges follow rotated blocks. The custom rotation pivot (section 3) counts as one more corner to snap to in this mode, so you can place the orange marker and then line blocks up on it.

**Snapping never leaves the axis you're dragging on:** when a drag can only move along some axes — a single-axis move arrow (X, Y or Z), one of the move gizmo's flat plane handles, or Putty with **Shift** held, which keeps the angle — snapping only changes what that drag could change itself. The other coordinates stay exactly where they were, and the nearest snap point is picked by how far away it is along the axes you can actually move on, so a corner that's only close in the direction you've locked out is ignored. A Shift-held putty end stays on its line, and because it can only travel along that line, how far the snap point sits off the line doesn't count against it — the end slides to where the line meets, or passes closest to, that corner, end-centre or edge.

**Editor Snap** (grid size) and **Show Grid** are in **Settings → Level Editor**.

---

## 8. Level Properties

Toolbar → **Level Properties** icon → popup. Each change applies immediately and is its own undo step. The trash icon resets that row to its default.

| Property | Default | Effect |
|---|---|---|
| Zoom | 180 | Camera distance for this level. Locks the player's zoom setting while playing it |
| Theme | classic | Visual theme. Blocks still using the old theme's colour are recoloured |
| Default Block Color | theme colour | Colour of newly placed blocks |
| Disable Manual Respawn | Off | Blocks the **C** key / checkpoint button while alive. During the death animation **C** still respawns early, and respawn after death still happens automatically |
| Level UI Text | empty | Text/HTML shown on screen while playing |
| Author | empty | Shown as *Level by …* in the level selector, replacing the level pack's author. Applies when you leave the box |
| 3D Physics | 2D Physics | *2D Physics*: only Z = 0 collides. *Multi-layer*: blocks collide with others at the same Z. *Intersecting Multi-layer*: blocks collide when their depths overlap. *True 3D* is listed but not available yet |
| Gravity | 1 | Gravity strength, slider from -1 to 5 (Gravity blocks still set its direction). Jump force and Control-block movement don't scale with it, so higher gravity means shorter jumps. 0 floats; negative makes the player fall upward, but jumps still push the normal way. One slider drag is one undo step |

---

## 9. Block Properties

Selecting a block shows its property buttons in the left toolbar.

| Control | Effect |
|---|---|
| Pin | Static (pinned) or affected by physics |
| Color | Block colour |
| Friction | Slider from -1 to 2 in steps of 0.1 (0 is ice, 1 is full grip). Disabled while pinned |
| Platformer Friction (Control blocks only) | Same friction icon. Slider from 0 to 1 in steps of 0.1 with the value shown next to it. Works on static blocks too. Same value as the Platformer Friction textbox in the Block Properties popup, which accepts any real number |
| Opacity | 0 (invisible) to 1 (solid) |
| Text | Text for Tip and Teleport blocks |
| Death Block (skull, Cube type only) | Touching it kills the player |
| Set as start position (Checkpoint only) | See section 5 |
| Intangible (**K**) | Highlighted when on. The block passes through everything and its effect never triggers. Unpinned ones still fall |
| Gear | Opens the Block Properties popup (below). Hidden while a multiselection is selected |

Not every block type has every control. The player has no Pin, Color or Intangible.

### Block Properties popup (gear)

Sets exact values. Each change applies immediately and is its own undo step. Rows only appear for block types that have them, same as the toolbar. Textbox rows accept any real number; the toolbar's slider ranges are only what it offers, and a level file can hold values outside them (except Opacity, always 0 to 1), and those load and play as written.

| Row | Effect |
|---|---|
| Position | X, Y, Z textboxes |
| Rotation (degrees) | X, Y, Z textboxes |
| Scale | X, Y, Z textboxes. Must be above 0 |
| Color | Block colour |
| Static | Same as Pin |
| Friction | Textbox that accepts any real number (not limited to the toolbar slider's range). **Enter** or clicking away applies it; an invalid entry puts the current value back. Disabled while static |
| Platformer Friction | Control only. Textbox that accepts any real number (default 0). **Enter** or clicking away applies it; an invalid entry puts the current value back. Works while static too. 0 is normal control movement. Higher values slow the player down when they stop pressing toward their movement or press the opposite way, but never push them backwards. Works in the air too. The player gets the value of the last Control block touched |
| Opacity | Textbox for the same value as the toolbar's Opacity slider, 0 (invisible) to 1 (solid) |
| Speed Cap | Direction only. Textbox that accepts any real number (default 4, the player's normal top speed). **Enter** or clicking away applies it; an invalid entry puts the current value back. The block's push stops while the player is moving faster than this; 0 means it never pushes |
| Force Multiplier | Direction only. Textbox that accepts any real number (default 1). **Enter** or clicking away applies it; an invalid entry puts the current value back. Scales the push; negative values push the opposite way |
| Gravity Strength | Gravity only. Textbox that accepts any real number (default 1). **Enter** or clicking away applies it; an invalid entry puts the current value back. Touching the block sets gravity's direction (as before) and its strength to the level's Gravity (Level Properties) times this value; anything that resets gravity's direction (retry, death, Reset blocks with gravity reset) also puts the strength back to the level's Gravity. 0 means no gravity, negative values pull the opposite way |
| Death Block | Cube type only |
| Intangible | Checkbox. Same as the toolbar button |
| Text | Tip and Teleport only |

A textbox applies when you press **Enter** or leave it, and only changes that one axis. An invalid number puts the old value back.

**Reset block options** (Reset blocks only, at the bottom of the popup; each checkbox applies immediately):

| Option | Default |
|---|---|
| Size, Player Mode, Force, Infinite Jump Mode, Gravity | On |
| Rotation (Z only), Velocity, Angular Velocity, Player Checkpoint | Off |
| Camera Rotation Animation (stops any camera turn in progress and snaps the camera upright) | Off |

### Modded level features

These are the parts of a saved level file that only this build understands. Open such a level in the vanilla game and the feature is either silently dropped or the level won't load at all. Everything not listed — position, rotation, scale, Static, Friction, Color, Text, and all the block types — is plain vanilla.

| In the level file | What it is | In the vanilla game |
|---|---|---|
| `properties` (the whole object) | Level Properties live in here (section 8) | Vanilla reads `theme`, `description` and `zoom` from the top level of the file, not from `properties`, so it finds none of them: the level loads with the default theme, no description and the player's own zoom. **This applies to every level saved in this build**, even one that uses nothing else on this list |
| `properties.defaultBlockColor`, `.disableManualCheckpointRespawn`, `.levelUIText`, `.author`, `.3dphysics`, `.gravity`, `.layers` | Default block colour, Disable Manual Respawn, Level UI Text, Author, 3D Physics, Gravity, and the editor's layer ranges | No such properties: ignored. Gravity goes back to normal, every Z collides as vanilla does, and no UI text or author is shown |
| `{ "class": "group", "children": [...] }` | Object groups and Stored Groups (sections 3 and 6), saved as a nested child | Vanilla has no group class: it builds a plain cube from it and then reads the position the group doesn't have. **The level fails to load** — this is the one that breaks rather than degrades |
| `opacity` | Block opacity | Ignored: the block is fully solid-looking |
| `isDeathBlock` | Death Block | Ignored: an ordinary cube that no longer kills |
| `isIntangible` | Intangible (**K**) | Ignored: the block is solid again and its effect triggers |
| `resetConfig` | Reset block options (above) | Ignored: Reset blocks reset vanilla's fixed set instead |
| `controlFriction` | Platformer Friction on Control blocks | Ignored: normal control movement |
| `speedCap`, `forceMultiplier` | Direction block properties | Ignored: vanilla's fixed push and top speed |
| `gravityStrength` | Gravity block strength | Ignored: the block only sets gravity's direction |
| A Teleport block's `text` with a third number, or a `#` | Teleport to a Z as well, or keep a coordinate | Vanilla reads only X and Y and always teleports to Z 0, so a third number is dropped; a `#` is read as a number, which it isn't, and sends the block to nowhere |

Chain (section 6) is safe: it bakes its result into ordinary positions and scales and saves nothing of its own.

### Exporting for the vanilla game

The Level Manager's row menu (the three dots beside a level) has **Export (vanilla)**, which writes the level in the format above as `name.json`: `theme`, `description` and `zoom` move to the top level, every other level property is dropped, and each block keeps only `class`, `position`, `scale`, `rotation`, `isStatic`, `text`, `friction` and `color`. Object groups are flattened into their blocks, in level order, the way gameplay loads them, so a grouped level exports fine. A Teleport block's third coordinate is dropped so vanilla reads a plain `x,y`.

The same menu also has **Play**, **Export** (this build's own JSON, the format described above) and **Export (compressed)**, a binary `.bxl` file holding exactly the same data in a fraction of the size (see `versioning.md` for its header). The Level Manager's upload button and drag-and-drop accept all three: this build's JSON, a vanilla level file, and `.bxl`, recognised from the file's contents rather than its name.

One thing in the table can't be converted at all, so the export is **blocked** with a warning naming it instead of writing a broken file:

- **A Teleport block with a `#` coordinate** - `#` means "keep whatever the teleported block's own coordinate is", which vanilla has no way to express; written out as a number it would send the block to nowhere. A teleport inside a group blocks the export too.

Everything else on the list is simply dropped: the exported level loads in vanilla, just without those features.

---

## 10. Keybind Summary

**Editing** (level paused)

| Key | Action |
|---|---|
| Left-click | Select block / place block / deselect (section 2) |
| Right-click | Delete block |
| Shift+click | Copy selected block's colour onto the clicked block |
| Ctrl+click (Cmd+click on Mac) | Add/remove a block from the multiselection, or start one (section 6). Chain *Mark Anchors*: add/remove a block from the chain |
| **T** / **G** | Move tool |
| **S** | Scale tool (press again to cycle scale lock: Unlocked → Locked XY → Locked XYZ; section 3) |
| **R** | Rotate tool (press again to show/hide X/Y axes) |
| **F** | Putty tool |
| **Shift** (held) | Putty: keep angle while stretching. **Shift** (either) with the Move gizmo: duplicate while dragging |
| **Q** (held) | Drag-move any block |
| **D** | Duplicate (multiselection: the copies become the new multiselection, or stamp a copy mid-drag) |
| **Ctrl+G** / **Ctrl+Shift+G** | Group / ungroup the multiselection as a stored group (section 6) |
| **Alt+click** | Select just one block inside a stored group (section 6) |
| **Ctrl+Alt+C** | Copy the selected block / multiselection to Saved Groups (section 3) |
| **Ctrl+Shift+V** | Open the Saved Groups grid: click to paste, drag to reorder, edit or delete |
| **Ctrl+Alt+V** | Paste the first saved group |
| **X** | Delete selected block / multiselection. Held + left-click in Fast/Thin/Draw Build: erase the clicked block (section 6) |
| **K** | Toggle Intangible (multiselection: for every block in it) |
| **0** | Move selected block to Current Z |
| **A** (held) | Block-type picker (arrows move the highlight) |
| **←** / **→** / **↑** / **↓** | Edit the selection with the active tool (section 3) |
| **Tab** | Toggle 2D/3D arrow keys |
| **Shift+Tab** | Putty: switch which end the arrows move |
| **B**, **B** / **B**, **N** | Flip vertical / horizontal |
| **N** | Toggle Force Build |
| **Shift+N** | Deselect (multiselection: ends it, keeping its changes as one undo step. Box Select: empty the box) |
| **,** | Cycle snap: Off → Vertex → Centre → Vertex-Edge |
| **.** | Place rotation pivot |
| **M** | Multiselect: box select (press again to cancel). With a multiselection selected: deselect it and start a new box select |
| **P** | Command palette: Fast/Thin/Draw Build, Chain, Cut Out, Hover Preview, Arrow Keys Fine Control, Grid, Debug Mode, Teleport Block Visualizer, Player Route, Reset Editor State, Play Without Camera Lock, plus most other press-once keys (section 6) |
| **C** | Confirm / advance the active mode (Box Select: finish the box. Multiselection: deselect, keeping its changes) |
| **V** | Cancel the active mode (Fast Build: step back first. Multiselection: undo everything since it was selected; see section 6), then one toggle per press: Force Build, Hover Preview, 3D Arrow Keys, Erase tool (section 7) |
| **[** | Reset camera onto its orbit point at Z = 0 |
| **]** | Set camera X/Y |
| **Shift+arrows** / **Ctrl+arrows** (held) | Pan / rotate camera |
| **Alt+↑** / **Alt+↓** (held) | Zoom camera in / out |
| **Ctrl+Z** / **Ctrl+Shift+Z** | Undo / redo |
| **Ctrl+S** | Save |
| **Esc** / **E** | Exit editor |

**Playtesting**

| Key | Action |
|---|---|
| **A** / **←**, **D** / **→** | Move |
| **Space** / **W** / **↑** / **Enter** | Jump |
| **R** | Restart run |
| **C** | Respawn at checkpoint |
| **Esc** / **E** | Pause |
