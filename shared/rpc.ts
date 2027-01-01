import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

// A large answer comes in pieces: `text` holds the first, and `more` names the rest.
const piece = { text: z.string(), more: z.string().nullable() };

export const openPage = defineRpc({
	name: "page.open",
	input: z.object({
		target: z.string().trim().min(1).max(4000),
		chatAlbum: z.object({paths:z.array(z.string().min(1).max(4000)).min(1).max(256),index:z.number().int().min(0).max(255)}).optional(),
		archivePhoto: z.object({path:z.string().max(4000),version:z.string().max(100)}).optional(),
		agentId: z.string().max(200).optional(),
		session: z.string().max(100).optional(),
		// What a form on the page before sends. Its answer is the next page.
		form: z.object({ type: z.string().max(300), body: z.string() }).optional(),
	}),
	output: z.union([z.object({missingPath:z.string()}), z.object({
		session: z.string(), url: z.string(), title: z.string(), photo: z.boolean().optional(), warmPhoto: z.string().optional(), video: z.boolean().optional(), office: z.boolean().optional(), pdf: z.boolean().optional(), ...piece,
		csp: z.object({ resourceDomains: z.array(z.string()), connectDomains: z.array(z.string()) }),
	})]),
});

export const more = defineRpc({ name: "page.more", input: z.object({ more: z.string().max(100) }), output: z.object(piece) });

export const pageFetch = defineRpc({
	name: "page.fetch",
	input: z.object({
		session: z.string().max(100), url: z.string().max(16000), from: z.string().max(16000), method: z.string().max(12),
		headers: z.record(z.string(), z.string()), body: z.string().nullable(), gzip: z.boolean(),
	}),
	output: z.object({ status: z.number(), statusText: z.string(), url: z.string(), headers: z.record(z.string(), z.string()), gzip: z.boolean(), ...piece }),
});

export const live = defineSubscription({
	name: "page.live",
	input: z.object({ session: z.string().max(100), id: z.string().max(100), kind: z.enum(["ws", "sse"]), url: z.string().max(16000), protocols: z.array(z.string().max(200)).max(10) }),
	event: z.object({ type: z.enum(["open", "message", "error", "close"]), name: z.string().optional(), data: z.string().optional(), binary: z.boolean().optional(), code: z.number().optional(), lastId: z.string().optional() }),
});

export const liveSend = defineRpc({
	name: "page.send",
	input: z.object({ session: z.string().max(100), id: z.string().max(100), data: z.string(), binary: z.boolean() }),
	output: z.object({ ok: z.boolean() }),
});

export const videoTiming = defineRpc({
	name: "video.timing",
	input: z.object({
		session: z.string().uuid(),
		stage: z.enum(["no-source","mime","open","append","timeout","media-error","media-open","object-open","object-ready","sample","empty","buffered-wait","seek-paused","seek-empty","seek-buffered","seek-ok","seek-blocked","media-decode","media-format","transport","download","ready"]),
		mode: z.enum(["MMS","MSE","file"]),
		elapsed: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), transferMs: z.number().int().nonnegative(),
	}),
	output: z.boolean(),
});

export const videoPart = defineRpc({
	name: "video.stream",
	input: z.object({ session: z.string().uuid(), index: z.number().int().nonnegative(), stream: z.string().min(1).max(96), original: z.boolean().optional(), start: z.number().nonnegative() }),
	output: z.object({ text: z.string(), eof: z.boolean() }),
});

export const pdfFind=defineRpc({
	name:"pdf.find",
	input:z.object({session:z.string().uuid(),query:z.string().trim().min(1).max(160)}),
	output:z.array(z.number().int().positive())
});
export const galleryImage=defineRpc({
	name:"gallery.image",
	input:z.object({path:z.string().min(1).max(4000)}),
	output:z.object({mime:z.string(),ratio:z.number().positive().optional(),text:z.string(),more:z.string().nullable()})
});
export const markdownAsset=defineRpc({
	name:"markdown.asset",
	input:z.object({document:z.string().max(4000),target:z.string().min(1).max(4000),image:z.boolean()}),
	output:z.object({path:z.string(),mime:z.string().optional(),text:z.string().optional(),more:z.string().nullable().optional()})
});
export const documentInfo=defineRpc({
	name:"document.info",
	input:z.object({path:z.string().min(1).max(4000),agentId:z.string().max(200).optional()}),
	output:z.object({path:z.string(),name:z.string(),size:z.number(),modified:z.number()})
});

export const repairLink = defineRpc({
	name: "file.repair",
	input: z.object({path:z.string().min(1).max(4000),agentId:z.string().min(1).max(200)}),
	output: z.string().nullable(),
});
