import { renderConnect } from './views/connect.js';
import { renderDashboard, setStatus } from './views/dashboard.js';

const root = document.getElementById('app');
const ui = { filter: 'all', search: '' };
let screen = 'connect';
let latest = null;
let lastStatus = { state: 'connecting' };

function showDashboard() {
  screen = 'dashboard';
  renderDashboard(root, latest, ui, { onDisconnect: disconnect });
  setStatus(root, lastStatus);
}

async function disconnect() {
  await window.pilog.disconnect();
  latest = null;
  showConnect({});
}

async function showConnect({ address, remember, error }) {
  screen = 'connect';
  const saved = address ? { address, remember } : await window.pilog.loadSaved();
  const form = renderConnect(root, { address: saved.address, remember: saved.remember, error }, async (values) => {
    form.setBusy(true);
    const result = await window.pilog.connect(values);
    form.setBusy(false);
    if (result.ok) showDashboard();
    else form.showError(result.code, result.message);
  });
}

window.pilog.onSnapshot((snapshot) => {
  latest = snapshot;
  if (screen === 'dashboard') renderDashboard(root, snapshot, ui, { onDisconnect: disconnect });
});
window.pilog.onStatus((status) => {
  lastStatus = status;
  if (status.state === 'auth-failed' && screen === 'dashboard') {
    showConnect({ error: { code: status.code === 'BAD_PASSWORD' || !status.code ? 'AUTH_ENDED' : status.code, message: status.message } });
  } else if (screen === 'dashboard') {
    setStatus(root, status);
  }
});

(async function start() {
  const saved = await window.pilog.loadSaved();
  if (saved.hasPassword) {
    const result = await window.pilog.connectSaved();
    if (result.ok) return showDashboard();
    return showConnect({ address: saved.address, remember: saved.remember, error: { code: result.code, message: result.message } });
  }
  showConnect({});
})();
