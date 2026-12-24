#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 60;

function parseArgs(argv) {
  const args = {
    mode: "contact",
    port: 50010,
    preset: "",
    output: `/home/bca/Videos/berachah_contact_${Date.now()}.webm`,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--mode" && argv[i + 1]) args.mode = argv[++i];
    else if (argv[i] === "--port" && argv[i + 1]) args.port = Number(argv[++i]);
    else if (argv[i] === "--preset" && argv[i + 1]) args.preset = argv[++i];
    else if (argv[i] === "--output" && argv[i + 1]) args.output = argv[++i];
  }
  return args;
}

async function connectCdp(port) {
  const deadline = Date.now() + 15000;
  let page = null;
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      page = targets.find((t) => t.type === "page");
      if (page) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!page) throw new Error("Failed to connect to headless Chrome CDP page");

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
      else res(msg.result);
    }
  };

  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });

  return { ws, send };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const stateRes = await fetch(`http://127.0.0.1:${args.port}/api/broadcast/state`);
  if (!stateRes.ok) {
    throw new Error(`Studio server not reachable at http://127.0.0.1:${args.port}`);
  }
  const snapshot = await stateRes.json();

  let durationSec = 15;
  if (args.mode === "contact") {
    const c = snapshot.state.contact;
    durationSec = (c.inDurationMs + c.holdDurationMs + c.outDurationMs) / 1000 + 0.5;
  } else if (args.mode === "lower-third") {
    const hold = snapshot.state.lowerThird.autoHideSec || 7;
    durationSec = 1.15 + hold + 0.85 + 0.4;
  }
  const totalFrames = Math.ceil(durationSec * FPS);

  const cdpPort = 9240 + Math.floor(Math.random() * 500);
  const presetQuery = args.preset ? `&preset=${encodeURIComponent(args.preset)}` : "";
  const url = `http://127.0.0.1:${args.port}/overlay?render=1&kind=${encodeURIComponent(args.mode)}${presetQuery}`;

  const chromeProc = spawn(
    "google-chrome",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      `--remote-debugging-port=${cdpPort}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      url,
    ],
    { stdio: "ignore" }
  );

  let cdp = null;
  try {
    cdp = await connectCdp(cdpPort);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send("Emulation.setDefaultBackgroundColorOverride", {
      color: { r: 0, g: 0, b: 0, a: 0 },
    });

    for (let i = 0; i < 100; i++) {
      const check = await cdp.send("Runtime.evaluate", {
        expression: `Boolean(window.__renderReady) && document.fonts.status === 'loaded'`,
        returnByValue: true,
      });
      if (check.result?.value) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    fs.mkdirSync(path.dirname(path.resolve(args.output)), { recursive: true });
    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-r",
        String(FPS),
        "-i",
        "-",
        "-c:v",
        "libvpx-vp9",
        "-pix_fmt",
        "yuva420p",
        "-auto-alt-ref",
        "0",
        "-g",
        String(FPS * 2),
        "-keyint_min",
        String(FPS * 2),
        "-crf",
        "16",
        "-b:v",
        "0",
        "-deadline",
        "good",
        "-cpu-used",
        "2",
        "-row-mt",
        "1",
        "-an",
        args.output,
      ],
      { stdio: ["pipe", "ignore", "pipe"] }
    );

    let ffmpegErr = "";
    ffmpeg.stderr.on("data", (chunk) => {
      ffmpegErr += chunk.toString();
    });

    for (let f = 0; f < totalFrames; f++) {
      const t = f / FPS;
      await cdp.send("Runtime.evaluate", {
        expression: `window.__seekTo(${t}); true;`,
        returnByValue: true,
      });
      await cdp.send("Runtime.evaluate", {
        expression: `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`,
        awaitPromise: true,
      });
      const shot = await cdp.send("Page.captureScreenshot", {
        format: "png",
        optimizeForSpeed: true,
      });
      const buf = Buffer.from(shot.data, "base64");
      if (!ffmpeg.stdin.write(buf)) {
        await new Promise((r) => ffmpeg.stdin.once("drain", r));
      }
    }

    ffmpeg.stdin.end();
    const code = await new Promise((r) => ffmpeg.on("close", r));
    if (code !== 0) {
      throw new Error(`ffmpeg failed (${code}): ${ffmpegErr.slice(-500)}`);
    }
    console.log(`Rendered WebM alpha overlay: ${args.output}`);
  } finally {
    cdp?.ws?.close();
    chromeProc.kill("SIGKILL");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
