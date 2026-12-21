import test from "node:test";
import assert from "node:assert/strict";
import { ui, setLanguage, pointName, subscribeLanguage } from "../src/lib/i18n.ts";
import { ordinary, exitNote } from "../src/lib/exits.ts";
import english from "../src/lib/en.json" with { type: "json" };

test("Every message preserves its interpolation slots", () => {
    for (const [key, value] of Object.entries(english)) {
        assert.ok(value.trim(), key);
        assert.equal(key.split("{}").length, value.split("{}").length, key);
    }
});

test("Language switches preserve names, positions and extract availability", () => {
    const gate = { name: "Ворота 3", nameEn: "Gate 3", faction: "pmc" };
    const map = { key: "factory" };
    let changes = 0;
    const unsubscribe = subscribeLanguage(() => changes++);
    try {
        assert.equal(ui("Настройки"), "Настройки");
        setLanguage("en");
        setLanguage("en");
        assert.equal(ui("Настройки"), "Settings");
        assert.equal(ui`Выход: ${"Группа {} $&"}`, "Extract: Группа {} $&");
        assert.equal(ui`Точка ${2} из ${3}`, "Stop 2 of 3");
        assert.equal(pointName(gate), "Gate 3");
        assert.equal(ordinary(map, gate), true);
        assert.equal(exitNote(map, gate, {}), "No key");
        assert.equal(ui("unknown"), "unknown");
    } finally {
        setLanguage("ru");
        unsubscribe();
    }
    assert.equal(changes, 2);
    assert.equal(pointName(gate), "Ворота 3");
});
