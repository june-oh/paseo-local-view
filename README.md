![The same localhost link on mobile with and without Lobi](assets/hero.png)

# Lobi for Paseo

**Another deployment just to try a button on your phone?**

Deploying every prototype to Vercel leaves you with test sites to clean up. **Keep the app running on your computer and tap its localhost link in mobile Paseo.** Lobi uses your existing Paseo connection to reach it.

**Same phone, same links**

We tested on an Android emulator with all plugins off, then with only Lobi enabled. Stock Paseo could expand a list inside an HTML file. The localhost link opened in the phone browser and the connection failed. With Lobi, the same address reached the PC server and we could save an order.

In the tour, a tap on the phone adds a test order. The server on the PC processes the request. A separate check on the PC confirms that the order count went from 1,284 to 1,285. No public URL or separate tunnel setup was needed.

![Mobile → PC](assets/orders.png)

[Watch the 60-second tour](https://cdn.jsdelivr.net/gh/june-oh/paseo-local-view@v0.3.0/Lobi.mp4) · [한국어](README.ko.md) · [Install](#install) · [Full screen](#full-screen-on-your-phone) · [Changelog](CHANGELOG.md)

## Install

Run this on the computer that hosts Paseo (0.21.5 or later).

```sh
paseo plugin add git:june-oh/paseo-local-view
```

On each phone, open **Settings → Plugins → Lobi** and tap **Allow on this device**. If you already use Local View, the plugin ID is still `local-view`.

Tap a file link in chat or select a file from the Files panel. Choose Lobi when prompted. Make it the default for formats you use often.

**“File not found” again?**

Stray invisible characters at the ends of a path can break a mobile chat or Markdown link. If the original path is missing, Lobi checks the corrected path in the same workspace. When the file exists, you can open it without asking for a new link.

![Lobi](assets/links-fixed.png)

## Documents and data

Preview Word (.docx), PowerPoint (.pptx) and Excel (.xlsx). Fonts and layout can differ from the original. Scroll through Excel, CSV and TSV rows. Read JSON as written or switch to a tree. Search code and logs.

![Excel](assets/office.png)

**Markdown**

Tick a task in the preview to change the original file on your computer immediately. If another editor changed the file, reopen it before trying again.

![Markdown](assets/tasks.png)

**Photos and archives**

Zoom in, swipe between photos and pull down to close. Your computer converts HEIC, HEIF and TIFF previews. Browse ZIP folders and preview supported pictures and text without extracting the archive. Install Pillow for TIFF and add pillow-heif for HEIC on the host. ZIP previews support up to 5,000 entries, 2 MiB per text file and 24 MiB per picture. Audio formats include MP3, M4A, WAV and FLAC.

## Tap a link in chat

Leave the development server running on the computer. Tap its localhost link in chat.

In **Settings → Plugins → Lobi → Localhost links**, choose how this device opens links in completed assistant replies for the selected host. **Default** keeps Paseo’s usual behavior on desktop and web and Lobi’s existing mobile handler (the last host to load Lobi). **Lobi screen** opens on the chat’s host with the host picker. **Workspace tab** reuses a tab for the same URL in the chat’s workspace, falling back to the Lobi screen if unavailable. On mobile, copying a routed link can include a temporary `lobi-host` fragment.

![Tap the localhost link in Paseo to open the app on your computer](assets/localhost.png)

### How does it reach my PC?

A tap sends a request through the existing Paseo connection to the plugin on your computer. The plugin contacts the local server or reads the HTML file and its resources. It sends the response back over the same connection. The phone renders the page inside Paseo. Keep the computer and Paseo running. For localhost, keep the development server running too.

Tap an HTML, PDF or video link and choose Lobi if asked. If you have only a path or another viewer opens, you can also type `/view weekly.html` in chat. Relative paths start in the chat’s working directory.

## Full screen on your phone

Tap **Full screen** next to the address. Tap **×** in the upper right to return, or use Android Back. The page stays inside Paseo. No tunnel or VPN is required.

Switching views runs the page scripts again. Lobi tries to restore your scroll position and ordinary form fields. Passwords, file selections and JavaScript state do not carry over. If the page reports an error, tap the warning icon in the toolbar.

![The HTML report in full screen](assets/full-screen.png)

## Read a PDF

Install Poppler’s `pdfinfo` and `pdftoppm` on the computer. Lobi renders pages near the screen. Add `pdftotext` to find pages by their embedded text. The viewer does not support OCR, text selection or password-protected PDFs.

If the viewer picker stalls on a large PDF, open a small PDF first. Choose **Lobi**, check **Don't ask me again** and tap **Use**. Then reopen the large PDF.

## Play a video from your computer

Install FFmpeg (including ffprobe and the libx264 encoder) on the computer. Both commands must be available to the Paseo daemon. Open a trusted MP4, M4V, MOV or WebM file with Lobi, or type `/view clips/demo.mp4` in the chat.

Lobi uses the built-in video controls. It sends H.264 (8-bit 4:2:0) and AAC without recompressing them. FFmpeg converts other tracks on the computer.

FFmpeg splits the video into small fragments on your computer. On devices with Media Source support, playback starts before the whole file arrives. Lobi fetches upcoming fragments and clears older ones to limit memory use. Playback can still pause if the connection cannot keep up with the video bitrate.

Devices without Media Source support download the prepared MP4 before playing it. This fallback accepts up to 128 MiB. Playback starts muted where autoplay is allowed. The Paseo daemon logs playback timing and transfer statistics locally without file names.

Stock Paseo offered a download for our sample MP4. Lobi played the same file. On supported devices it buffers ahead to reduce pauses when streaming large videos.

![Streaming a large video from a PC](assets/media.png)

## Access and limits

Version 0.3.0 removes the external browser copy. You no longer need cloudflared.

- Open only trusted pages. Scripts run on your phone and can request resources from your computer. Lobi blocks the Paseo daemon port and checks CORS for requests across ports.
- For HTML pages, file access is limited to supported web files in the page folder and, when available, the chat workspace. Lobi blocks hidden paths within those folders. Keep secrets out of web assets.
- Each web asset or localhost response can be up to 24 MiB. Do not rely on stored data persisting after you close the viewer.
- Web workers, service workers and iframes pointing to localhost are unsupported.

Full screen was checked on iPhone and the Android emulator. The comparison uses sample data on the same Android emulator.

## Credits

Rebuild the bundled viewers with `npm ci`, `npm run build:office`, `npm run build:reader` and `npm run build:zip`. Third-party notices ship in [office.txt](licenses/office.txt), [reader.txt](licenses/reader.txt) and [zip.txt](licenses/zip.txt).

The Paseo mark identifies the host app. The tour uses sample data, Android emulator captures, and an original instrumental track made with Sound.

| Work | Author and license | What this plugin uses |
| --- | --- | --- |
| [Paseo Portal](https://github.com/zwpride/paseo-portal) | zwpride, Apache-2.0 | The method: the page asks the app, and the app asks the computer. Parts of `server/source.ts`, `server/page.ts`, `server/bridge.ts` and `client/viewer.tsx` are adapted from it. |
| [ES Module Shims](https://github.com/guybedford/es-module-shims) | Guy Bedford, MIT | `server/shims.ts` is a copy of version 2.8.4. It loads module scripts. |

Each file that uses other work names it at the top. The license texts are in `licenses/`.

## License

Apache-2.0
