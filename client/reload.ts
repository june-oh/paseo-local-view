import { FILE_HOST } from "../shared/links";

export const isFile = (address: string) => address.startsWith("http://" + FILE_HOST + "/");

// Reopen the original file without depending on its old session. Keep an
// in-page navigation intact unless the session already failed.
export function reopens(address: string, opened: string | undefined, failed: boolean) {
	return !!opened && isFile(address) && (address === opened ||
		(failed && address.split("#")[0] === opened.split("#")[0]));
}
