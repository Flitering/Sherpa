// Геометрия одинакова для Leaflet, SVG-радара и поворачиваемой мини-карты.
export const exitFrame = "M-7 -10H7Q10 -10 10 -7V7Q10 10 7 10H-7Q-10 10 -10 7V-7Q-10 -10 -7 -10Z";
export const exitGlyph = "M-1 -6H-6V6H-1M-2 0H6M3 -3L6 0 3 3";
export const exitInk = "#b4ed93";
export const exitBackground = "#102019";

export const exitSvg = `<svg viewBox="-12 -12 24 24" width="100%" height="100%" aria-hidden="true">
    <path d="${exitFrame}" fill="${exitBackground}" stroke="${exitInk}" stroke-width="1.3"/>
    <path d="${exitGlyph}" fill="none" stroke="${exitInk}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
</svg>`;

const frame = new Path2D(exitFrame);
const glyph = new Path2D(exitGlyph);

export function drawExit(ctx: CanvasRenderingContext2D, scale: number) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.strokeStyle = exitInk;
    ctx.fillStyle = exitBackground;
    ctx.lineWidth = 1.3;
    ctx.fill(frame);
    ctx.stroke(frame);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = 2;
    ctx.stroke(glyph);
    ctx.restore();
}
