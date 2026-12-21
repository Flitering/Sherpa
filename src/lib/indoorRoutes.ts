import { ui } from "./i18n";
import { paintEdits, readEdits } from "./mapEdits";
import L from "leaflet";
import type { GameMap, Vec3 } from "../types";
import { makeCRS } from "./crs";
import { doorDistance, liftDoor, oneWayPassages, PassageGraph, stairs, type Section, type IndoorPath } from "./passages";
import { floorPath, floorIndex, LEVEL_RU } from "./indoor";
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
    if (w <= 0 || h <= 0 || !Number.isFinite(w * h) || w * h > 1000000) throw Error(ui("Некорректный размер этажа"));
    const img = new Image();
    img.src = e.mask ?? styledUrl(e);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const cost = new Uint8Array(w * h);
    // Прозрачные разрывы и контур отделяют комнаты. Тёмная мебель
    // получает штраф: тень сама по себе не доказывает наличие стены.
    for (let i = 0; i < cost.length; i++) {
        const a = pixels[4 * i + 3], green = pixels[4 * i + 1];
        cost[i] = a < 235 || green < 30 ? 0 : green < 65 ? 65 : 10;
    }
    function xy(p: { x: number; z: number }): [number, number] {
        const pt = crs.latLngToPoint(L.latLng(p.z, p.x), e.z);
        return [(pt.x / e.ts - e.x0) * w / e.nx, (pt.y / e.ts - e.y0) * h / e.ny];
    }
    // На уменьшенной схеме тонкая перегородка сливается с полом.
    // Закрываем стену по обе стороны двери, не открывая заблокированные клетки.
    if (map.key === "the-lab") {
        for (let z = -420; z <= -413; z += cellMeters / 2) {
            if (Math.abs(z - liftDoor.z) < liftDoor.halfWidth) continue;
            const [col, row] = xy({ x: liftDoor.x, z });
            if (col >= 0 && col < w && row >= 0 && row < h) cost[Math.floor(row) * w + Math.floor(col)] = 0;
        }
    }
    if (map.key === "icebreaker" && (e.file === "floor-14_bridge" || e.file === "floor-12_officers_deck")) {
        // Одинаковый цвет пола внутри и снаружи рубки. Отделяем её
        // от наружной галереи, чтобы граф не обходил люк через стену.
        const wall = (x: number, z: number) => {
            const [col, row] = xy({x,z}).map(Math.floor);
            if (col >= 0 && col < w && row >= 0 && row < h) cost[row*w+col] = 0;
        };
        if (e.file === "floor-12_officers_deck") {
            // Проход из кают на наружную площадку только в створе дверей.
            for (let x = -14; x <= 14; x += 0.1) {
                if (Math.abs(Math.abs(x) - 6.65) > 0.65) wall(x,23);
            }
        } else {
            for (let x = -23; x <= 23; x += 0.1) {
                wall(x, Math.abs(x) < 5.95 ? 34.8 : 38.8);
                wall(x, 43.8);
            }
            for (let z = 34.6; z <= 39; z += 0.1) {
                wall(-5.95,z);
                wall(5.95,z);
            }
        }
    }
    if (e.box) paintEdits(ctx, cost, e.box, readEdits(e.file, e.box));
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

    private async network(targets: Vec3[]) {
        const d = this.map.display;
        const floor = (p: Vec3) => floorIndex(d, p);
        // На палубе 07 площадка центральной лестницы изолирована от кормы.
        // Даже при совпадении этажей может понадобиться обход через соседний.
        const links = stairs(d.key).filter(([a, b]) => floor(a) !== floor(b));
        const directed = oneWayPassages(d.key);
        const points = [...targets, ...links.flat(), ...directed.flat()];
        const graph = new PassageGraph(targets.length, links, directed);
        const groups = new Map<string, number[]>();
        const edges = new Map<number, Section>();
        points.forEach((p, i) => {
            const id = floorPath(d, p);
            if (!id) return;
            if (!groups.has(id)) groups.set(id, []);
            groups.get(id)!.push(i);
        });
        await Promise.all([...groups].map(async ([id, ids]) => {
            if (ids.length < 2) return;
            const svc = await this.floor(id);
            if (!svc || this.disposed) return;
            const part = await svc.matrix(ids.map(i => points[i]));
            const near = (cell: number, p: Vec3) => {
                const q = svc.grid.toGame(cell);
                return svc.grid.cost[cell] && Math.hypot(p.x - q.x, p.z - q.z) < 0.65;
            };
            ids.forEach((a, i) => {
                for (let j = i + 1; j < ids.length; j++) {
                    const b = ids[j], k = i * ids.length + j;
                    const cells = part.paths[k];
                    if (!cells?.length || !near(cells[0], points[a]) || !near(cells[cells.length - 1], points[b])) continue;
                    graph.connect(a, b, part.dist[k], part.len[k]);
                    edges.set(a * graph.size + b, { floor: floor(points[a]), length: part.len[k], points: svc.cellsToPoints(cells) });
                }
            });
        }));
        graph.solve();

        function path(start: number, end: number): IndoorPath | null {
            const nodes = graph.route(start, end);
            if (!nodes) return null;
            const sections: Section[] = [];
            for (let i = 1; i < nodes.length; i++) {
                const a = nodes[i - 1], b = nodes[i];
                const edge = edges.get(Math.min(a, b) * graph.size + Math.max(a, b));
                if (edge) {
                    const line = a < b ? edge.points : [...edge.points].reverse();
                    const prev = sections[sections.length - 1];
                    if (prev && !prev.stair && prev.floor === edge.floor) {
                        prev.points = prev.points.concat(line.slice(1));
                        prev.length += edge.length;
                    } else sections.push({ ...edge, points: line });
                } else {
                    const prev = sections[sections.length - 1];
                    if (!prev) return null;
                    const name = d.layers[floor(points[b])]?.name ?? (d.key === "icebreaker" ? "Infirmary" : "1 этаж");
                    if (d.key === "icebreaker" && a >= targets.length + 2 * links.length) {
                        const hatch = floor(points[a]) !== floor(points[b]);
                        prev.transition = hatch ? "Люк" : "Дверь";
                        prev.stair = hatch ? ui("▼ Отогрей люк и спрыгни в рубку") : ui("Выйди через боковую дверь");
                        continue;
                    }
                    if (d.key === "icebreaker" && Math.max(points[a].y, points[b].y) >= 39) prev.transition = "Трап";
                    prev.stair = (points[b].y > points[a].y ? "▲ " : "▼ ") + ui(LEVEL_RU[name] ?? name);
                }
            }
            if (d.key === "the-lab") {
                for (const section of sections) section.door = doorDistance(section.points);
            }
            return { sections, points: sections[0].points, length: graph.len[start * graph.size + end] };
        }
        return { graph, path };
    }

    async path(a: Vec3, b: Vec3) {
        return (await this.network([a, b])).path(0, 1);
    }

    async legs(pairs: [Vec3, Vec3][]) {
        if (!pairs.length) return [];
        const points = [...new Set(pairs.flat())];
        const { path } = await this.network(points);
        return Promise.all(pairs.map(([a, b]) =>
            a === b ? this.path(a, b) : path(points.indexOf(a), points.indexOf(b))));
    }

    async matrix(points: Vec3[]): Promise<MatrixResult> {
        const { graph } = await this.network(points);
        const n = points.length;
        const crop = (m: Float64Array) => {
            const out = new Float64Array(n * n);
            for (let i = 0; i < n; i++) out.set(m.subarray(i * graph.size, i * graph.size + n), i * n);
            return out;
        };
        return { dist: crop(graph.dist), len: crop(graph.len), paths: new Array(n * n).fill(null) };
    }

    dispose() {
        this.disposed = true;
        for (const floor of this.floors.values()) void floor.then(svc => svc?.dispose());
        this.floors.clear();
    }
}
