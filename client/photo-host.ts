import { IMAGE } from "../shared/links";

type Open = (path: string, album: { paths: string[]; index: number }) => void;

// Optional integration for local image cards. Register only while the
// matching chat is mounted. No directory enumeration or URL handling.
export function registerPhotoHost(agent: string, show: Open) {
    const key = Symbol.for("june-oh.lobi.open-photo.v1:" + agent);
    const shared = globalThis as Record<symbol, unknown>;
    const open = (paths: unknown, index: number) => {
        if (!Array.isArray(paths) || !Number.isInteger(index) || index < 0 || index >= paths.length
            || paths.length > 256 || !paths.every(path => typeof path === "string" && path.length <= 4000
                && IMAGE.test(path) && !/^(?![a-z]:[\\/])[a-z][a-z\d+.-]*:|^[\\/]{2}|^\$|[\x00-\x1f]/i.test(path))) return false;
        show(paths[index], {paths: paths.slice(), index});
        return true;
    };
    shared[key] = open;
    return () => { if (shared[key] === open) delete shared[key]; };
}
