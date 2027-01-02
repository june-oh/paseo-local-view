![Open a PC app from mobile Paseo](assets/hero.png)

# Lobi for Paseo

You fixed a button on your computer. Does it work on your phone? Tap the `localhost` link in Paseo and try it before you deploy. When you place a test order on your phone, your development server saves it on your computer.

Lobi sends requests over your existing Paseo connection. You don't need a public URL or a separate tunnel. Keep Paseo and the development server running on your computer. You can also open local HTML files without a server.

![Place a test order from your phone](assets/local.gif)

[Watch the 60-second tour](./Lobi.mp4) · [한국어](README.ko.md) · [Install](#install) · [Full screen](#full-screen-on-your-phone) · [Changelog](CHANGELOG.md)

**[What changed in v0.4.1](CHANGELOG.md#041)** · Photos keep their proportions as you browse. HTML dialogs close when you confirm, and links within a page no longer reload it.

## Share a wide table in one image

Tap **Copy image** above a Markdown table in chat and paste it into a message. The image includes the columns off screen and keeps your theme colors. To edit the cells in a spreadsheet, choose **Copy table** instead. Use this option if the table is too large for one image.

![Copy every column of a wide table](assets/table.png)

## Browse a reply in place

Consecutive screenshots share one row. Tap a photo at either edge to move one step, or tap the center photo to open it. Open a code block full screen to turn line wrapping on or off. Wide Markdown tables scroll horizontally within the reply.

Use the arrows below the photo to move one image at a time. At either end, the arrow for that direction dims. On a computer, drag the photo or hold Shift and scroll the mouse wheel.

To stack photos vertically, turn off **Group photos in a gallery** in Lobi settings. Each device remembers its own choice. If another plugin renders the reply, photos may appear separately.

![Chat gallery](assets/gallery.png)

## Use a trackpad and keyboard on iPad

- Swipe sideways with two fingers to browse photos. Zoom in to pan within a photo. The left and right arrow keys also move between photos.
- Swipe across a video to preview a timestamp. Lift your fingers to seek. A playing video resumes and a paused video stays paused.
- Swipe up to expand a video. Pull down far enough to dismiss a photo or video. Press Esc to leave full screen or close the viewer.

<details>
<summary>Trackpad preview</summary>

![Swipe on the trackpad](assets/trackpad.png)

</details>

## Install

Search for **Lobi** in the Paseo plugin registry. To install directly from GitHub, use the command below.

Run this on the computer that hosts Paseo (0.21.5 or later).

```sh
paseo plugin add git:june-oh/paseo-local-view
```

On each phone, open **Settings → Plugins → Lobi** and tap **Allow on this device**. If you already use Local View, the plugin ID is still `local-view`.

Tap a file link in chat or select a file from the Files panel. Choose Lobi when prompted. Make it the default for formats you use often.

**“File not found” again?**

Stray invisible characters at the ends of a path can break a mobile chat or Markdown link. If the original path is missing, Lobi checks the corrected path in the same workspace. When the file exists, you can open it without asking for a new link.

<details>
<summary>Link recovery preview</summary>

![Lobi](assets/links-fixed.png)

</details>

## Documents and data

Preview Word (.docx), PowerPoint (.pptx) and Excel (.xlsx). Fonts and layout can differ from the original. Scroll through Excel, CSV and TSV rows. Read JSON as written or switch to a tree. Search code and logs.

<details>
<summary>Excel preview</summary>

![Excel](assets/office.png)

</details>

**Markdown**

Tick a task in the preview to change the original file on your computer immediately. If another editor changed the file, reopen it before trying again.

<details>
<summary>Markdown preview</summary>

![Markdown](assets/tasks.png)

</details>

**Photos and archives**

Zoom in, swipe between photos and pull down to close. For HEIC and HEIF previews, we recommend installing the Python packages `Pillow` and `pillow-heif` on the computer running Paseo. For TIFF, `Pillow` alone is enough.

Browse ZIP folders and preview supported pictures and text without extracting the archive. ZIP previews support up to 5,000 entries, 2 MiB per text file and 24 MiB per picture. Audio formats include MP3, M4A, WAV and FLAC.

## Tap a link in chat

Leave the development server running on the computer. Tap its localhost link in chat.

<details>
<summary>localhost preview</summary>

![Tap the localhost link in Paseo to open the app on your computer](assets/localhost.png)

</details>

### How does it reach my PC?

A tap sends a request through the existing Paseo connection to the plugin on your computer. The plugin contacts the local server or reads the HTML file and its resources. It sends the response back over the same connection. The phone renders the page inside Paseo. Keep the computer and Paseo running. For localhost, keep the development server running too.

Tap an HTML, PDF or video link and choose Lobi if asked. If you have only a path or another viewer opens, you can also type `/view weekly.html` in chat. Relative paths start in the chat’s working directory.

## Full screen on your phone

Tap **Full screen** in Lobi. A presentation button that requests full screen for the HTML document also opens Lobi’s full-screen view. Use the minimize button at the top right to return.

Switching views runs the page scripts again. Lobi tries to restore your scroll position and ordinary form fields. Passwords, file selections and JavaScript state do not carry over. If the page reports an error, tap the warning icon in the toolbar.

## Read a PDF

Install Poppler’s `pdfinfo` and `pdftoppm` on the computer. Lobi renders pages near the screen. Add `pdftotext` to find pages by their embedded text. The viewer does not support OCR, text selection or password-protected PDFs.

If the viewer picker stalls on a large PDF, open a small PDF first. Choose **Lobi**, check **Don't ask me again** and tap **Use**. Then reopen the large PDF.

<details>
<summary>PDF preview</summary>

![PDF pages](assets/pdf.png)

</details>

## Play a video from your computer

Install FFmpeg (including ffprobe and the libx264 encoder) on the computer. Both commands must be available to the Paseo daemon. Open a trusted MP4, M4V, MOV or WebM file with Lobi, or type `/view clips/demo.mp4` in the chat.

Lobi uses the built-in video controls. It sends H.264 (8-bit 4:2:0) and AAC without recompressing them. FFmpeg converts other tracks on the computer.

FFmpeg splits the video into small fragments on your computer. On devices with Media Source support, playback starts before the whole file arrives. Lobi fetches upcoming fragments and clears older ones to limit memory use. Playback can still pause if the connection cannot keep up with the video bitrate.

Devices without Media Source support download the prepared MP4 before playing it. This fallback accepts up to 128 MiB. Playback starts muted where autoplay is allowed. The Paseo daemon logs playback timing and transfer statistics locally without file names.

On our Android emulator, Paseo offered a download for the sample MP4. Lobi played the same file.

![Streaming a large video from a PC](assets/media.png)

## Access and limits

Lobi opens pages inside Paseo. It does not require cloudflared.

- Open only trusted pages. Scripts run on your phone and can request resources from your computer. Lobi blocks the Paseo daemon port and checks CORS for requests across ports.
- For HTML pages, file access is limited to supported web files in the page folder and, when available, the chat workspace. Lobi blocks hidden paths within those folders. Keep secrets out of web assets.
- Each web asset or localhost response can be up to 24 MiB. Do not rely on stored data persisting after you close the viewer.
- Web workers, service workers and iframes pointing to localhost are unsupported.

Full screen was checked on iPhone and the Android emulator. The Android playback test used sample data.

## Credits

Rebuild the bundled viewers with `npm ci`, `npm run build:office`, `npm run build:reader`, `npm run build:zip` and `npm run build:dimensions`. Third-party notices ship in [office.txt](licenses/office.txt), [reader.txt](licenses/reader.txt), [zip.txt](licenses/zip.txt) and [image-size.txt](licenses/image-size.txt).

The Paseo mark identifies the host app. The tour illustrates these actions with sample data.

| Work | Author and license | What this plugin uses |
| --- | --- | --- |
| [Paseo Portal](https://github.com/zwpride/paseo-portal) | zwpride, Apache-2.0 | The method: the page asks the app, and the app asks the computer. Parts of `server/source.ts`, `server/page.ts`, `server/bridge.ts` and `client/viewer.tsx` are adapted from it. |
| [ES Module Shims](https://github.com/guybedford/es-module-shims) | Guy Bedford, MIT | `server/shims.ts` is a copy of version 2.8.4. It loads module scripts. |

Each file that uses other work names it at the top. The license texts are in `licenses/`.

## License

Apache-2.0
