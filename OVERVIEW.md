You fixed a button on your computer. Does it work on your phone? Tap the `localhost` link in Paseo and try it before you deploy. When you place a test order on your phone, your development server saves it on your computer.

Lobi sends requests over your existing Paseo connection. You don't need a public URL or a separate tunnel. Keep Paseo and the development server running on your computer. You can also open local HTML files without a server.

**Stream large videos from your computer**

Lobi can play videos that Paseo would otherwise offer as downloads. On supported devices, playback starts while Lobi buffers the next part. Swipe sideways to preview a timestamp and lift your finger to seek. On an iPad trackpad, use two fingers.

Install FFmpeg and ffprobe on your computer. A slow connection can interrupt playback. Devices without Media Source support download the prepared MP4 before playback, up to 128 MiB.

**Share a wide table in one image**

Tap **Copy image** above a Markdown table in chat and paste it into a message. The image includes the columns off screen and keeps your theme colors. To edit the cells in a spreadsheet, choose **Copy table** instead. Use this option if the table is too large for one image.

**Browse photos in chat**

Consecutive screenshots share one row. Tap the edge of the next photo or swipe across the gallery. Tap the center photo to open it. On iPad, swipe with two fingers on the trackpad or use the arrow keys to browse. When you zoom in, a swipe pans the photo.

Use the arrows below the photo to move one image at a time. At either end, the arrow for that direction dims. On a computer, drag the photo or hold Shift and scroll the mouse wheel.

To stack photos vertically, turn off **Group photos in a gallery** in Lobi settings. Each device remembers its own choice. If another plugin renders the reply, photos may appear separately.

**Read long replies and documents**

Open a code block full screen and wrap long lines. Wide Markdown tables scroll sideways within the reply. Checking a task in a Markdown file updates the original on your computer.

For PDFs, your computer renders the pages near your reading position. Install Poppler on the computer. If the viewer picker stalls on a large PDF, open a small PDF first and set Lobi as the default.

Preview Word, PowerPoint and Excel files. Fonts and layout may differ from the original. Scroll through CSV and TSV rows, switch between JSON source and tree views, or preview pictures and text inside a ZIP without extracting it. Lobi also plays audio.

For HEIC and HEIF previews, we recommend the Python packages `Pillow` and `pillow-heif` on your computer. TIFF only needs `Pillow`.

**Before opening a link**

Allow Lobi on each device and choose it when Paseo asks for a viewer. If a file path has stray invisible characters at either end and the original path fails, Lobi checks the corrected path in the same workspace. Only open pages you trust. HTML scripts can send requests to your computer.
