export const HTTP_PAGE = /^https?:/i;

export function pageTitle(path: string, title?: string) {
	if (!HTTP_PAGE.test(path)) return path.split(/[\\/]/).pop() || null;
	if (title?.trim()) return title.trim();
	try { return new URL(path).host; } catch { return null; }
}
