// Screen coordinates, in points and points/ms. Never take a horizontal seek
// away from the player controls when dragging the video surface.
export function dragIntent(x: number, y: number, dx: number, dy: number, width: number, height: number, audio = false, video: "full" | "normal" | null = null) {
	if (height <= 0 || width <= 0 || y >= height - 92) return "ignore";
	// Audio controls are centered below the filename, away from the bottom edge.
	if (audio && y >= height * .46 && y <= height * .72) return "ignore";
	if (y < (width > height ? 98 : 155) && (x < 92 || x > width - 92)) return "ignore";
	if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return "wait";
	if(video && !audio && Math.abs(dx)>Math.abs(dy)*1.25){
		if(x<24 || x>width-24 || y<95)return "ignore";
		return "seek";
	}
	if(Math.abs(dy)<=Math.abs(dx)*1.15)return "ignore";
	if(dy<0)return video==="normal" && !audio?"expand":"ignore";
	return "pull";
}

export function shouldDismiss(distance: number, speed: number, height: number) {
	return (distance >= Math.min(205, height * .24) && speed > -.26) || (distance > 26 && speed > .58);
}

export function mediaRelease(distance:number,speed:number,height:number,fullVideo:boolean){
	const threshold=Math.min(205,height*.24);
	if(height<=0||speed<=-.26||distance<=26||distance+Math.max(0,speed)*180<threshold)return "return";
	return fullVideo?"shrink":"close";
}

export function expandRelease(deltaY:number,velocity:number,height:number){
	return height>0 && velocity<.26 && deltaY < -20 &&
		-deltaY+Math.max(0,-velocity)*160>=Math.min(82,height*.15);
}
