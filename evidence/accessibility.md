# SC-009 accessibility review

January 2, 2027 · [Application scope](../docs/submission/scope.md) · **Partial.** Chromium desktop and touch emulation were exercised. Physical phone wallet return, actual screen reader speech, and unaided human keyboard completion remain **untested**. Automated checks do not certify WCAG conformance.

## Observations and fixes

| Area | Result |
| --- | --- |
| Home and footer | Reproduced 424 CSS pixels of unused footer content width at 1920 px. Removed the inherited flex justification and made the grid fill the content area. Tested both footer rows at 320, 390, 768, 1024, 1440 and 1920 px with 16 and 32 px root text. Keyboard activation reaches Payment evidence. |
| Calculator | At 320 px with doubled text, the example label ran past the viewport and a person's name collided with their result. The label now wraps and a narrow card stacks the outcome. Keyboard edits, reset, replay navigation and reload passed in forced colors with reduced motion. |
| Invitation, shortfall, receipt and verifier | Resized the decorative fold to keep invoice headings visible. Checked the positions of visible inputs, headings, amounts, links and buttons at 200% root text. Used synthetic timed coverage, shortfall and partial receipt fixtures. The desktop and 320 px mobile suites include axe checks, shortfall recovery and verifier dialog interaction. |
| Account changes | A mid-read wallet switch clears stale receipt values from both rendered text and the Chromium accessibility tree. Tested network changes, relayer failure and unexpected SDK diagnostics. No real device or assistive technology claim follows from this result. |

## Reproduce the synthetic captures

After `npm ci`, installing Playwright Chromium and `npm run build`, use PowerShell from the project root.

```powershell
$env:REVIEW_CAPTURE = '1'
try {
  npx playwright test release.spec recovery.spec verify.spec --workers=3 -g "opening and calculator|shortfall stays|paid status remains|invite route explains|signed-out verifier displays|unexpected receipt"
} finally {
  Remove-Item Env:REVIEW_CAPTURE
}
```

The [layout helper](../tests/e2e/review-layout.ts) writes only synthetic views under the ignored `.taste-skill/release/` directory. The stems are `opening`, `example`, `invitation`, `shortfall`, `receipt` and `verifier`. Append `-320.png`, `-390.png`, `-768.png`, `-1024.png` or `-1440.png`. Inspect the full images for hidden content and overlap. Measurements alone miss those defects. Do not enable capture in private sessions.

## Manual device kit

1. Use a clean browser profile, a controlled synthetic bill and disposable chain 97 wallets. Record only OS, browser, assistive technology version, text scale and pass/fail by step. Never record video, speech output, wallet screens, addresses or values.
2. On desktop, navigate by Tab, Shift+Tab, Enter, Space and Escape. Check the skip link, menu return focus, example edits, validation, recovery, QR dialog, evidence links and reader order. Repeat with a screen reader and contrast mode.
3. On a physical phone at 200% text, check the invitation, provider, cap, combined maximum, consent and deadline. Switch to the wallet and cancel. Confirm return to the correct round without a duplicate prompt. Repeat with an authorized test confirmation. Rotate and reload.
4. With speech enabled, reveal a synthetic receipt, hide it and change account during a second read. Confirm that neither old amounts nor queued announcements survive. Test switching chains and disconnecting. Stop and record a defect if any prior private detail remains.
5. Check a failed bill, independent claim and expired verifier with screen reader navigation. A stale verifier must not offer a claim. Recheck all blocking defects on the same revision before recording a human pass.
