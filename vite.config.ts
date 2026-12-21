import { defineConfig, normalizePath, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import type { QuestEntry } from "./src/lib/bundle";

function localQuestCatalog(): Plugin {
    const catalogPath = normalizePath(resolve(import.meta.dirname, "data/quests.json"));
    return {
        name: "sherpa-local-quest-catalog",
        enforce: "pre",
        transform(source, id) {
            if (id !== catalogPath) return;
            const quests: QuestEntry[] = JSON.parse(source.replace(/^\uFEFF/, ""));
            if (!Array.isArray(quests) || !quests.length) throw new Error("data/quests.json: ожидается непустой массив квестов");
            // Публикуем только поля, нужные приложению; экспорт может содержать лишние ссылки и медиа.
            const catalog = quests.map((quest) => ({
                uid: quest.uid,
                bsgId: quest.bsgId,
                bsgIds: quest.bsgIds,
                active: quest.active,
                name: quest.name,
                name_l10n: { ru: quest.name_l10n?.ru },
                type: quest.type,
                trader: quest.trader,
                locations: quest.locations,
                markerMaps: quest.markerMaps,
                reqGameMode: quest.reqGameMode,
                reqLevel: quest.reqLevel,
                reqLL: quest.reqLL,
                reqStage: !!quest.reqStage,
                requireQuests: quest.requireQuests,
                requiredForKappa: quest.requiredForKappa,
                wikiUrl: quest.wikiUrl,
                exp: quest.exp,
                steps: quest.steps?.map((step) => ({
                    uid: step.uid,
                    maps: step.maps,
                    needs: step.needs,
                    draft: step.draft,
                    bsgCondId: step.bsgCondId,
                    text: step.text,
                    text_l10n: { ru: step.text_l10n?.ru },
                    optional: step.optional,
                    ...(quest.type === "Storyline" && {
                        altGroup: step.altGroup,
                        conditional: !!step.showIf?.length || undefined,
                        items: step.items?.map(({ item, amount, fir, type }) => ({ item, amount, fir, type })),
                        options: step.options?.map(({ uid, text, text_l10n }) => ({ uid, text, text_l10n: { ru: text_l10n?.ru } })),
                    }),
                })),
            }));
            return { code: JSON.stringify(catalog), map: null };
        },
    };
}

export default defineConfig({
    plugins: [localQuestCatalog(), react()],
    base: "./",
    // Dev-сервер слушает только этот компьютер.
    server: { host: "127.0.0.1", port: 5173, strictPort: true },
    preview: { host: "127.0.0.1", port: 4173 },
    build: {
        // три страницы: главное окно, виджет поверх игры и карточка цены
        rollupOptions: {
            input: {
                index: resolve(import.meta.dirname, "index.html"),
                overlay: resolve(import.meta.dirname, "overlay.html"),
                price: resolve(import.meta.dirname, "price.html"),
            },
        },
    },
});
