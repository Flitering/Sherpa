// Apply only to the local legacy export. Never write back to a contributor's source files.
import delta from "./quest-delta.json" with { type: "json" };

// Reviewed Reserve objectives. Keep unrelated local geometry.
const reserveAdded = new Set(["6a57a60057699da0521e1c7b", "6669abb8dac5788ebd0ff74a"]);
const reserveInstead = new Set(["60e7261eb567ff641b129557", "6397ac912e519e69d2139b26", "666732298477f79f3f6ea229"]);

function boreas(step) {
    function translate(text, ru) {
        step.text = text;
        step.text_l10n = { ...step.text_l10n, ru };
    }
    switch (step.uid) {
        case "69a05f6893647652e0182471":
            translate("Ask traders about TerraGroup and Paradigm Shipping. To get started, listen to the radio at Intelligence Center level 3 or obtain the Paradigm Shipping poster.",
                "Узнать у торговцев о связи TerraGroup с Paradigm Shipping. Для начала послушайте радио в разведцентре 3-го уровня или получите плакат Paradigm Shipping.");
            break;
        case "69c15642d2d74180f90e78bb":
            step.maps = ["Reserve"];
            translate("Eliminate targets on Reserve (x30)", "Устранить цели на Резерве (×30)");
            break;
        case "wiki-boreas-1afus3r":
            step.maps = ["Reserve"];
            break;
        case "69ba8d651b499fbada0cd5ae":
            translate("Board the smuggler hovercraft on Shoreline with a Sudak-Tudak marine repair kit in a special slot",
                "Сесть на судно контрабандистов на Берегу. Положите судовой ремкомплект «Судак-Тудак» в специальный слот.");
            break;
        case "69e787cf1a8e0d067c803580":
        case "69e788a5aa6ebbdbf9fad1ef":
        case "69e78b1409ffeb5a0cbffff3":
            translate("Bring €2,500 to be safe. Check the evacuation fee on the icebreaker.",
                "Взять с запасом 2 500 €. Уточните стоимость эвакуации на Ледоколе.");
    }
}

export function review(catalog, routing) {
    const known = new Set(catalog.flatMap(q => [q.bsgId, ...q.bsgIds ?? []]));
    for (const q of catalog) {
        if (q.uid === "boreas" && q.type === "Storyline") q.steps.forEach(boreas);
    }
    for (const { byTask } of Object.values(routing)) {
        if (!Object.values(byTask).some(t => t.legacy)) continue;
        for (const task of delta.add) {
            if (known.has(task.id) && !byTask[task.id]?.legacy && !catalog.some(q => q.bsgId === task.id && q.type === "Legacy")) continue;
            byTask[task.id] ??= structuredClone(task);
            if (!known.has(task.id)) {
                catalog.push({ uid: task.id, bsgId: task.id, active: true, name: task.name, type: "Legacy" });
                known.add(task.id);
            }
        }
        for (const t of Object.values(byTask)) {
            if (!t.legacy) continue;
            if (delta.rules[t.id]) t.conditions = structuredClone(delta.rules[t.id]);
            for (const [key, [before, after]] of Object.entries(delta.updates[t.id] ?? {})) {
                if (t[key] === before) t[key] = after;
            }
            if (t.id === "5c51aac186f77432ea65c552")
                t.requires = t.requires.filter(req => req.task !== "596760e186f7741e11214d58");
            if (t.id === "5b478d0f86f7744d190d91b5")
                t.objectives[delta.tools.id] ??= structuredClone(delta.tools);
            for (const o of Object.values(t.objectives)) {
                if (o.id === "6193dabd5f6468204470571f" && o.count === 4) o.count = 7;
                if (o.id === "5fd8aa3206fb3a6b8154a2c3" && o.text.includes("Штурмана")) o.text = delta.hunt;
                if (reserveAdded.has(o.id) && !o.maps.includes("reserve")) o.maps.push("reserve");
                if (reserveInstead.has(o.id) && !o.maps.includes("reserve"))
                    o.maps = o.maps.map(key => key === "lighthouse" ? "reserve" : key);
                if (delta.ru[o.id] && !/[а-яё]/i.test(o.text)) o.text = delta.ru[o.id];
            }
        }
    }
    return delta.english;
}
