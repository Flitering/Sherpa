import { ui } from "./i18n.ts";
export type Box = [number, number, number, number];
export type Kind = "wall" | "door" | "floor" | "void";
export type Edit = { kind: Kind; x1: number; y1: number; x2: number; y2: number; width: number };
export const colors = { wall: "#1a2632", door: "#91ffe3", floor: "#70777f", void: "#0b1418" };
export const line = (kind: Kind) => kind === "wall" || kind === "door";
export const limit = 500;
export const prefix = "sherpa:floor:v1:";

export function valid(e: Edit, [x, y, w, h]: Box) {
    return !!e && typeof e.kind === "string" && Object.hasOwn(colors, e.kind)
        && [e.x1, e.x2].every(v => Number.isFinite(v) && v >= x && v <= x + w)
        && [e.y1, e.y2].every(v => Number.isFinite(v) && v >= y && v <= y + h)
        && Number.isInteger(e.width) && e.width >= 8 && e.width <= 50
        && (line(e.kind) ? Math.hypot(e.x1-e.x2, e.y1-e.y2) >= 2
            : Math.min(Math.abs(e.x1-e.x2), Math.abs(e.y1-e.y2)) >= 2);
}

export function pack(file: string, edits: Edit[]) {
    return JSON.stringify({ version: 1, file, edits });
}

export function unpack(raw: string, file: string, box: Box): Edit[] {
    const data = JSON.parse(raw);
    if (data?.version !== 1 || data.file !== file) throw Error(ui("Выберите файл правок для этого этажа"));
    if (!Array.isArray(data.edits) || data.edits.length > limit || !data.edits.every((e: Edit) => valid(e, box)))
        throw Error(ui("Некорректная геометрия или слишком много правок"));
    return data.edits.map(({ kind, x1, y1, x2, y2, width }: Edit) => ({ kind, x1, y1, x2, y2, width }));
}

export function readEdits(file: string, box: Box) {
    try {
        const raw = localStorage.getItem(prefix + file);
        if (raw) return unpack(raw, file, box);
    } catch { /* Повреждённая локальная копия не должна блокировать карту. */ }
    return [];
}

export function renderPlan(plan: string, edits: Edit[]) {
    if (!edits.length) return plan;
    const shapes = edits.map(({kind, x1, y1, x2, y2, width}) => line(kind)
        ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${colors[kind]}" stroke-width="${width}" stroke-linecap="square"/>`
        : `<rect x="${Math.min(x1,x2)}" y="${Math.min(y1,y2)}" width="${Math.abs(x2-x1)}" height="${Math.abs(y2-y1)}" fill="${colors[kind]}"/>`
    ).join("");
    return plan.replace(encodeURIComponent("</svg>"), encodeURIComponent(shapes + "</svg>"));
}

// Рисуем в разрешении навигатора после штатных перегородок и до опасных зон.
export function paintEdits(ctx: CanvasRenderingContext2D, cost: Uint8Array, [x,y,w,h]: Box, edits: Edit[]) {
    if (!edits.length) return;
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.scale(width/w, height/h);
    ctx.translate(-x, -y);
    ctx.lineCap = "square";
    for (const e of edits) {
        ctx.fillStyle = ctx.strokeStyle = e.kind === "door" || e.kind === "floor" ? "white" : "black";
        if (line(e.kind)) {
            ctx.lineWidth = e.width;
            ctx.beginPath();
            ctx.moveTo(e.x1, e.y1);
            ctx.lineTo(e.x2, e.y2);
            ctx.stroke();
        } else ctx.fillRect(e.x1, e.y1, e.x2-e.x1, e.y2-e.y1);
    }
    ctx.restore();
    const pixels = ctx.getImageData(0,0,width,height).data;
    for (let i=0; i<cost.length; i++) {
        if (pixels[4*i+3] >= 128) cost[i] = pixels[4*i] >= 128 ? 10 : 0;
    }
}
