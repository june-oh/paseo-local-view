# Lobi pre-update checks

Run from the repository root with Node 22.19 and Python 3.12+. Install FFmpeg
(including ffprobe) and a Korean font for the media tests and visual review.

    npm ci
    python -m pip install playwright==1.58.0 Pillow pillow-heif
    python -m playwright install chromium webkit
    npm run check
    npm run check:ux

The GitHub workflow runs on pushes, pull requests and manual dispatch. It
does not publish, access a Paseo account or upload screenshots. Review any
skipped media tests. The UI check uses synthetic content and the shipped
reader HTML with sample palettes. Check .ux-local/results.json and compare
the start and end screenshots. A wide grid may scroll within its own bounds.
A two-column note with Wrap on must fit. The check fails on remaining overflow.

## Before releasing UI changes

Use a separate test host with synthetic data. In real Paseo, check desktop
and phone widths in light and midnight. Repeat touch checks on native devices.
Keep evidence outside Git. Browser checks do not verify native chat.

- Open .ux-local/wide.md as a file. Also render its contents in a synthetic
  assistant answer, inline and in Full view. Check the last column, then
  scroll vertically from inside the table. Look for gesture conflicts, clipped
  cells, unclear scroll limits and loss of row context.
- Check Wrap, Source, search to the last column, landscape rotation, keyboard
  navigation and focus after closing. Verify long Korean labels and contrast.
- Check long CSV values, plain text, code, empty and failed loads. In long
  lists, expand an early group and switch to a later one. Verify row position
  before and after. Check that unrelated actions are never triggered.
- Record actual device, theme, flow, visual review, and remaining limitations
  locally. Repeat affected checks after any edit.
