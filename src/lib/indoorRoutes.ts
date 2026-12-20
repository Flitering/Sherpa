import L from "leaflet";
import type { GameMap, Vec3 } from "../types";
import { makeCRS } from "./crs";
import { floorPath } from "./indoor";
import { classifyHazards } from "./hazards";
import { paintHazards, PathService, type MatrixResult, type NavGrid } from "./navgrid";
import { styledUrl, type StyledEntry } from "./styledMaps";

// Тайлы в индексе заданы в пикселях проекции. Шаг сетки должен быть
// одинаковым в метрах по обеим осям даже при разных масштабах Ледокола.
export async function indoorGrid(map: GameMap, e: StyledEntry): Promise<NavGrid> {
    const d = map.display, crs = makeCRS(d);
    const [sx, , sy] = d.transform ?? [1, 0, 1, 0];
    const cellMeters = 0.32;
    const w = Math.ceil(e.nx * e.ts / (2 ** e.z * sx * cellMeters));
    const h = Math.ceil(e.ny * e.ts / (2 ** e.z * sy * cellMeters));
    if (w <= 0 || h <= 0 || !Number.isFinite(w * h) || w * h > 1000000) throw Error("Некорректный размер этажа");
    const img = new Image();
    img.src = styledUrl(e);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const cost = new Uint8Array(w * h);
    // Прозрачные разрывы и контур отделяют комнаты. Тёмная мебель
    // получает штраф: тень сама по себе не доказывает наличие стены.
    for (let i = 0; i < cost.length; i++) {
        const a = pixels[4 * i + 3], green = pixels[4 * i + 1];
        cost[i] = a < 205 || green < 30 ? 0 : green < 65 ? 65 : 10;
    }
    function xy(p: { x: number; z: number }): [number, number] {
        const pt = crs.latLngToPoint(L.latLng(p.z, p.x), e.z);
        return [(pt.x / e.ts - e.x0) * w / e.nx, (pt.y / e.ts - e.y0) * h / e.ny];
    }
    paintHazards(cost, w, h, map, xy, await classifyHazards(map, null));
    return {
        mapKey: map.key, w, h, cellMeters, cost,
        toCell(p) {
            const [x, y] = xy(p);
            return Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x)));
        },
        toGame(i) {
            const x = e.x0 + (i % w + 0.5) * e.nx / w;
            const y = e.y0 + (Math.floor(i / w) + 0.5) * e.ny / h;
            const p = crs.pointToLatLng(L.point(x * e.ts, y * e.ts), e.z);
            return { x: p.lng, z: p.lat };
        },
    };
}

// Сетки разных этажей не соединяем без координат проходов между ними.
export class IndoorRoutes {
    private floors = new Map<string, Promise<PathService | null>>();
    private disposed = false;
    constructor(private map: GameMap, private index: Record<string, StyledEntry>) {}

    private floor(id: string) {
        if (!this.floors.has(id)) {
            const entry = this.index[id];
            const result = entry ? indoorGrid(this.map, entry)
                .then(grid => this.disposed ? null : new PathService(grid))
                .catch(() => null) : Promise.resolve(null);
            this.floors.set(id, result);
        }
        return this.floors.get(id)!;
    }

    async path(a: Vec3, b: Vec3) {
        const id = floorPath(this.map.display, a);
        if (!id || id !== floorPath(this.map.display, b)) return null;
        const svc = await this.floor(id);
        if (!svc) return null;
        const route = await svc.path(a, b);
        if (!route || route.points.length < 2) return null;
        const near = ([x, z]: [number, number], p: Vec3) => Math.hypot(p.x - x, p.z - z) < 2;
        // Не притягивать цель к удалённому коридору за стеной.
        if (!near(route.points[0], a) || !near(route.points[route.points.length - 1], b)) return null;
        return route;
    }

    async legs(pairs: [Vec3, Vec3][]) {
        return Promise.all(pairs.map(([a, b]) => this.path(a, b)));
    }

    async matrix(points: Vec3[]): Promise<MatrixResult> {
        const n = points.length;
        const dist = new Float64Array(n * n).fill(Infinity);
        const len = new Float64Array(n * n).fill(Infinity);
        const groups = new Map<string, number[]>();
        points.forEach((p, i) => {
            dist[i * n + i] = len[i * n + i] = 0;
            const id = floorPath(this.map.display, p);
            if (!id) return;
            if (!groups.has(id)) groups.set(id, []);
            groups.get(id)!.push(i);
        });
        for (const [id, indices] of groups) {
            if (indices.length < 2) continue;
            const svc = await this.floor(id);
            if (!svc) continue;
            const part = await svc.matrix(indices.map(i => points[i]));
            indices.forEach((a, i) => indices.forEach((b, j) => {
                dist[a * n + b] = part.dist[i * indices.length + j];
                len[a * n + b] = part.len[i * indices.length + j];
            }));
        }
        // Точные линии строятся отдельно для выбранного порядка целей.
        return { dist, len, paths: new Array(n * n).fill(null) };
    }

    dispose() {
        this.disposed = true;
        for (const floor of this.floors.values()) void floor.then(svc => svc?.dispose());
        this.floors.clear();
    }
}
