# Debugging

Carrefour Select logs with the prefix `[Carrefour Select]`.

## Page console

On a Carrefour tab, open DevTools with `F12` or `Cmd+Option+I`, then select the **Console** tab. Look for:

- loader transitions and stop reasons;
- `Detection mismatch` warnings;
- `Identity collisions` in diagnostic mode;
- clipboard errors;
- CAPTCHA, cookie-dialog or site-error messages.

The temporary product diagnostic is enabled without rebuilding:

```js
CarrefourSelectProductTools.setProductDetectionDebug(true)
```

Run **Tout sélectionner** or complete the load, then inspect `[Carrefour Select][diagnostic]`. Disable it when finished:

```js
CarrefourSelectProductTools.setProductDetectionDebug(false)
```

The diagnostic fields are independent:

```text
Carrefour counter total
Raw product articles
Valid product cards
Unique identities
Selected products
Exported products
```

If raw articles equal the Carrefour total but valid cards are lower, inspect `Rejected real product cards` and its `rejectionReasons`. If valid cards equal the total but unique identities are lower, inspect `Identity collisions`; repeated DOM placements may be intentional, while different seller/offer query parameters should remain distinct.

The toolbar uses the same separation: `validProductCards - uniqueProductIdentities` is shown as **doublons Carrefour ignorés**, while a deficit between the counter and valid cards is shown as a non-detection warning. The counter is never used to manufacture a missing selection.

## Service worker console

Open `chrome://extensions`, find Carrefour Select, click **Service worker**, and inspect its console. Badge updates and content-script connection errors are reported there. Reloading the extension resets the in-memory per-tab visual state; refresh the Carrefour tab afterwards so its content scripts are aligned.

## Extension page

On `chrome://extensions`:

- **Errors** shows manifest or runtime errors surfaced by Chrome;
- **Reload** applies a local source change;
- the extension details confirm that no broad site access was requested.

## Safe reproduction checklist

1. Open a fresh Carrefour search in a single tab.
2. Confirm the badge is `OFF` before clicking the action.
3. Start one load and wait for `OK` or a deliberate `ERR`.
4. Capture only diagnostic counts and sanitized URLs; never include cookies, account data or full page dumps in an issue.
5. Stop immediately with the action icon if the site shows a challenge or unexpected navigation.
