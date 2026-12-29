import "./ts.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
const { gallery } = await import("../server/gallery.ts");
const { readerHtml } = await import("../client/reader-html.ts");
const i18n = await import("../shared/i18n.ts");
const { messages } = await import("../client/i18n.ts");
const { player } = await import("../server/player.ts");
test("file and archive sizes follow Paseo's language", () => {
	for(const source of ["file","archive"]) {
		for(const [bytes,want] of [[0,"0 Б"],[1023,"1023 Б"],[1536,"1,5 КБ"],[1048576,"1,0 МБ"],[1073741824,"1,0 ГБ"]])
			assert.equal(i18n.fileSize(bytes,"ru-RU",source),want);
	}
	assert.equal(i18n.fileSize(1536,"en","file"),"1.5 KiB");
	assert.equal(i18n.fileSize(1536,"ko","archive"),"1.5 KB");
});
test("gallery limits and playback rates use viewer units", () => {
	for (const locale of ["ru","ru-RU","en","ko"]) {
		const russian = locale.startsWith("ru");
		const ui=galleryLabels(locale);
		const html=gallery({names:["x"],index:0,prefix:"a"},locale);
		const status=html.match(/note\.textContent=(.*);/)[1];
		for(const n of [24,256]) assert.equal(vm.runInNewContext(status,{ui,item:{error:`${n} MiB`}}),
			russian?`Файл больше ${n} МБ`:locale==="ko"?`${n} MiB 초과`:`Over ${n} MiB`);
		const code=player(1,true,100,false,undefined,locale).match(/const pct=(.*);/)[1];
		assert.equal(vm.runInNewContext(code,{ui,received:10000000,size:20000000,ms:1000}),
			russian?"50% · 80,0 Мбит/с":"50% · 80.0 Mbps");
		assert.equal(vm.runInNewContext(code,{ui,received:1500000,size:3000000,ms:1000}),
			russian?"50% · 12,0 Мбит/с":"50% · 12.0 Mbps");
	}
});
test("screen readers distinguish search results from navigation",()=>{
	const ui=i18n.labels("ru");
	assert.equal(ui.previous,"Предыдущее совпадение");
	assert.equal(ui.next,"Следующее совпадение");
	assert.equal(ui.searchFolders,"Поиск в папке и подпапках");
});
test("Russian covers every label and placeholder", () => {
	assert.equal(i18n.language("ru-RU"),"ru");
	for (const {en,ko,ru} of [i18n.resources,messages.resources]) {
		for (const locale of [ko,ru]) {
			assert.deepEqual(Object.keys(locale).sort(), Object.keys(en).sort());
			for (const key of Object.keys(en)) {
				assert.ok(locale[key].trim());
				assert.equal(locale[key].split("%s").length,en[key].split("%s").length);
			}
		}
	}
	assert.equal(galleryLabels("ru-RU").close,"Закрыть");
	for (const n of [1,2,1000]) assert.equal(i18n.labels("ru").rows.replace("%s",String(n)),`Строк: ${n}`);
	assert.ok(readerHtml({text:"",colors:{},ext:"md",locale:"ru"}).includes('aria-label="Найти"'));
});
test("Russian errors preserve paths and unknown diagnostics", async () => {
	const {errorText} = await import("../client/i18n.ts");
	assert.equal(errorText("No file at /tmp/$&.pdf","ru"),"Файл не найден: /tmp/$&.pdf");
	assert.equal(errorText("ZIP changed. Reload the archive.","ru-RU"),"ZIP-архив изменился. Обновите его.");
	assert.equal(errorText("The answer is larger than 24 MB.","ru"),"Размер ответа превышает 24 МБ.");
	assert.equal(errorText("ECONNRESET","ru"),"ECONNRESET");
	assert.equal(errorText("Not loaded: main.js (timeout)","ru"),"Не удалось загрузить: main.js (timeout)");
	assert.equal(errorText("Not a picture this phone can show: a.png","ru"),"Устройство не может показать изображение: a.png");
	assert.equal(errorText("This form sends to example.org, which this viewer does not open.","ru"),"Форма отправляет данные на example.org. Этот адрес недоступен в просмотрщике.");
});

function galleryLabels(locale) {
	const html = gallery({ names: ["a.jpg"], index: 0, prefix: "album" }, locale);
	const code = html.match(/const ui=([^\n]+);/)?.[1];
	assert.ok(code, "gallery needs per-request labels");
	return vm.runInNewContext(`(${code})`, {navigator:{language:"ko-KR"}});
}
test("Paseo language overrides the browser per request; legacy clients use browser language", () => {
	assert.equal(galleryLabels("en").close, "Close");
	assert.equal(galleryLabels("ko-KR").close, "닫기");
	assert.equal(galleryLabels("fr").close, "Close");
	assert.equal(galleryLabels().close, "닫기");
});
test("reader search follows the client locale", () => {
	const html = readerHtml({text:"sample",ext:"txt",locale:"ko-KR",colors:{}});
	assert.ok(html.includes('aria-label="찾기"'));
});
