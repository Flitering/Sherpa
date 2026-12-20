// Рисует иконку приложения из SVG и собирает .ico (16…256) и .png.
// Запуск: npx electron scripts/make-icon.mjs
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "electron", "assets");

// Компас с силуэтом вершины и отметкой маршрута.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1=".2" y1="0" x2=".8" y2="1">
      <stop stop-color="#213d40"/><stop offset="1" stop-color="#0a151e"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2=".45" y2="1">
      <stop stop-color="#fff1ac"/><stop offset="1" stop-color="#ffac43"/>
    </linearGradient>
  </defs>
  <rect x="5" y="5" width="246" height="246" rx="58" fill="url(#bg)" stroke="#557677" stroke-width="5"/>
  <path d="M85 51 A88 88 0 0 0 41 152 M171 51 A88 88 0 0 1 215 152 M72 196 A88 88 0 0 0 184 196" fill="none" stroke="#70c9bd" stroke-width="10" stroke-linecap="round"/>
  <path d="M128 25 211 191 128 150 45 191Z" fill="url(#gold)" stroke="#101f26" stroke-width="6" stroke-linejoin="round"/>
  <path d="M128 32 128 146 204 184Z" fill="#ed862b"/>
  <path d="M128 32 88 113 117 99 138 117 151 96 170 117Z" fill="#fff8d8"/>
  <circle cx="128" cy="187" r="14" fill="#fff5d4"/>
</svg>`;
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

app.whenReady().then(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    // SVG рисуется в canvas нужного размера прямо в странице
    const w = new BrowserWindow({ width: 300, height: 300, show: false });
    await w.loadURL("about:blank");
    const urls = await w.webContents.executeJavaScript(`(async () => {
        const img = new Image();
        img.src = "data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}";
        await img.decode();
        return ${JSON.stringify(SIZES)}.map((s) => {
            const c = document.createElement("canvas");
            c.width = c.height = s;
            const g = c.getContext("2d");
            g.imageSmoothingQuality = "high";
            g.drawImage(img, 0, 0, s, s);
            return c.toDataURL("image/png");
        });
    })()`);
    w.destroy();
    const pngs = urls.map((u) => Buffer.from(u.split(",")[1], "base64"));
    // ICO с PNG внутри (Windows Vista+)
    const header = Buffer.alloc(6 + 16 * pngs.length);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(pngs.length, 4);
    let offset = header.length;
    pngs.forEach((p, i) => {
        const s = SIZES[i];
        const e = 6 + 16 * i;
        header.writeUInt8(s >= 256 ? 0 : s, e);
        header.writeUInt8(s >= 256 ? 0 : s, e + 1);
        header.writeUInt8(0, e + 2);
        header.writeUInt8(0, e + 3);
        header.writeUInt16LE(1, e + 4);
        header.writeUInt16LE(32, e + 6);
        header.writeUInt32LE(p.length, e + 8);
        header.writeUInt32LE(offset, e + 12);
        offset += p.length;
    });
    fs.writeFileSync(path.join(OUT, "icon.ico"), Buffer.concat([header, ...pngs]));
    fs.writeFileSync(path.join(OUT, "icon.png"), pngs[SIZES.indexOf(256)]);
    fs.writeFileSync(path.join(OUT, "icon.svg"), SVG);
    console.log("icons →", OUT);
    app.quit();
});
