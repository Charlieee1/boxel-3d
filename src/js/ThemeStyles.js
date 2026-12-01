import { Utility } from './Utility.js';
import themeSettings from '../json/themeSettings.json';

const util = new Utility();

// Numeric theme setting as a CSS value, with its unit from themeSettings.json
function getThemeValue(theme, key) {
  return theme[key] + themeSettings[key].unit;
}

// Push theme settings to CSS custom properties so Main.scss can consume them live
function applyThemeStyles(theme) {
  var root = document.documentElement.style;
  var highlightColor = (theme.editorIconHighlightColorIsExplicit && theme.editorIconHighlightColor)
    ? theme.editorIconHighlightColor
    : util.hexMidpoint('#000000', theme.accentColor);

  // Style switches from theme settings, read by Main.scss
  document.documentElement.setAttribute('data-theme-flat-style', theme.flatStyle == true);
  document.documentElement.setAttribute('data-theme-shadows', theme.shadows != false);

  root.setProperty('--theme-bg-color-1', theme.bgColor1);
  root.setProperty('--theme-bg-color-2', theme.bgColor2);
  root.setProperty('--theme-bg-color-3', theme.bgColor3);
  // Scales each element's own vanilla rounding/icon size (see Main.scss), 1 = vanilla exactly
  root.setProperty('--theme-corner-scale', getThemeValue(theme, 'cornerRadius'));
  root.setProperty('--theme-icon-scale', getThemeValue(theme, 'iconSize'));
  root.setProperty('--theme-accent-color', theme.accentColor);
  root.setProperty('--theme-option-accent-color', theme.optionAccentColor);
  root.setProperty('--theme-option-accent-color-2', theme.optionAccentColor2);
  root.setProperty('--theme-option-accent-color-2-alt', util.shadeHex(theme.optionAccentColor2, 3, 0, 0));
  root.setProperty('--theme-stats-icon-color', theme.statsIconColor);
  root.setProperty('--theme-button-color', theme.buttonColor);
  root.setProperty('--theme-control-color', theme.controlColor);
  root.setProperty('--theme-control-text-color', theme.controlTextColor);
  root.setProperty('--theme-uncompleted-level-color', theme.uncompletedLevelColor);

  // Home-button svg recolouring: each shade is the art's exact HSL offset from its element's one base colour
  // Menu buttons can drop the art for a plain colour block instead
  document.documentElement.setAttribute('data-theme-menu-button-art', theme.menuButtonArt != false);
  root.setProperty('--theme-menu-button-bg', util.hexToRgba(theme.menuButtonColor, theme.menuButtonOpacity));
  root.setProperty('--theme-skins-bg-color', theme.skinsBgColor);
  root.setProperty('--theme-skins-bg-color-dark', util.shadeHex(theme.skinsBgColor, -11.73, 0, 0));
  root.setProperty('--theme-skins-bg-color-mid', util.shadeHex(theme.skinsBgColor, -2.35, 0, 0));
  root.setProperty('--theme-editor-button-bg-color', theme.editorButtonBgColor);
  root.setProperty('--theme-editor-button-crane-color', theme.editorButtonCraneColor);
  root.setProperty('--theme-editor-button-crane-color-light', util.shadeHex(theme.editorButtonCraneColor, -0.1, 0, 11.6));
  root.setProperty('--theme-editor-button-blocks-color', theme.editorButtonBlocksColor);
  root.setProperty('--theme-editor-button-blocks-color-light', util.shadeHex(theme.editorButtonBlocksColor, -22.3, 0, 14.1));
  root.setProperty('--theme-editor-button-blocks-color-lighter', util.shadeHex(theme.editorButtonBlocksColor, -22, 0, 27.5));
  var multiplayerBase = theme.multiplayerBgColor;
  var multiplayerShade1 = util.shadeHex(multiplayerBase, 0.3, 5.4, -11.8);
  var multiplayerShade2 = util.shadeHex(multiplayerBase, 2, 28.2, -21.6);
  var multiplayerShade3 = util.shadeHex(multiplayerBase, 8.8, 28.2, -26.5);
  root.setProperty('--theme-multiplayer-bg-color', multiplayerBase);
  root.setProperty('--theme-multiplayer-bg-color-shade-1', multiplayerShade1);
  root.setProperty('--theme-multiplayer-bg-color-shade-2', multiplayerShade2);
  root.setProperty('--theme-multiplayer-bg-color-shade-3', multiplayerShade3);
  // Lightest layer at the back, reversing puts the darkest there instead
  var multiplayerLayers = [multiplayerBase, multiplayerShade1, multiplayerShade2, multiplayerShade3];
  if (theme.reverseMultiplayerShades == true) multiplayerLayers.reverse();
  root.setProperty('--theme-multiplayer-layer-1', multiplayerLayers[0]);
  root.setProperty('--theme-multiplayer-layer-2', multiplayerLayers[1]);
  root.setProperty('--theme-multiplayer-layer-3', multiplayerLayers[2]);
  root.setProperty('--theme-multiplayer-layer-4', multiplayerLayers[3]);
  root.setProperty('--theme-play-button-bg-color', theme.playButtonBgColor);
  root.setProperty('--theme-play-button-bg-color-dark', util.shadeHex(theme.playButtonBgColor, 0.2, -17.2, -10.4));
  root.setProperty('--theme-play-button-platform-color', theme.playButtonPlatformColor);
  root.setProperty('--theme-play-button-platform-color-dark', util.shadeHex(theme.playButtonPlatformColor, 0.1, 0, -11.6));
  root.setProperty('--theme-play-button-stripe-color', theme.playButtonStripeColor);
  root.setProperty('--theme-play-button-stripe-opacity', getThemeValue(theme, 'playButtonStripeOpacity'));
  root.setProperty('--theme-play-button-icon-color', theme.playButtonIconColor);
  root.setProperty('--theme-play-button-icon-shade-color', theme.playButtonIconShadeColor);
  root.setProperty('--theme-menu-bg-color-1', theme.menuBgColor1);
  root.setProperty('--theme-menu-bg-color-2', theme.menuBgColor2);
  root.setProperty('--theme-menu-bg-color-3', theme.menuBgColor3);
  root.setProperty('--theme-menu-bg-color-4', theme.menuBgColor4);

  root.setProperty('--theme-editor-toolbar-color-1', theme.editorToolbarColor1);
  root.setProperty('--theme-editor-toolbar-color-2', theme.editorToolbarColor2);
  root.setProperty('--theme-editor-toolbar-bg', util.hexToRgba(theme.editorToolbarColor1, theme.editorToolbarOpacity));
  root.setProperty('--theme-editor-toolbar-bg-2', util.hexToRgba(theme.editorToolbarColor2, theme.editorToolbarOpacity));
  root.setProperty('--theme-editor-icon-size', getThemeValue(theme, 'editorIconSize'));
  root.setProperty('--theme-editor-icon-deselected-color', theme.editorIconDeselectedColor);
  root.setProperty('--theme-editor-icon-selected-color', theme.editorIconSelectedColor);
  root.setProperty('--theme-editor-icon-highlight-color', util.hexToRgba(highlightColor, theme.editorIconHighlightOpacity));
  var iconShadowOpacity = theme.shadows != false ? theme.editorIconShadowOpacity : 0; // The Shadows switch turns these off too
  root.setProperty('--theme-editor-icon-shadow-color', util.hexToRgba(theme.editorIconShadowColor, iconShadowOpacity));
  root.setProperty('--theme-editor-textbox-bg-color', theme.editorTextboxBgColor);
  root.setProperty('--theme-editor-textbox-font-color', theme.editorTextboxFontColor);

  // Translucent Popup group: every nested translucent "fancy popup" layer reuses this one bg colour, just stacked
  root.setProperty('--theme-popup-bg', util.hexToRgba(theme.popupBgColor, theme.popupOpacity));
  root.setProperty('--theme-popup-text-color', theme.popupTextColor);
}

export { applyThemeStyles };
