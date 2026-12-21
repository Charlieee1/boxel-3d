# Bugs

# Level editor improvements
- Plugins
- Group modify (be able to change many models at once)
- Level editor camera while gameplay is running (player death does not restart level)
- Level editor guide
- Player position arc trace
- Shrink/grow block support
- Level editor guide to have list of modded level features
- Improvements to level buttons
  - Play (including for importing and immediately playing levels without saving)
  - Export icon fix
    - Export compact
	- Export vanilla
- Right triangle construction
  - Select a right triangle then specify:
    - Side lengths
	- Angles
  - Solver moves the blocks to the correct locations with correct scale and rotation to match constraints
- Vertex-edge snap

# Settings
- External resources
  - Level packs
  - Skins
- Deterministic mode fine-control settings
- Allow using any old physics
  - Disable interpolation
  - Control interpolation frames separate from rendered frames
- Export to vanilla savefile
- Debug mode improvements
  - Squash to 16 zscale
  - Hide normal visuals

# QOL
- Lines from teleport blocks to destinations
  - For gameplay, invalidating toggle like debug mode
  - For level editor, setting
- Show only levels not completed by player in level select menu
- Pre-load next level
- Rewrite matter.js into rust
- Link to level file for external levels in level search menu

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
- Connect nonstatic blocks with spider ropes
- Trigger blocks
  - Can affect
    - Blocks
      - Position
      - Rotation
      - Scale
      - Velocity
      - Angular velocity
      - Intangibility
      - Visibility
      - Static/nonstatic
      - Colour
    - Level-specific UI (multiple slots)
    - Gravity direction+scale
    - Global trigger block variables
- True 3d physics
- 3d gameplay
  - Mouse look
  - Platformer in 4 directions
