import * as keybinds from './Keybinds.js';

// Gameplay keys shared by the campaign and level editor playtest, `pause`/`exit` are the page's own handlers
function gameplayKeydown(e, { pause, exit, isInputEnabled }) {
  if (keybinds.matches(e, 'pause')) {
    e.preventDefault();
    pause();
  }
  else if (keybinds.matches(e, 'exitLevel')) {
    exit(e);
  }
  else if (keybinds.matches(e, 'retry')) {
    app.level.retryLevel();
  }
  else if (keybinds.matches(e, 'respawn')) {
    app.player.restart();
  }
  else if (keybinds.matches(e, 'moveLeft')) {
    if (app.play == true) app.player.setControls('left', -1);
  }
  else if (keybinds.matches(e, 'moveRight')) {
    if (app.play == true) app.player.setControls('right', 1);
  }
  else {
    if (e.code == 'ArrowUp') e.preventDefault(); // Don't also scroll the multiplayer chat
    if (isInputEnabled.value === true && (keybinds.matches(e, 'jump') || keybinds.matches(e, 'jumpAlt'))) {
      // Jump if one of the keys is pressed
      app.player.jump();
    }

    // Enable input immediately
    isInputEnabled.value = true;
  }
}

// Stop player movement
function gameplayKeyup(e) {
  if (keybinds.matchesCode(e, 'moveLeft')) {
    app.player.setControls('left', 0);
  }
  else if (keybinds.matchesCode(e, 'moveRight')) {
    app.player.setControls('right', 0);
  }
}

export { gameplayKeydown, gameplayKeyup };
