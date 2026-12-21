// Локальная подготовка для копии без приватного каталога. Не заменять файлы другого разработчика.
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { resolve } from "node:path";

const read = async file => JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
const files = ["data/quests.json", "data/quest-routing.json"];
for (const file of files) {
    if (await access(file).then(() => true, () => false)) throw Error("Уже существует " + file);
}
const source = process.argv[2] ?? "https://raw.githubusercontent.com/szepiz/tarkov-quest-data/26e334a29f68743eedce4bd175a6e608354afb59/api/maps.json";
const data = process.argv[2] ? await read(resolve(source)) : await fetch(source).then(r => {
    if (!r.ok) throw Error(String(r.status));
    return r.json();
});
const names = ["Тур", "Небеса в огне", "Батя", "Неизвестные", "Синий Огонь", "Они уже здесь",
    "Случайный свидетель", "Лабиринт", "Билет", "Борей"];
const chapters = data.story.chapters;
if (chapters.length !== names.length || chapters[0].id !== "tour" || chapters.at(-1).id !== "boreas")
    throw Error("Изменилась структура справочника");
const catalog = new Map();
const routing = {};
for (const mode of ["regular", "pve"]) {
    const legacy = await read("public/data/" + mode + ".json").catch(error => {
        if (error.code !== "ENOENT") throw error;
        console.warn(mode, "Нет старого каталога. Доступны только сюжетные главы.");
        return { tasks: [], items: {} };
    });
    const byTask = {};
    routing[mode] = { byTask, items: legacy.items };
    for (const task of legacy.tasks) {
        if (task.chapter) continue;
        const { objectives, ...base } = task;
        byTask[task.id] = { ...base, legacy: true, objectives: Object.fromEntries(objectives.map(o => [o.id, o])) };
        catalog.set(task.id, { uid: task.id, bsgId: task.id, active: true, name: task.name, type: "Legacy" });
    }
}
for (const [index, ch] of chapters.entries()) {
    catalog.set(ch.questId, {
        uid: ch.id, bsgId: ch.questId, active: true, type: "Storyline", name: names[index],
        wikiUrl: ch.wikiLink, locations: [...new Set(ch.objectives.flatMap(o => o.maps))],
        requireQuests: ch.requires.map(questUid => ({ questUid, status: ["done"] })),
        steps: ch.objectives.map(o => ({
            uid: o.id, bsgCondId: o.id, optional: o.type === "optional",
            text: o.description, maps: o.maps, draft: !!o.synthetic, needs: o.needs,
        })),
    });
}
await mkdir("data", {recursive:true});
await writeFile(files[0], JSON.stringify([...catalog.values()]), {flag:"wx"});
await writeFile(files[1], JSON.stringify(routing), {flag:"wx"});
console.log("Глав", chapters.length, "Записей", chapters.flatMap(c => c.objectives).length);
