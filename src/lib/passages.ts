import type { MapDisplay, Vec3 } from "../types";

type Stair = [Vec3, Vec3];
export type Section = {
    floor: number;
    points: [number, number][];
    length: number;
    stair?: string;
    transition?: "Люк" | "Дверь" | "Трап";
    door?: number;
};
export type IndoorPath = { points: Section["points"]; sections: Section[]; length: number };

// Старый transform Ледокола помещает спавн и вертолёт за пределами тайлов.
// Привязка по симметричным дверям кают (x = ±7.67) и оси судна.
// Применять только к этой версии исходных данных, включая старые локальные копии.
export function calibrateDecks(d: MapDisplay) {
    if (d.key !== "icebreaker" || d.transform?.join() !== "2,125,3.5,91" || d.coordinateRotation !== 180) return;
    d.transform = [1.45, 128, 1.45, 128];
    d.bounds = [[24, -89], [-24, 89]];
    // Зона эвакуации выступает выше диапазона палубы 07.
    const helipad = d.layers.find(l => l.name === "Helipad");
    helipad?.extents?.push({ height: [22.1, 24.1], bounds: [[[-16, -78], [16, -52]]] });
}

// Площадки по планам tarkov.dev, в игровых метрах. Высота выбирает слой.
// Не соединяем палубы только по близости высот или совпадению проекций.
export function stairs(key: string): Stair[] {
    if (key === "the-lab") {
        const lift = (y: number) => ({ x: -112.6, y, z: -416.6 });
        const links: Stair[] = [[lift(-4), lift(0)], [lift(0), lift(5.5)]];
        for (const z of [-350.6, -335, -382.8, -304.2]) {
            links.push([{ x: -179.8, y: 0, z }, { x: -191, y: 5.5, z }]);
            links.push([{ x: -160, y: 0, z }, { x: -149, y: 5.5, z }]);
        }
        // Боковые лестницы у парковки и западного коридора.
        links.push(
            [{x:-251,y:0,z:-381}, {x:-255,y:5.5,z:-376}],
            [{x:-211,y:0,z:-381}, {x:-207,y:5.5,z:-376}],
            [{x:-188,y:0,z:-413}, {x:-183,y:5.5,z:-415}],
            [{x:-153,y:0,z:-413}, {x:-158,y:5.5,z:-415}],
            [{x:-248,y:-4,z:-302}, {x:-252,y:0,z:-305.5}],
            [{x:-252,y:0,z:-305.5}, {x:-249,y:5.5,z:-306}],
        );
        // Площадка медблока находится со стороны коридора.
        const medical = (y: number) => ({x:-121.5, y, z:-335.8});
        links.push([medical(-4),medical(0)], [medical(0),medical(5.5)]);
        return links;
    }
    if (key === "icebreaker") {
        // Центральная лестница 05–12. Следующий пролёт на плане закрыт.
        const decks = [17, 19.2, 20.5, 24, 26.5, 29.7, 33, 36];
        const links: Stair[] = decks.slice(1).map((y, i) => [
            { x: 4.55, y: decks[i], z: 40.6 },
            { x: -1.86, y, z: 40.6 },
        ]);
        // Нижние палубы. Координаты площадок, а не центров шахт.
        links.push(
            [{x:-1.6,y:2,z:-19.5}, {x:1,y:4.5,z:-20.4}],
            [{x:1,y:4.5,z:-22}, {x:-1,y:7,z:-22}],
            [{x:-1,y:7,z:-22}, {x:1,y:10,z:-22}],
            [{x:0,y:10,z:-23.6}, {x:-2.6,y:13,z:-23.6}],
            [{x:-2.6,y:13,z:-23.6}, {x:1,y:17,z:-22}],
            [{x:1,y:17,z:-22}, {x:-1.5,y:19.2,z:-22.3}],
        );
        for (const x of [7.2, -7.8]) {
            for (const z of [-15.7, -1]) {
                links.push([{x,y:4.5,z:z+1.3}, {x,y:7,z:z-1.3}]);
            }
        }
        for (const x of [9.5,-9.6]) {
            links.push([{x,y:7,z:-8}, {x,y:10,z:-6}]);
        }
        // Бортовые трапы у кормы ведут к вертолётной площадке.
        for (const x of [9, -9]) {
            links.push([{ x, y: 19.2, z: -24.1 }, { x, y: 20.5, z: -26.8 }]);
        }
        // Наружные трапы по планам 12–15. На 13-й палубе закрыт
        // центральный пролёт, но открыт обход по внешней галерее.
        for (const side of [1, -1]) {
            links.push(
                [{x:side*8.6, y:36, z:19.5}, {x:side*8.6, y:39, z:24}],
                [{x:side*9.25, y:39, z:32.7}, {x:side*9.25, y:42, z:36.7}],
            );
        }
        links.push([{x:6.95, y:42, z:36.8}, {x:4.6, y:45, z:32.2}]);
        return links;
    }
    return [];
}

