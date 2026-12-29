import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useMemo } from "react";
import { linksFor, modes } from "./link-routing";
import { useLabels } from "./i18n";

const names = { default: "linkDefault", screen: "linkScreen", tab: "linkTab" } as const;
const hints = {
	default: Platform.OS === "web" ? "defaultWeb" : "defaultMobile",
	screen: "screenHint",
	tab: "tabHint",
} as const;

export function LinkSettings({ theme, layout, host }: PluginSurfaceProps) {
	const t = useLabels();
	const settings = useSettings(useMemo(() => linksFor(host.id), [host.id]));
	const { colors, fontSize } = theme;
	const text = { color: colors.foreground, fontSize: fontSize?.base ?? 14 };
	const hint = { color: colors.foregroundMuted, fontSize: fontSize?.sm ?? 13 };
	return <ScrollView style={{backgroundColor:colors.surface0}}
		contentContainerStyle={{padding:layout.compact ? 16 : 24, gap:16}}>
		<Text style={{...text, fontSize:fontSize?.lg ?? 16, fontWeight:"600"}}>{t("links")} · {host.label}</Text>
		<Text style={text}>{t("linkHint")}</Text>
		{settings.status === "ready" &&
			<View accessibilityRole="radiogroup" accessibilityLabel={t("links")} style={{gap:8}}>
				{modes.map(mode => {
					const selected = settings.values.mode === mode;
					return <Pressable key={mode} accessibilityRole="radio" accessibilityState={{checked:selected}}
						accessibilityLabel={t(names[mode])} accessibilityHint={t(hints[mode])}
						disabled={settings.saving}
						style={{padding:12, gap:4, borderRadius:8, backgroundColor:colors.surface1}}
						onPress={() => { if (!selected) void settings.save({mode}, settings.revision); }}>
						<Text style={{...text,fontWeight:"600"}}>{selected ? "● " : "○ "}{t(names[mode])}</Text>
						<Text style={hint}>{t(hints[mode])}</Text>
					</Pressable>;
				})}
			</View>}
		{settings.status === "loading" && <Text style={text}>…</Text>}
		{(settings.status === "invalid" || settings.status === "error") &&
			<Text accessibilityRole="alert" style={text}>{settings.error}</Text>}
		{!!settings.saveError && <Text accessibilityRole="alert" style={text}>{t("saveError")} {settings.saveError}</Text>}
		{(settings.saveError || settings.status === "error") &&
			<Pressable accessibilityRole="button" disabled={settings.saving} onPress={() => void settings.reload()}><Text style={text}>{t("reload")}</Text></Pressable>}
		{settings.status === "invalid" &&
			<Pressable accessibilityRole="button" disabled={settings.saving} onPress={() => void settings.reset()}><Text style={text}>{t("resetLinks")}</Text></Pressable>}
	</ScrollView>;
}
