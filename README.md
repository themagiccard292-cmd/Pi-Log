# Pi-Log

A desktop dashboard for [Pi-hole](https://pi-hole.net) v6. It shows the percent of queries blocked, a live feed of
domains being blocked right now, a searchable query log, your most blocked domains and busiest devices, and a
blocked-versus-allowed chart. It only reads from your Pi-hole; it never changes its settings.

## Get the app

Pi-Log ships as a single portable Windows program, `Pi-Log.exe`. Nothing to install.

1. Open the **Actions** tab of this repository and pick the latest **Build Windows exe** run.
2. Download the **Pi-Log-windows** artifact, unzip it, and double-click `Pi-Log.exe`.

Windows SmartScreen will warn that the app is from an unknown publisher, because the exe is not code-signed.
Choose **More info**, then **Run anyway**.

## First run

1. Enter your Pi-hole address. `http://pi.hole` works on most home networks; an IP such as `http://192.168.1.2` also works.
2. Enter your Pi-hole password. If you use 2FA, create an **app password** in Pi-hole (Settings, Web interface / API) and use that,
   or type your 2FA code when Pi-Log asks for it.
3. Tick **Remember me on this PC** to skip this next time. The password is stored encrypted with Windows' own credential protection.

If you use an `https://` address, Pi-hole's certificate is usually self-signed and Windows will not trust it.
Pi-Log will say so; tick **Trust this certificate** to continue for that address only.

## Known limits

- Built for the Pi-hole v6 API. Pi-hole v5 is not supported.
- The v6 endpoint names and response fields were written from the v6 documentation, not checked against a live Pi-hole.
  If a panel shows "Some data didn't load", the fix is in one file: `src/main/endpoints.js`.
- The exe is unsigned (see above).

## Develop

```bash
npm install
npm test          # unit tests, plus browser tests if Playwright is installed
npm start         # run the app
npm run dist      # build the portable exe (on Windows)
```
