import { defineTranslations, useTranslation } from "@getpaseo/plugin/client";

const en = {
	chatPhotos: "Chat photos", gallery: "Group photos in a gallery",
	galleryHint: "On this device, show consecutive images in one row. Turn off to stack them vertically.",
	missing: "File not found", copyPath: "Copy path",
	prevPhoto: "Previous image", nextPhoto: "Next image",
	readFull: "Full view",
	plainText: "Text", wrapCode: "Wrap",
	preview: "Preview", source: "Source",
	copyTable: "Copy table", copyTableImage: "Copy image", copying: "Copying…",
	copy: "Copy", copied: "Copied", copyFailed: "Copy failed",
	readerLimit: "Text preview supports files up to 2 MiB.", readerBinary: "This file does not look like UTF-8 text.",
	full: "Full screen", shrink: "Exit full screen",
	title: "Lobi", open: "Open", loading: "Opening the page…", failed: "This page did not open", retry: "Try again",
	back: "Back", close: "Close", reload: "Reload", errors: "Errors on this page", home: "Address or file path", hint: "Type a localhost address or the path of an HTML file, PDF, Office document, picture, audio or video on your computer.",
	slash: "Open a localhost page, HTML file, PDF, Office document, picture, audio or video", slashHint: "address or path",
};
const ko: typeof en = {
	chatPhotos: "채팅 사진", gallery: "사진을 갤러리로 묶기",
	galleryHint: "이 기기에서 연속된 사진을 한 줄로 보여 줍니다. 끄면 사진이 세로로 나열됩니다.",
	missing: "파일을 찾을 수 없어요", copyPath: "경로 복사",
	prevPhoto: "이전 사진", nextPhoto: "다음 사진",
	readFull: "전체보기",
	plainText: "텍스트", wrapCode: "줄바꿈",
	preview: "미리보기", source: "원문",
	copyTable: "표 복사", copyTableImage: "이미지 복사", copying: "복사 중…",
	copy: "복사", copied: "복사됨", copyFailed: "복사 실패",
	readerLimit: "텍스트 미리보기는 2 MiB까지 지원해요.", readerBinary: "UTF-8 텍스트 파일인지 확인해 주세요.",
	full: "전체 화면", shrink: "전체 화면 해제",
	title: "Lobi", open: "열기", loading: "페이지를 여는 중…", failed: "페이지를 열지 못했어요", retry: "다시 시도",
	back: "뒤로", close: "닫기", reload: "새로고침", errors: "이 페이지의 오류", home: "주소 또는 파일 경로", hint: "PC의 localhost 주소나 HTML 파일, PDF, 오피스 문서, 이미지, 오디오, 동영상 경로를 적어 주세요.",
	slash: "localhost 페이지, HTML 파일, PDF, 오피스 문서, 이미지, 오디오, 동영상 열기", slashHint: "주소 또는 경로",
};
export const messages = defineTranslations({ resources: { en, ko } });
export const useLabels = () => useTranslation(messages).t;
