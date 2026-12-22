import test from "node:test";
import assert from "node:assert/strict";
import { review } from "./review-quests.mjs";

test("No legacy data is added to a story-only build", () => {
    const catalog = [];
    review(catalog, { regular: { byTask: {} } });
    assert.deepEqual(catalog, []);
});

test("Both catalogs get the Lighthouse chain once, preserving local data and progress IDs", () => {
    const catalog = [{ type: "Storyline", uid: "boreas", steps: [{ uid: "69c15642d2d74180f90e78bb" }] }];
    const mode = () => ({ byTask: {
        "5b478d0f86f7744d190d91b5": { id: "5b478d0f86f7744d190d91b5", legacy: true, objectives: { old: { id: "old", count: 3 } } }
    } });
    const routing = { regular: mode(), pve: mode() };
    const en = review(catalog, routing);
    const once = structuredClone({ catalog, routing });
    review(catalog, routing);
    assert.deepEqual({ catalog, routing }, once);
    assert.equal(catalog.length, 4);
    const step = catalog[0].steps[0];
    assert.deepEqual(step.maps, ["Reserve"]);
    assert.match(step.text_l10n.ru, /Резерве.*30/);
    assert.match(step.text, /Reserve.*30/);
    for (const { byTask } of Object.values(routing)) {
        const [bus, ...chain] = Object.values(byTask);
        assert.equal(bus.objectives.old.count, 3);
        const tools = Object.values(bus.objectives).at(-1);
        assert.equal(tools.count, 10);
        assert.equal(tools.fir, true);
        assert.equal(chain.length, 3);
        for (const [i, task] of chain.entries()) {
            if (i) assert.equal(task.requires[0].task, chain[i - 1].id);
            for (const o of Object.values(task.objectives)) {
                assert.match(o.text, /[а-яё]/i);
                assert.match(en[o.id], /Lighthouse/);
            }
        }
    }
});
