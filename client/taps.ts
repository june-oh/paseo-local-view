import { Linking, Platform } from "react-native";
import { registerDefault } from "./link-dispatch";

// Unmarked loopback links (including Default in chat) use the newest host.
export function catchTaps(open: (url: string) => void) {
	if (Platform.OS === "web") return () => {};
	return registerDefault(Linking, open);
}
