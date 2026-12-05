import { h } from '../dom.js';

export function messageFor(code, fallback) {
  switch (code) {
    case 'BAD_PASSWORD': return "Pi-hole didn't accept that password. Check it and try again.";
    case 'AUTH_ENDED': return 'Pi-hole ended your session and the saved password no longer works. Sign in again.';
    case 'TOTP_REQUIRED': return 'Enter the 2FA code from your authenticator app.';
    case 'BAD_TOTP': return "That 2FA code wasn't accepted. Enter a fresh code.";
    case 'CERT_UNTRUSTED': return "This PC doesn't trust the Pi-hole's HTTPS certificate. Tick “Trust this certificate” to continue.";
    case 'UNREACHABLE': return "Can't reach Pi-hole at that address. Check the address and that this PC is on the same network.";
    case 'BAD_ADDRESS': return "That doesn't look like an address. Try pi.hole or an IP such as 192.168.1.2.";
    default: return fallback || 'Something went wrong talking to Pi-hole. Try again.';
  }
}

/**
 * Builds the connect screen. Returns { showError(code, message), setBusy(bool) }.
 * `onSubmit({ address, password, totp, remember, trustCert })` is called on Connect.
 */
export function renderConnect(root, { address = 'http://pi.hole', remember = false, error = null }, onSubmit) {
  const addr = h('input', { id: 'address', name: 'address', type: 'text', value: address, autocomplete: 'off', spellcheck: 'false', required: true });
  const pass = h('input', { id: 'password', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const totp = h('input', { id: 'totp', name: 'totp', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '8' });
  const rem = h('input', { id: 'remember', type: 'checkbox' });
  const trust = h('input', { id: 'trust', type: 'checkbox' });
  rem.checked = remember;
  const totpRow = h('div', { class: 'field', hidden: true }, h('label', { for: 'totp' }, '2FA code'), totp);
  const trustRow = h('label', { class: 'check', hidden: true }, trust, ' Trust this certificate');
  const alert = h('p', { class: 'form-error', role: 'alert' });
  const button = h('button', { type: 'submit', class: 'primary' }, 'Connect');

  const form = h('form', { class: 'connect-form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'address' }, 'Pi-hole address'), addr),
    h('div', { class: 'field' }, h('label', { for: 'password' }, 'Password'), pass),
    totpRow,
    h('label', { class: 'check' }, rem, ' Remember me on this PC'),
    trustRow,
    alert,
    button,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    onSubmit({ address: addr.value, password: pass.value, totp: totp.value.trim(), remember: rem.checked, trustCert: trust.checked });
  });
  addr.addEventListener('input', () => { trustRow.hidden = !/^\s*https:/i.test(addr.value) && trustRow.dataset.forced !== '1'; });

  root.replaceChildren(
    h('main', { class: 'connect' },
      h('h1', {}, 'Connect to your ', h('span', { class: 'nowrap' }, 'Pi-hole')),
      h('p', { class: 'lede' }, 'Pi-Log reads live data from your Pi-hole and never changes its settings. If you use 2FA, you can also sign in with an app password.'),
      form,
    ),
  );

  const api = {
    showError(code, message) {
      alert.textContent = messageFor(code, message);
      if (code === 'TOTP_REQUIRED' || code === 'BAD_TOTP') { totpRow.hidden = false; totp.focus(); }
      if (code === 'CERT_UNTRUSTED') { trustRow.dataset.forced = '1'; trustRow.hidden = false; }
    },
    setBusy(busy) {
      button.disabled = busy;
      button.textContent = busy ? 'Connecting…' : 'Connect';
    },
  };
  if (/^\s*https:/i.test(address)) trustRow.hidden = false;
  if (error) api.showError(error.code, error.message);
  pass.focus();
  return api;
}
