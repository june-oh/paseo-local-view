import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
const options = { encoding: "buffer", timeout: 18000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 } as const;
let active = 0;

// Decode the primary HEIF image (including grid tiles) or first TIFF page.
// No metadata or original file path is embedded in the result.
const render = `
import sys, warnings
from PIL import Image, ImageOps
heif = sys.argv[2] == "heif"
preview = sys.argv[2] == "preview"
if heif:
    import pillow_heif
    pillow_heif.register_heif_opener()
Image.MAX_IMAGE_PIXELS = 80000000
warnings.simplefilter("error", Image.DecompressionBombWarning)
with Image.open(sys.argv[1], formats=["PNG","GIF","JPEG","WEBP"] if preview else ["HEIF" if heif else "TIFF"]) as im:
    im.thumbnail((1200,1200) if preview else (3072,3072), Image.Resampling.LANCZOS)
    frame = ImageOps.exif_transpose(im)
    if "A" in frame.getbands():
        frame = frame.convert("RGBA")
        frame.info.clear()
        frame.save(sys.stdout.buffer, "PNG")
    else:
        frame = frame.convert("RGB")
        frame.info.clear()
        frame.save(sys.stdout.buffer, "JPEG", quality=92)
`;

export async function imagePreview(file: string, bytes: number) {
	if (bytes > 256 * 1024 * 1024) throw Error("256 MiB");
	if (active >= 3) throw Error("Image decoder busy. Try again.");
	active++;
	const preview = /\.(png|gif|jpe?g|webp)$/i.test(file);
	const heif = /\.hei[cf]$/i.test(file);
	try {
		// -P keeps the working directory out of the module search path.
		const { stdout } = await execute(process.platform === "win32" ? "python" : "python3",
			["-E", "-P", "-c", render, file, preview ? "preview" : heif ? "heif" : "tiff"], options);
		return { type: stdout[0] === 137 ? "image/png" : "image/jpeg", data: stdout };
	} catch {
		if(preview)throw Error("Cannot generate thumbnail");
		try {
			const { stdout } = await execute("ffmpeg", ["-nostdin", "-v", "error", "-protocol_whitelist", "file",
				"-threads", "2", "-max_pixels", "80000000", "-f", heif ? "mov" : "tiff_pipe", "-i", file,
				"-map", "0:v:0", "-frames:v", "1", "-vf", "scale=w='min(iw,3072)':h='min(ih,3072)':force_original_aspect_ratio=decrease",
				"-map_metadata", "-1", "-c:v", "mjpeg", "-q:v", "2", "-f", "image2pipe", "pipe:1"], options);
			if (stdout[0] !== 255 || stdout[1] !== 216) throw Error("Invalid preview");
			return { type: "image/jpeg", data: stdout };
		} catch {
			throw Error("Cannot preview this image. Check the file or install Pillow and pillow-heif on the host.");
		}
	} finally { active--; }
}
