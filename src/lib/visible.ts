// Обходим все клетки, которых касается отрезок между центрами.
// При попадании точно в угол проверяем обе боковые клетки, как при поиске пути.
export function visible(cost: Uint8Array, w: number, a: number, b: number, limit: number) {
    const dx = b % w - a % w, dy = Math.floor(b / w) - Math.floor(a / w);
    const sx = Math.sign(dx), sy = Math.sign(dy) * w;
    const open = (i: number) => cost[i] > 0 && cost[i] <= limit;
    let x = 1, y = 1;
    while (open(a)) {
        if (a === b) return true;
        const delta = x * Math.abs(dy) - y * Math.abs(dx);
        if (delta === 0 && (!open(a + sx) || !open(a + sy))) return false;
        if (delta <= 0) { a += sx; x += 2; }
        if (delta >= 0) { a += sy; y += 2; }
    }
    return false;
}
