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

## Charts

`charts.js` and `charts.css` draw every chart with HTML and SVG. The same two files ship in PennyWise+ and PennyWise+ Finance: change both together.

- **One colour per meaning.** Income is blue, spending amber, money kept green, a shortfall red. Income and spending are not green and red, because many people cannot tell those apart.
- **Lengths before slices.** Ranked bars in one colour for "which is biggest". A ring only for shares of one total, with five parts at most and the rest as "Other".
- **Every chart can be read.** Point, tap or use the arrow keys. The figure above the chart changes, and a table is there for screen readers.
- **Movement shows change.** Bars go from the old value to the new one, and a number rolls only when it changed. Nothing loops, and reduced motion turns it all off.
- No gradients, glow, 3D or second y-axis.

## 3D art

- 3D is for rewards only: rank coins and earned medals. Charts, buttons and icons stay flat.
- Rendered in Blender by `tools/art/`. Transparent, no shadow, and readable in light and dark.
- A spin plays once, on a new rank or level or when the coin is pressed, and lands on the still image. With reduced motion, or if the frames cannot load, only the still shows.
- Locked ranks show a faded coin; locked awards stay a flat ring.
