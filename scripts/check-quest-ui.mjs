// Run after npm run build. Checks the full quest catalog in an isolated profile.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright-core";
import { createServer } from "vite";

const profile = await mkdtemp(join(tmpdir(), "sherpa-quests-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 0, strictPort: false } });
let app;
try {
    await server.listen();
    const url = server.resolvedUrls.local[0];
    app = await _electron.launch({
        args: ["."],
        env: { ...process.env, SHERPA_TEST: "1", SHERPA_USER_DIR: profile },
    });
    const page = await app.firstWindow();
    await page.route(url, r => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto(url);
    const results = await page.evaluate(async () => {
        const { loadBundle } = await import("/src/lib/bundle.ts");
        const { setLanguage } = await import("/src/lib/i18n.ts");
        for (const mode of ["regular", "pve"]) {
            for (const lang of ["ru","en"]) {
                setLanguage(lang);
                const { tasks } = await loadBundle(mode);
                const chapters = tasks.filter(t => t.chapter);
                const steps = chapters.flatMap(c => c.objectives);
                const reserve = steps.find(o => o.id === "69c15642d2d74180f90e78bb");
                if (reserve?.count !== 30 || reserve.maps.join() !== "reserve") throw Error(JSON.stringify(reserve));
                for (const t of tasks) {
                    for (const text of [t.name, ...t.objectives.map(o => o.text)]) {
                        if (!text || /[а-яё]/i.test(text) !== (lang === "ru")) throw Error(t.id + " " + lang + " " + text);
                    }
                }
                if (steps.length !== 522 || tasks.length !== (mode === "pve" ? 512 : 516)) throw Error(mode + " " + tasks.length + " " + steps.length);
            }
        }
        return "RU + EN / regular + pve verified";
    });
    console.log(results);
} finally {
    await app?.close();
    await server.close();
}
