# Bugs

# Level editor improvements
- Saved object groups
- Allow combinations of modes and easy switching
- Plugins
- Group modify (be able to change many models at once)
- Gameplay/deco layers
- Level editor camera while gameplay is running (player death does not restart level)
- Level editor guide
- Proper intangible objects
- Automatically reset (restart) level when making modifications
- Better platformer friction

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
- Download levels to level editor/localStorage (caching)
  - In game levels can only be downloaded to level editor
  - Maximum of 30 downloaded levels in localStorage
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
