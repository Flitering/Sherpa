import test from "node:test";
import assert from "node:assert/strict";
import { pack, unpack, renderPlan, limit } from "../src/lib/mapEdits.ts";

const box = [-100,-100,200,200];
const wall = { kind:"wall", x1:-20, y1:10, x2:40, y2:10, width:10 };
const decode = raw => unpack(raw,"floor-1st",box);
const encode = edits => pack("floor-1st",edits);

test("Сохраняет порядок правок, отбрасывает посторонние поля", () => {
    const door = { ...wall, kind:"door" };
    assert.deepEqual(decode(encode([{ ...wall, onclick:"bad" },door])),[wall,door]);
});

test("Отклоняет другой этаж, некорректные размеры и разметку", () => {
    assert.throws(() => decode(pack("floor-main",[wall])));
    for (const patch of [{x1:-101},{y2:null},{kind:"__proto__"},{x2:'1" onload="x'},{width:0},{kind:"floor"}])
        assert.throws(() => decode(encode([{...wall,...patch}])));
    assert.throws(() => decode(encode(Array(limit+1).fill(wall))));
});

test("Добавляет SVG поверх базовой схемы и нормализует обратное выделение", () => {
    const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent("<svg><g/></svg>");
    assert.equal(renderPlan(src,[]),src);
    const result = decodeURIComponent(renderPlan(src,[wall,{...wall,kind:"void",x2:-50,y2:-10}]));
    assert.match(result, /<g\/><line .*\/><rect x="-50" y="-10" width="30" height="20" .*\/><\/svg>$/);
});
