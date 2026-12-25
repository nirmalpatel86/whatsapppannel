// DLT-registered templates use {#var#} placeholders (the same convention Indian SMSC
// gateways expect), e.g. "Hi {#name#}, your order {#order#} has shipped."

const VAR_PATTERN = /\{#(\w+)#\}/g;

function extractTemplateVariables(body) {
  const names = new Set();
  let match;
  const re = new RegExp(VAR_PATTERN);
  while ((match = re.exec(body || ''))) {
    names.add(match[1]);
  }
  return [...names];
}

function renderTemplate(body, variables) {
  return (body || '').replace(VAR_PATTERN, (full, name) => {
    const value = variables ? variables[name] : undefined;
    return value === undefined || value === null ? '' : String(value);
  });
}

module.exports = { extractTemplateVariables, renderTemplate };
