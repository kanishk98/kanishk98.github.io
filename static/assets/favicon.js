// Brings the sun in the tab to life. The page links a still PNG; Firefox plays
// an animated GIF favicon by itself, Chromium only shows its first frame, so
// there we decode the GIF and swap the frames in. Safari keeps the still.
const link = document.querySelector('link[rel="icon"]');
const gif = new URL("../favicon.gif", import.meta.url).href;

async function play() {
    const { body } = await fetch(gif);
    const decoder = new ImageDecoder({ data: body, type: "image/gif" });
    await decoder.completed;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const frames = [];
    let total = 0;
    for (let i = 0; i < decoder.tracks.selectedTrack.frameCount; i++) {
        const { image } = await decoder.decode({ frameIndex: i });
        ctx.clearRect(0, 0, 64, 64);
        ctx.drawImage(image, 0, 0);
        total += image.duration / 1000; // microseconds to ms
        frames.push({ end: total, src: canvas.toDataURL() });
        image.close();
    }
    decoder.close();

    // Follow the clock rather than counting frames: the loop carries on across
    // page loads, and stays in step when a background tab's timers are slowed.
    (function tick() {
        const now = Date.now() % total;
        const frame = frames.find((f) => now < f.end);
        if (link.href !== frame.src) link.href = frame.src;
        setTimeout(tick, frame.end - now + 1);
    })();
}

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    if (navigator.userAgent.includes("Firefox/")) {
        link.type = "image/gif";
        link.href = gif;
    } else if (navigator.userAgentData && !navigator.userAgentData.mobile && "ImageDecoder" in window) {
        play().catch(() => {}); // the still icon is a fine fallback
    }
}
