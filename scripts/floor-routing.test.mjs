// node --experimental-strip-types --test scripts/floor-routing.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { calibrateDecks, PassageGraph, stairs, oneWayPassages, doorDistance } from "../src/lib/passages.ts";
import { visible } from "../src/lib/visible.ts";

test("Замкнутая стена, дверь и запрет срезать угол", () => {
    const grid = Uint8Array.from([
        10, 0, 10,
        10, 0, 10,
        10, 0, 10,
    ]);
    assert.equal(visible(grid, 3, 3, 5, 10), false);
    grid[4] = 10;
    assert.equal(visible(grid, 3, 3, 5, 10), true);
    assert.equal(visible(grid, 3, 0, 4, 10), false);
    assert.equal(visible(grid, 3, 4, 0, 10), false);
    assert.equal(visible(grid, 3, 0, 5, 10), false);
    assert.equal(visible(grid, 3, 5, 0, 10), false);
});

test("Дверь у лифтов с обеих сторон, соседняя стена не считается дверью", () => {
    const line = [[-116, -416.6], [-112, -416.6]];
    assert.ok(Math.abs(doorDistance(line) - 2.4) < 0.01);
    assert.ok(Math.abs(doorDistance(line.reverse()) - 1.6) < 0.01);
    assert.equal(doorDistance([[-116, -414], [-112, -414]]), undefined);
});

test("Совпадение координат на разных этажах не создаёт проход", () => {
    const graph = new PassageGraph(2, stairs("the-lab").slice(0, 2));
    graph.connect(0, 2, 3, 3);
    graph.connect(5, 1, 5, 5);
    graph.solve();
    assert.equal(graph.route(0, 1), null);
    assert.equal(graph.len[1], Infinity);
    graph.connect(3, 4, 0, 0);
    graph.solve();
    assert.deepEqual(graph.route(0, 1), [0, 2, 3, 4, 5, 1]);
    assert.deepEqual(graph.route(1, 0), [1, 5, 4, 3, 2, 0]);
    assert.equal(graph.len[1], 17.5);
});

test("Выбор доступной лестницы с учётом обхода стен на обоих этажах", () => {
    const graph = new PassageGraph(2, stairs("the-lab").slice(2, 4));
    graph.connect(0, 2, 1, 1);
    graph.connect(3, 1, 50, 50);
    graph.connect(0, 4, 5, 5);
    graph.connect(5, 1, 6, 6);
    graph.solve();
    assert.deepEqual(graph.route(0, 1), [0, 4, 5, 1]);
});

test("Ледокол не соединён с закрытой лестницей, Лабиринт одноуровневый", () => {
    const links = stairs("icebreaker");
    assert.equal(links.filter(([a,b]) => a.z === 40.6 && b.z === 40.6 && b.y < 37.6).length, 7);
    assert.equal(links.filter(([a,b]) => a.z < 0 && b.y === 20.5).length, 2);
    for (const [i, y] of [2,4.5,7,10,13,17].entries()) {
        assert.ok(links.some(([a,b]) => a.y === y && b.y === [4.5,7,10,13,17,19.2][i]));
    }
    const outside = links.filter(([,b]) => b.y >= 39);
    assert.deepEqual(outside.map(([a,b])=>[a.y,b.y]), [[36,39],[39,42],[36,39],[39,42],[42,45]]);
    assert.ok(outside.flat().every(p => Math.abs(p.x) > 4 && p.z < 38));
    assert.deepEqual(stairs("the-labyrinth"), []);
});

test("Спавн и выход Ледокола попадают на тайлы, будущая конфигурация сохраняется", () => {
    const d = {
        key: "icebreaker", coordinateRotation: 180, transform: [2, 125, 3.5, 91],
        layers: [{ name: "Helipad", extents: [] }],
    };
    calibrateDecks(d);
    const [sx, mx, sy, my] = d.transform;
    for (const [x, z] of [[-1.35, 81.66], [0.28, -66.03]]) {
        assert.ok(mx - sx * x > 0 && mx - sx * x < 256);
        assert.ok(my + sy * z > 0 && my + sy * z < 256);
    }
    assert.ok(d.layers[0].extents.some(e => e.height[0] <= 22.56 && e.height[1] > 22.56));
    d.transform = [1, 127, 1, 127];
    calibrateDecks(d);
    assert.deepEqual(d.transform, [1, 127, 1, 127]);
    assert.equal(d.layers[0].extents.length, 1);
});

test("Люк работает только вниз, дверь из рубки только наружу", () => {
    const links = oneWayPassages("icebreaker");
    const graph = new PassageGraph(0, [], links);
    graph.solve();
    assert.deepEqual(links.map(([a,b])=>[a.y,b.y]), [[45,42],[42,42]]);
    for(const i of [0,2]) {
        assert.deepEqual(graph.route(i,i+1),[i,i+1]);
        assert.equal(graph.route(i+1,i),null);
    }
    assert.deepEqual(oneWayPassages("the-lab"),[]);
});

test("Все девять ям Лабиринта совпадают с разметкой SVG", async () => {
    const { labyrinthPits } = await import("../src/lib/pits.ts");
    const { readFileSync } = await import("node:fs");
    const svg = readFileSync(new URL("../src/maps/Labyrinth.svg",import.meta.url),"utf8");
    const pits = labyrinthPits();
    assert.equal(new Set(pits.map(p=>p.position.x+","+p.position.z)).size,9);
    for (const {position:{x,z},outline} of pits) {
        assert.ok(svg.includes("translate("+Math.round(z*10)+" "+Math.round(x*10)+")"));
        assert.ok(outline.every(([a,b])=>Math.abs(a-x)>1.7 && Math.abs(b-z)>1.7));
    }
});
