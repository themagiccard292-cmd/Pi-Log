const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = { address: 'http://pi.hole', remember: false, password: null, trustedHosts: [] };

/**
 * Small JSON settings file. The password is stored only when `remember` is true
 * AND the OS can encrypt it; it is never written in plain text.
 */
function createSettings({ dir, crypto }) {
  const file = path.join(dir, 'settings.json');

  function readRaw() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function load() {
    const raw = readRaw();
    let password = null;
    if (raw.remember && raw.encryptedPassword && crypto.isAvailable()) {
      try {
        password = crypto.decrypt(Buffer.from(raw.encryptedPassword, 'base64'));
      } catch {
        password = null;
      }
    }
    return {
      address: typeof raw.address === 'string' && raw.address ? raw.address : DEFAULTS.address,
      remember: raw.remember === true,
      password,
      trustedHosts: Array.isArray(raw.trustedHosts) ? [...new Set(raw.trustedHosts.map(String))] : [],
    };
  }

  function write(raw) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(raw, null, 2));
  }

  function save(partial) {
    const raw = readRaw();
    if ('address' in partial) raw.address = partial.address;
    if ('trustedHosts' in partial) raw.trustedHosts = [...new Set(partial.trustedHosts.map(String))];
    if ('remember' in partial) raw.remember = partial.remember === true;
    if ('password' in partial || 'remember' in partial) {
      if (raw.remember && partial.password && crypto.isAvailable()) {
        raw.encryptedPassword = crypto.encrypt(partial.password).toString('base64');
      } else if (!raw.remember || 'password' in partial) {
        delete raw.encryptedPassword;
      }
    }
    write(raw);
  }

  function clearPassword() {
    const raw = readRaw();
    delete raw.encryptedPassword;
    write(raw);
  }

  return { load, save, clearPassword };
}

module.exports = { createSettings };
