// node --test scripts/atlas.test.mjs
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

for (const [name, levels, scale, x, y] of [
    ["Lab", 3, .575, 281.2, 193.7],
    ["Labyrinth", 1, 2.115, 85.5, 128],
    ["Icebreaker", 16, 1.45, 128, 128],
]) {
    test(name + " • слои, локальные ссылки и привязка к тайлам", () => {
        const svg = readFileSync(new URL("../src/maps/" + name + ".svg", import.meta.url), "utf8");
        assert.doesNotMatch(svg, /<(?:image|script|foreignObject)\b|data:image|href="(?!#)/i);
        assert.match(svg, /\.floor \{ fill:#70777f/);
        assert.match(svg, /\.stairs \{ fill:#FFD700/);
        assert.match(svg, /\.equipment \{ display:none/);
        assert.doesNotMatch(svg, /class="(?:art|steel|lab-zone|marking)"/);
        const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
        assert.equal(ids.length, new Set(ids).size);
        for (const [, ref] of svg.matchAll(/(?:href="|url\()#([^")]+)/g)) assert.ok(ids.includes(ref), ref);
        const groups = svg.split(/\n  <g id="floor-/).slice(1);
        assert.equal(groups.length, levels);
        assert.equal(groups.filter(g => !g.split(">")[0].includes('display="none"')).length, 1);
        const keys = new Set();
        for (const group of groups) {
            if (name === "Icebreaker") assert.match(group, /class="hull"/);
            const get = key => group.match(new RegExp('data-' + key + '="([^"]+)"'))[1];
            keys.add(get("tiles"));
            assert.match(group, /class="floor\b/);
            assert.match(group, /id="plan-[^"]+" fill-rule="evenodd" d="M/);
            assert.match(group, /id="walk-[^"]+" fill-rule="evenodd" d="M/);
            if (/\/0[89]_|\/1[012]_/.test(get("tiles"))) {
                assert.match(group, /class="rail" d="M-130 \d+V\d+M130 \d+V\d+"/);
            }
            const [col, row, nx, ny, ts, z] = get("grid").split(" ").map(Number);
            const box = get("box").split(" ").map(Number);
            const [left, top, width, height] = get("focus").split(" ").map(Number);
            assert.ok(width > 0 && height > 0);
            assert.ok(left >= box[0] - .01 && top >= box[1] - .01);
            assert.ok(left + width <= box[0] + box[2] + .02 && top + height <= box[1] + box[3] + .02);
            if (get("tiles").includes("/12_officers_deck/")) {
                assert.match(group, /<\/g>\s*<path class="rail"[^>]*\/>\s*<g class="stairs"[^>]+translate\(-13 406\)/);
            }
            const size = ts / 2 ** z;
            const expected = [col * size - x, row * size - y, nx * size, ny * size];
            assert.equal(box.length, 4);
            expected.forEach((p, i) => assert.ok(Math.abs(box[i] * scale / 10 - p) < .001));
        }
        assert.equal(keys.size, levels);
    });
}
