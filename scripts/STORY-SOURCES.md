# Сверка сюжетных глав

В таблице указано число отображаемых шагов для каждого режима. В него входят дополнительные подсказки, условия начала и необязательные находки. Заголовки развилок исключены. Число шагов в интерфейсе может отличаться от счётчика игры.

| Глава | Шаги | Версия русской вики | Tarkov Market |
|---|---:|---|---|
| Неизвестные | 37 | [153568](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/153568) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=13a802f0-9134-4d05-95b1-e657f3996e74) |
| Синий Огонь | 13 | [147200](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/147200) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=d24bc629-c7dd-4118-a96e-2b052a0aeb77) |
| Они уже здесь | 40 | [154255](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/154255) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=2ae05b1e-efe0-41de-9ed5-d0159dc3d8d8) |
| Случайный свидетель | 31 | [147057](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/147057) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=06f66cae-793a-4119-9973-35d8a7b5c9a0) |
| Лабиринт | 23 | [147061](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/147061) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=b6bbfa61-5fc2-4666-b2da-8920616a8668) |
| Билет | 156 | [153442](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/153442) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=cacc38ce-5436-48f8-8513-2798703eabf7) |
| Борей | 108 | [153572](https://escapefromtarkov.fandom.com/ru/wiki/Special:PermanentLink/153572) | [Карточка](https://tarkov-market.com/ru/progression/quests?quest=eb61e50c-3409-48d4-94ce-dda0fa7fe7c1) |

- В «Билете» поручения Скупщика различаются. В PvP нужны совместные выходы в Лесу и на Резерве. В PvE нужны два отдельных рейда без убийств Диких, по пять ЧВК на Развязке и Берегу.
- В «Борее» вики указывает 2 500 € в целях и 2 400 € в описании. Market указывает 2 500 €. В карточке указан запас. Перед посадкой стоит уточнить цену в игре.
- Для новых подсказок используются идентификаторы с префиксом `guide-`. Они не заменяют игровые идентификаторы. Без подтверждённых координат подсказка привязана только к локации.
- `npm run check:quests` проверяет исходный справочник, наличие переводов, количество шагов и разделение режимов. Изменения в тексте вики и Market требуют повторной ручной сверки. Проверку итоговых карточек выполняет `node scripts/check-quest-ui.mjs` после сборки.
