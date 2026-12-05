function badAddress(input) {
  return Object.assign(new Error(`Not a usable Pi-hole address: "${input}"`), { code: 'BAD_ADDRESS' });
}

/** Turn what a person typed into an origin like "http://pi.hole". */
function normalizeAddress(input) {
  const text = String(input ?? '').trim();
  if (!text) throw badAddress(text);
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw badAddress(text);
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) throw badAddress(text);
  return `${url.protocol}//${url.host}`;
}

module.exports = { normalizeAddress };
