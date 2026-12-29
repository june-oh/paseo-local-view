# Changelog

## Unreleased

- Choose how to open localhost links in completed assistant replies for each host on this device: keep the default behavior, open the Lobi screen, or reuse a workspace tab.

## 0.3.0

- Recover mobile chat file links with stray invisible characters at path boundaries, including links in replies with interactive cards. Repair missing paths in Markdown and open localhost in front of the mobile Markdown viewer.

- Preview DOCX, PPTX and XLSX. Filter spreadsheet rows, scroll through CSV and TSV, and switch JSON between source and tree views.
- Search code and text, follow local Markdown links and save checkbox changes directly to the original Markdown file.
- Browse ZIP contents and preview supported images and text without extracting the archive.
- Swipe through photos, preview HEIC and TIFF, and play MP3, M4A, WAV and FLAC audio.
- Search PDF text with Poppler. Improve video controls in landscape and return to the existing chat when closing a page.
- Show document details and copy the path. Remove the experimental Cloudflare browser copy and its setup.
- Include the Office and archive dependencies in the distribution. Refresh the English and Korean guides and the 60-second tour.

## 0.2.3

- Show how to tap a localhost link in Paseo, preview HTML without deploying and stream a 47 MB video from a PC. Update the cover, English and Korean guides and gallery.
- Viewer behavior and permissions are unchanged.

## 0.2.2

- Serve the same tour through a pinned jsDelivr URL so browsers and the registry receive video/mp4.

## 0.2.1

- Add a 23-second tour to the plugin gallery and both READMEs. The cover now identifies Lobi as a plugin for Paseo.
- No changes to the viewer or its permissions.

## 0.2.0

- Preview local PDFs one page at a time. Defer offscreen images in HTML.
- Play videos with native controls and a rolling buffer. Pass compatible H.264 and AAC tracks through without re-encoding.
- Open the current page full screen inside Lobi on mobile. Tap × or use Android Back to return. The viewer restores common form controls and page scroll when possible.
- Add an optional one-time browser copy through a Cloudflare Quick Tunnel. Configure the executable with `LOBI_CLOUDFLARED` or a path file.
- The plugin is now called Lobi and has a new logo. The plugin id is still `local-view`, so your settings stay.
- Fix "No file at" when you open an HTML file of the workspace from a file tab.
- Refuse a path on another computer, such as `\\server\page.html`.
- Fix pages with many large pictures, where the pictures stayed empty. A few load at a time, the ones on the screen first. A failed picture is asked for again, and the error list names it if it still fails.
- Fix pages that change their own address, such as `new URL(location)` with `history.replaceState`. The query was added twice, and other values in it were lost.
- Two quick taps on a button no longer zoom the page. Two fingers still zoom.
- Remove the list under the last answer. Use `/view` when a file opens in another viewer.
- Add the panel `local-view/page`, so another plugin can open a page here whatever your "Open .html files with" choice is. On a phone it has a close button that goes back to the chat.

## 0.1.0

- Open HTML files, pictures and localhost pages inside the Paseo app on a phone.
- Catch taps on localhost links.
- List the pages and pictures of the last answer below it.
- Add the `/view` command.
