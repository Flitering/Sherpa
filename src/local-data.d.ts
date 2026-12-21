// Локальный каталог отсутствует в Git, поэтому типы проверяются и без него.
declare module "*data/quests.json" {
    const quests: unknown;
    export default quests;
}
