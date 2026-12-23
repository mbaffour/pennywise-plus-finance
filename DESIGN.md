# PennyWise+ Finance design rules

The same system as PennyWise+, so the two feel like one family.

- **Colour.** Neutral graphite, one amber accent. Green, red and amber text mean something (income, over, close). No gradients, glows or coloured side stripes.
- **One primary button** per view. Chosen tabs and filters are neutral, not amber.
- **Type.** Inter, sentence case, tabular numbers, nothing under 12px.
- **Layout.** Rows with hairlines inside one card. Tap targets are 44px on phones, forms rise from the bottom.
- **Rewards.** `gamify.js` works everything out from the records. XP is for keeping records, never for how much is earned, spent or owned, and it is capped per day. Deleting an entry takes its XP back. The first run, a restore and sample data stay silent. It can be switched off.
- **Receipts.** Nothing read from a photo is saved until the person has checked it. The receipt's total wins over the lines; any difference is shown.
- **Safety.** Everything typed, imported or read goes through `esc()`. Actions use `data-act`, never inline script.
- **Shared files.** `gamify.js`, `icons.js`, `receipt.js`, `receipt.css` and `vendor/ocr/` are the same in both apps. Change both together.
