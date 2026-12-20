// node --experimental-strip-types --test scripts/floor-routing.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { calibrateDecks, PassageGraph, stairs, doorDistance } from "../src/lib/passages.ts";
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
    assert.equal(links.filter(([a]) => a.z > 0).length, 7);
    assert.equal(links.filter(([a]) => a.z < 0).length, 2);
    assert.ok(links.flat().every(p => p.y < 37.6));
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
