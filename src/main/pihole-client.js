function fail(code, message, status) {
  return Object.assign(new Error(message), { code, status });
}

/** Talks to a Pi-hole v6 API: session login, X-FTL-SID header, one transparent re-login on 401. */
class PiholeClient {
  constructor({ baseUrl, password, totp, fetchImpl = fetch, timeoutMs = 8000 }) {
    this.baseUrl = baseUrl;
    this.password = password;
    this.totp = totp;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.sid = null;
    this.loginInFlight = null;
  }

  async #send(path, init = {}) {
    try {
      return await this.fetchImpl(this.baseUrl + path, { ...init, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (e) {
      const detail = `${e?.message ?? ''} ${e?.cause?.code ?? ''} ${e?.cause?.message ?? ''}`;
      if (/cert|self[- ]signed|SSL/i.test(detail)) {
        throw fail('CERT_UNTRUSTED', `Pi-hole at ${this.baseUrl} has a certificate this PC does not trust`);
      }
      throw fail('UNREACHABLE', `Cannot reach Pi-hole at ${this.baseUrl}`);
    }
  }

  login() {
    this.loginInFlight ??= this.#doLogin().finally(() => { this.loginInFlight = null; });
    return this.loginInFlight;
  }

  async #doLogin() {
    const body = { password: this.password };
    if (this.totp) body.totp = Number.isNaN(Number(this.totp)) ? this.totp : Number(this.totp);
    const res = await this.#send('/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    const session = json.session ?? {};
    if (res.ok && session.valid && session.sid) {
      this.sid = session.sid;
      return;
    }
    this.sid = null;
    if (res.status === 401 || res.status === 400) {
      const message = String(session.message ?? '');
      if (/2fa|totp|token/i.test(message)) {
        throw this.totp ? fail('BAD_TOTP', 'The 2FA code was not accepted', res.status) : fail('TOTP_REQUIRED', 'Pi-hole needs a 2FA code', res.status);
      }
      throw fail('BAD_PASSWORD', 'Pi-hole rejected the password', res.status);
    }
    throw fail('HTTP', `Pi-hole login failed (HTTP ${res.status})`, res.status);
  }

  async #getOnce(path) {
    return this.#send(path, { headers: { 'x-ftl-sid': this.sid, accept: 'application/json' } });
  }

  async get(path) {
    if (!this.sid) await this.login();
    const usedSid = this.sid;
    let res = await this.#getOnce(path);
    if (res.status === 401) {
      // Someone else may already have logged in again; only log in if the session we used is still current.
      if (this.sid === usedSid) await this.login();
      else if (this.loginInFlight) await this.loginInFlight;
      res = await this.#getOnce(path);
    }
    if (!res.ok) throw fail('HTTP', `Pi-hole answered HTTP ${res.status} for ${path}`, res.status);
    return res.json();
  }
}

module.exports = { PiholeClient };