// С крыши прыгаем внутрь после отогрева люка. Обратно выходим
// через дверь на наружную площадку, даже если код входа неизвестен.
export function oneWayPassages(key: string): Stair[] {
    return key === "icebreaker" ? [
        [{x:-1.55, y:45, z:36}, {x:-1.55, y:42, z:36.8}],
        [{x:7.55, y:42, z:39.6}, {x:7.55, y:42, z:38}],
    ] : [];
}

// Только площадки могут быть промежуточными вершинами. Цели рейда
// остаются независимыми, даже если одна из них лежит за стеной.
export class PassageGraph {
    readonly size: number;
    readonly dist: Float64Array;
    readonly len: Float64Array;
    private next: Int32Array;

    private readonly count: number;

    constructor(count: number, links: Stair[], oneWay: Stair[] = []) {
        this.count = count;
        const n = this.size = count + (links.length + oneWay.length) * 2;
        this.dist = new Float64Array(n * n).fill(Infinity);
        this.len = new Float64Array(n * n).fill(Infinity);
        this.next = new Int32Array(n * n).fill(-1);
        for (let i = 0; i < n; i++) this.connect(i, i, 0, 0);
        [...links, ...oneWay].forEach(([a, b], i) => {
            const m = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
            this.connect(count + 2 * i, count + 2 * i + 1, m * 2, m, i < links.length);
        });
    }

    connect(a: number, b: number, cost: number, meters: number, reverse = true) {
        const ab = a * this.size + b, ba = b * this.size + a;
        this.dist[ab] = cost;
        this.len[ab] = meters;
        this.next[ab] = b;
        if (reverse) {
            this.dist[ba] = cost;
            this.len[ba] = meters;
            this.next[ba] = a;
        }
    }

    solve() {
        const { size: n, dist, len, next } = this;
        for (let k = this.count; k < n; k++) {
            for (let a = 0; a < n; a++) {
                const ak = a * n + k;
                if (!Number.isFinite(dist[ak])) continue;
                for (let b = 0; b < n; b++) {
                    const ab = a * n + b, kb = k * n + b;
                    if (dist[ak] + dist[kb] >= dist[ab]) continue;
                    dist[ab] = dist[ak] + dist[kb];
                    len[ab] = len[ak] + len[kb];
                    next[ab] = next[ak];
                }
            }
        }
    }

    route(a: number, b: number) {
        const path = [a];
        while (a !== b) {
            a = this.next[a * this.size + b];
            if (a < 0 || path.length >= this.size) return null;
            path.push(a);
        }
        return path;
    }
}

// Проём лестничной клетки у лифтов повторяется на всех трёх планах.
export const liftDoor = { x: -113.6, z: -416.6, halfWidth: 0.5 };

export function doorDistance(line: Section["points"]) {
    let meters = 0;
    for (let i = 1; i < line.length; i++) {
        const [x, z] = line[i - 1], [u, v] = line[i];
        const length = Math.hypot(u - x, v - z);
        const t = (liftDoor.x - x) / (u - x);
        if (t >= 0 && t <= 1 && Math.abs(z + t * (v - z) - liftDoor.z) <= liftDoor.halfWidth) {
            return meters + t * length;
        }
        meters += length;
    }
}
