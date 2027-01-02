# Changelog

## 0.4.1

### 한국어

- 사진을 앞뒤로 넘길 때 비율이 달라지던 문제를 고쳤습니다. 가로 사진을 더 넓게 보여 주고 이동 버튼을 사진 아래에 모았습니다. PC에서는 마우스로 끌거나 Shift 키를 누른 채 휠을 굴려 사진을 넘길 수 있습니다.
- HTML 페이지에서 폼 제출과 대화상자 확인 버튼이 작동하지 않던 문제를 고쳤습니다. 같은 페이지 안의 링크를 따라갈 때 화면을 다시 불러오지 않습니다. WebSocket 연결을 닫기 전에 마지막 메시지를 보냅니다.
- 로컬 파일을 새로고침할 때 원래 경로에서 다시 엽니다. 파일명에 #이나 %가 있거나 Windows 드라이브 문자의 대소문자가 달라도 파일을 찾습니다.
- 동영상 플레이어가 다시 열릴 때 재생 상태와 음소거 설정을 복원합니다.
- Markdown 표 안의 줄바꿈, 스프레드시트로 복사한 숫자의 부호, 파일 앞에 바이트 순서 표시가 있는 JSON의 처리 오류를 고쳤습니다.

### English

- Keep photos in proportion when you swipe back and forth. Give wide photos more room and keep both navigation arrows below the gallery. Drag or use Shift and the mouse wheel on desktop.
- Fix HTML form submission, dialog buttons and links within a page. Keep the last WebSocket message when a page closes the connection.
- Reopen local files on refresh. Handle file names with # or % and Windows paths with different drive letter case.
- Restore playback and mute settings when the video player remounts.
- Fix line breaks in Markdown tables, signed numbers in spreadsheet copies and JSON files with a byte order mark.

## 0.4.0

### 한국어

- 채팅 갤러리를 기기별로 끌 수 있습니다. PC에서 세로 사진 양옆의 빈칸을 누르면 앞뒤 사진으로 이동합니다. 넓은 표는 화면 밖의 열까지 이미지로 복사할 수 있습니다.
- 채팅에 연달아 올라온 사진을 가로 갤러리로 묶었습니다. 양옆 사진을 눌러 넘길 수 있습니다. 전환 후에도 가운데 사진이 흐리거나 세로로 늘어나던 문제를 고쳤습니다.
- 선택한 사진이 작으면 갤러리를 열 때 원본도 함께 보냅니다. 큰 사진은 필요할 때 불러옵니다. 전송 중 응답이 누락되면 해당 구간을 다시 요청합니다.
- iPad에서 트랙패드로 사진을 넘기고 동영상 재생 위치를 바꿀 수 있습니다. 사진 뷰어에 방향키를, 뷰어에 Esc 키를 연결했습니다. 글을 입력할 때는 채팅 갤러리가 방향키를 가로채지 않습니다.
- 영상을 탐색한 뒤 재생이 멈추면 다시 재생을 시도합니다. 아래로 끌다가 닫기를 취소하면 영상이 제자리로 돌아오도록 수정했습니다.
- 채팅의 코드와 텍스트 블록을 전체 화면으로 열 수 있습니다. 코드 줄바꿈을 선택할 수 있고, 넓은 Markdown 표는 표 안에서만 가로로 스크롤됩니다.
- HTML 발표 자료에서 문서 전체 화면을 요청할 때 스크립트 오류가 나던 문제를 고쳤습니다. 일부 발표 자료는 화면을 전환해도 보던 장을 유지합니다.

### English

- Turn the chat gallery off per device. Click the space beside a portrait on desktop to move between photos. Copy a wide table as an image, including columns outside the screen.
- Browse consecutive chat images in a horizontal gallery. Tap either edge to move one image. Fixed photos staying dim or stretching after a swipe.
- Send small selected photos with the gallery, load large originals on demand and retry missing image chunks.
- Swipe on an iPad trackpad to browse photos and seek in videos. Use arrow keys in the photo viewer and Esc to exit. The chat gallery leaves arrow keys alone while you type.
- Retry playback if a playing video stalls after seeking. Return the video to its original position when you cancel a downward swipe.
- Open code and plain text blocks full screen, toggle code wrapping and scroll wide Markdown tables within the reply.
- Route HTML document fullscreen requests through Lobi to prevent script errors in presentations. Some slide decks also retain the current slide when switching views.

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
