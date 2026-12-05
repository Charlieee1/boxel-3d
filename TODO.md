# Bugs

# Level editor improvements
- Replace multi select box with wireframe and add wireframe border to each object
- Saved object groups
  ctrl+shift+c/v
  for paste, opens translucent grid of screenshots
  can drag and re-order copied groups
  can edit copied groups as individual levels
  can delete copied groups (one or all)
- Object groups
  command palette group/ungroup
  stored as recursive object
- Allow combinations of modes and easy switching
- Plugins
- Group modify (be able to change many models at once)
- Gameplay/deco layers
- Level editor camera while gameplay is running (player death does not restart level)
- Level editor guide
- Proper intangible objects
- Automatically reset (restart) level when making modifications
- Better platformer friction
- Fine control block properties
- New command palette command: set editor snap
- Set colour on multiselect groups easily
- Arrow keys move objects by 1 unit
- Arrow key mode:
  Panning: shift+arrow keys
  Rotation: hold ctrl
  Zoom: hold alt
  Translate 2d: arrow keys
  Scale 2d: arrow keys
  Rotate 2d: left/right
  Rotate+scale 3d: use tab to toggle
  Putty: arrow keys + tab to toggle node select
  Select block: hold a, arrow keys to traverse grid, start at 2,2
- Multiple multiselections

# Settings
- External resources
  - Level packs
  - Skins
- Deterministic mode fine-control settings
- Allow using any old physics
  - Disable interpolation
  - Control interpolation frames separate from rendered frames

# QOL
- Lines from teleport blocks to destinations
  - For gameplay, invalidating toggle like debug mode
  - For level editor, setting
- Show only levels not completed by player in level select menu
- Pre-load next level
- Rewrite matter.js into rust

# Extra features
- Gravity preservation glitch working for campaign levels
- Allow jumping by clicking instantly after closing textbox
- Separate level packs in carousel
- Playing all songs instead of just one
- Add other mods into the game
- Add mod hooks
- Two new types of blocks
  - Spike upgrade
    - Makes player spiky
  - Breakable block
    - Spiky player can break through
- Resizable game popup
- Change UI colouring and style
- Light blocks and baked lighting
- Trigger blocks
  - Can affect
    - Position
    - Rotation
    - Scale
    - Velocity
    - Angular velocity
    - Intangibility
    - Visibility
    - Level-specific UI
- True 3d physics
- 3d gameplay
  - Mouse look
  - Platformer in 4 directions
