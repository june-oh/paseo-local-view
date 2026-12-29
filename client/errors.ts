import { language } from "../shared/i18n";

// RPC errors from older hosts have no message IDs. Leave unknown diagnostics intact.
const ru = new Map(Object.entries({
	"Binary file.": "Двоичный файл.",
	"Cannot decode this media file. Check the file and FFmpeg on the computer.": "Не удалось декодировать файл. Проверьте файл и FFmpeg на компьютере.",
	"Cannot draw PDF page.": "Не удалось отобразить страницу PDF.",
	"Cannot open this PDF. Check that it is readable and unlocked.": "Не удалось открыть PDF. Проверьте доступ к файлу и защиту паролем.",
	"Cannot prepare this media file.": "Не удалось подготовить медиафайл.",
	"Cannot preview this Office file. Check its format and password protection.": "Не удалось открыть документ Office. Проверьте формат и защиту паролем.",
	"Cannot preview this image. Check the file or install Pillow and pillow-heif on the host.": "Не удалось показать изображение. Проверьте файл или установите Pillow и pillow-heif на компьютере.",
	"Choose a local document.": "Выберите документ на компьютере.",
	"Choose a local video or audio file.": "Выберите видео или аудиофайл на компьютере.",
	"Choose a PDF file.": "Выберите PDF.",
	"Choose a visible picture.": "Выберите изображение, которое не скрыто.",
	"Document changed. Reload it.": "Документ изменился. Откройте его заново.",
	"Document text exceeds the preview limit.": "Слишком много текста для предпросмотра.",
	"Empty or missing media file.": "Медиафайл пуст или отсутствует.",
	"Image decoder busy. Try again.": "Декодер изображений занят. Повторите попытку.",
	"Incomplete MP4.": "Неполный файл MP4.",
	"Install FFmpeg and ffprobe on the Paseo computer.": "Установите FFmpeg и ffprobe на компьютере с Paseo.",
	"Install Poppler (pdfinfo, pdftoppm and pdftotext) on the Paseo computer.": "Установите Poppler (pdfinfo, pdftoppm и pdftotext) на компьютере с Paseo.",
	"Invalid link": "Некорректная ссылка",
	"Invalid Markdown document": "Некорректный документ Markdown",
	"Invalid photo request.": "Некорректный запрос фотографии.",
	"Invalid preview": "Ошибка предпросмотра",
	"Invalid ZIP path": "Некорректный путь к ZIP-архиву",
	"Invalid ZIP target": "Неверный файл ZIP",
	"Invalid ZIP": "Некорректный ZIP-архив",
	"Media file changed. Reload it.": "Медиафайл изменился. Откройте его заново.",
	"Media player busy. Try again.": "Проигрыватель занят. Повторите попытку.",
	"No playable audio track.": "Нет доступной для воспроизведения аудиодорожки.",
	"Not a document asset.": "Ресурс не относится к документу.",
	"Not a file": "Это не файл",
	"Office preview busy. Try again.": "Просмотрщик Office занят. Повторите попытку.",
	"Office preview supports files up to 256 MiB.": "Можно просматривать документы Office размером до 256 МБ.",
	"Open a PDF first.": "Сначала откройте PDF.",
	"Open documents directly from Paseo.": "Открывайте документы прямо из Paseo.",
	"Open media directly from Paseo.": "Открывайте медиафайлы прямо из Paseo.",
	"Open PDFs directly from Paseo.": "Открывайте PDF прямо из Paseo.",
	"Outside document folder": "За пределами папки документа",
	"Outside the video.": "За пределами видео.",
	"PDF changed. Reload it.": "PDF изменился. Откройте его заново.",
	"PDF changed.": "PDF изменился.",
	"PDF preview busy. Try again.": "Просмотрщик PDF занят. Повторите попытку.",
	"PDF preview supports 1 to 5000 pages.": "Можно просматривать PDF объёмом от 1 до 5000 страниц.",
	"Picture unavailable.": "Изображение недоступно.",
	"Preview unavailable.": "Предпросмотр недоступен.",
	"Reload the video.": "Обновите видео.",
	"Search in progress.": "Идёт поиск.",
	"This file has no playable video track.": "В файле нет доступной для воспроизведения видеодорожки.",
	"Too many document parts.": "В документе слишком много компонентов.",
	"Unsupported image": "Формат изображения не поддерживается",
	"Unsupported ZIP names.": "Имена файлов в ZIP-архиве не поддерживаются.",
	"Video stream expired.": "Сеанс воспроизведения истёк.",
	"Video stream replaced.": "Видеопоток заменён.",
	"Workbook exceeds the preview limit.": "Книга слишком большая для предпросмотра.",
	"Worksheet exceeds the preview limit.": "Лист слишком большой для предпросмотра.",
	"ZIP changed. Reload the archive.": "ZIP-архив изменился. Обновите его.",
	"ZIP checksum mismatch.": "Контрольная сумма ZIP-архива не совпадает.",
	"ZIP exceeds 5,000 entries.": "В ZIP-архиве больше 5000 элементов.",
	"A web page cannot read files.": "Веб-странице запрещено читать файлы.",
	"Choose HTML, an Office document, a PDF, an image, audio or a video.": "Выберите HTML, документ Office, PDF, изображение, аудио или видео.",
	"Only pages on this computer open here.": "Здесь можно открывать только страницы с этого компьютера.",
	"The rest of this answer is gone. Reload the page.": "Остальная часть ответа недоступна. Обновите страницу.",
	"This page was open too long. Reload it.": "Сеанс истёк. Обновите страницу.",
	"Outside the page's folder": "За пределами папки страницы",
	"Not a file for a web page": "Файл недоступен для веб-страницы",
	"File too large": "Файл слишком большой",
	"Not found": "Не найдено",
	"The answer is larger than 24 MB.": "Размер ответа превышает 24 МБ.",
	"The local server did not answer in 25 seconds.": "Локальный сервер не ответил за 25 секунд.",
}));
export function errorText(message: string, locale: string) {
	if (language(locale) !== "ru") return message;
	if (message.startsWith("No file at ")) return "Файл не найден: " + message.slice(11);
	return ru.get(message) ?? message
		.replace(/^Not loaded: (.+)$/, "Не удалось загрузить: $1")
		.replace(/^Not a picture this phone can show: (.+)$/, "Устройство не может показать изображение: $1")
		.replace(/^This form sends to (.+), which this viewer does not open\.$/, "Форма отправляет данные на $1. Этот адрес недоступен в просмотрщике.")
		.replace(/^Nothing answers at (.+)\. Is the server running\?$/, "Нет ответа от $1. Сервер запущен?")
		.replace(/^Port (\d+) is Paseo's own and does not open here\.$/, "Порт $1 занят Paseo и недоступен здесь.")
		.replace(/^(.+) does not allow this page to read it \(CORS\)\.$/, "$1 запрещает странице читать данные (CORS).");
}
