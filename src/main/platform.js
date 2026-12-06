/**
 * An AppImage is not installed, so Chromium's setuid sandbox helper cannot be set up, and distros that
 * restrict unprivileged user namespaces (Ubuntu 24.04) refuse the fallback too. Without this switch the
 * app would not open at all. Only AppImage runs are affected; Pi-Log loads local files and one LAN host.
 */
function needsNoSandbox({ platform, env }) {
  return platform === 'linux' && Boolean(env.APPIMAGE);
}

module.exports = { needsNoSandbox };
