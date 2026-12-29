import { defineTranslations, useTranslation } from "@getpaseo/plugin/client";

const en = {
	links: "Localhost links",
	linkDefault: "Default", linkScreen: "Lobi screen", linkTab: "Workspace tab",
	linkHint: "Choose how to open localhost links in agent replies from this host. The choice is saved on this device.",
	defaultWeb: "Let Paseo open the link as usual.",
	defaultMobile: "Open in Lobi. With multiple hosts, the last one to load Lobi handles the link.",
	screenHint: "Open on the chat’s host. You can switch hosts in Lobi.",
	tabHint: "Open on the chat’s host in this workspace. If the URL is already open, switch to its tab.",
	resetLinks: "Restore default",
	saveError: "Could not save this preference on this device.",
	readerLimit: "Text preview supports files up to 2 MiB.", readerBinary: "This file does not look like UTF-8 text.",
	full: "Full screen", shrink: "Exit full screen",
	title: "Lobi", open: "Open", loading: "Opening the page…", failed: "This page did not open", retry: "Try again",
	back: "Back", close: "Close", reload: "Reload", errors: "Errors on this page", home: "Address or file path", hint: "Type a localhost address or the path of an HTML file, PDF, Office document, picture, audio or video on your computer.",
	slash: "Open a localhost page, HTML file, PDF, Office document, picture, audio or video", slashHint: "address or path",
};
const ko: typeof en = {
	links: "로컬호스트 링크",
	linkDefault: "기본값", linkScreen: "Lobi 화면", linkTab: "작업 공간 탭",
	linkHint: "이 호스트의 에이전트 답변에서 localhost 링크를 여는 방식을 선택하세요. 설정은 이 기기에 저장됩니다.",
	defaultWeb: "Paseo의 기본 방식으로 링크를 엽니다.",
	defaultMobile: "Lobi에서 엽니다. 호스트가 여러 개면 Lobi를 마지막으로 불러온 호스트에서 열립니다.",
	screenHint: "채팅 호스트에서 엽니다. Lobi에서 호스트를 전환할 수 있습니다.",
	tabHint: "이 작업 공간의 탭에서 채팅 호스트로 연결합니다. 같은 주소가 열려 있으면 해당 탭으로 이동합니다.",
	resetLinks: "기본값 복원",
	saveError: "이 기기에 설정을 저장하지 못했습니다.",
	readerLimit: "텍스트 미리보기는 2 MiB까지 지원해요.", readerBinary: "UTF-8 텍스트 파일인지 확인해 주세요.",
	full: "전체 화면", shrink: "전체 화면 닫기",
	title: "Lobi", open: "열기", loading: "페이지를 여는 중…", failed: "페이지를 열지 못했어요", retry: "다시 시도",
	back: "뒤로", close: "닫기", reload: "새로고침", errors: "이 페이지의 오류", home: "주소 또는 파일 경로", hint: "PC의 localhost 주소나 HTML 파일, PDF, 오피스 문서, 이미지, 오디오, 동영상 경로를 적어 주세요.",
	slash: "localhost 페이지, HTML 파일, PDF, 오피스 문서, 이미지, 오디오, 동영상 열기", slashHint: "주소 또는 경로",
};
export { errorText } from "./errors";
const ru: typeof en = {
	links: "Ссылки на localhost",
	linkDefault: "По умолчанию", linkScreen: "Экран Lobi", linkTab: "Вкладка рабочего пространства",
	linkHint: "Выберите, как открывать ссылки на localhost из ответов агента. Настройка действует для этого хоста на этом устройстве.",
	defaultWeb: "Открывать ссылки так, как это обычно делает Paseo.",
	defaultMobile: "Открыть в Lobi. Если подключено несколько хостов, ссылку откроет тот, где Lobi загрузился последним.",
	screenHint: "Открыть на хосте чата. В Lobi можно переключиться на другой хост.",
	tabHint: "Открыть на хосте чата в текущем рабочем пространстве. Если адрес уже открыт, перейти на его вкладку.",
	resetLinks: "Сбросить настройку",
	saveError: "Не удалось сохранить настройку на этом устройстве.",
	readerLimit: "Можно просматривать текстовые файлы размером до 2 МБ.",
	readerBinary: "Похоже, это не текстовый файл в кодировке UTF-8.",
	full: "На весь экран", shrink: "Выйти из полноэкранного режима",
	title: "Lobi", open: "Открыть", loading: "Открытие страницы…", failed: "Не удалось открыть страницу", retry: "Повторить",
	back: "Назад", close: "Закрыть", reload: "Обновить", errors: "Ошибки на странице", home: "Адрес или путь к файлу",
	hint: "Введите адрес на localhost или путь к файлу на компьютере. Поддерживаются HTML, PDF, документы Office, изображения, аудио и видео.",
	slash: "Открыть страницу на localhost, HTML, PDF, документ Office, изображение, аудио или видео", slashHint: "адрес или путь",
};
export const messages = defineTranslations({ resources: { en, ko, ru } });
export const useLabels = () => useTranslation(messages).t;
