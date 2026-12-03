import sanitizeHtml from 'sanitize-html';

// Formatting HTML allowed in text from levels, level packs and other players; scripts, event handlers and js: links are stripped
const options = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'style']),
  allowedAttributes: {
    '*': ['class', 'style', 'title'],
    a: ['href', 'name', 'target'],
    img: ['src', 'alt', 'width', 'height']
  },
  allowedSchemesByTag: { img: ['http', 'https', 'data'] }, // Tips embed images as data URLs
  allowVulnerableTags: true // Only for <style>, levels style their tip popups (CSS can't run code)
};

// Cleans HTML from level data or other players before it goes into innerHTML/v-html
function sanitizeLevelHtml(html) {
  if (html == null) return html;
  return sanitizeHtml(String(html), options);
}

export { sanitizeLevelHtml };
