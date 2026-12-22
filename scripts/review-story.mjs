// Local guide steps use separate IDs. Existing game IDs stay attached to their original objectives.
export function reviewStory(q) {
    if (q.type !== "Storyline" || !q.steps?.length) return;
    const steps = q.steps;
    const find = id => steps.find(s => s.uid === id);
    const set = (id, fields) => {
        const s = find(id);
        if (s) Object.assign(s, fields);
    };
    const edit = (id, text, ru, fields = {}) => set(id, { text, text_l10n: { ru }, ...fields });
    function insert(anchor, key, text, ru, maps = [], optional = false) {
        const uid = "guide-" + q.uid + "-" + key;
        if (!find(anchor) || find(uid)) return;
        steps.splice(steps.indexOf(find(anchor)), 0, { uid, text, text_l10n: { ru }, maps, optional });
    }
    function move(id, before) {
        if (!find(id) || !find(before)) return;
        const [step] = steps.splice(steps.indexOf(find(id)), 1);
        steps.splice(steps.indexOf(find(before)), 0, step);
    }

    switch (q.uid) {
    case "the-unheard":
        insert("68ec51edb0e734a60d7544bd", "note", "Read the Purification note at TerraGroup security or offices on Streets, or in office 4 on Ground Zero",
            "Прочитать записку об Очищении. Проверьте пост охраны или офис TerraGroup на Улицах, либо кабинет №4 на Эпицентре.", ["Streets of Tarkov", "Ground Zero"]);
        insert("68ec690864eb5ad29037c8ca", "fragment", "Pick up the document fragment in A.P.’s resort room",
            "Забрать обрывок документа в номере А. П. в санатории", ["Shoreline"], true);
        edit("68ec69e3234c86444b09d2f2", "Pay Mechanic ₽5,000,000 for decryption", "Заплатить Механику 5 000 000 ₽ за расшифровку");
        edit("68feac1954fb4abc26e3cc22", "Collect ₽5,000,000", "Собрать 5 000 000 ₽", { optional: true });
        move("68feac1954fb4abc26e3cc22", "68ec69e3234c86444b09d2f2");
        edit("68eef29ea45d3ca8ff926f44", "If you have met Kerman, wait 90 minutes for his call. Otherwise check with Mechanic in 6 to 12 hours.",
            "Если уже общались с Керманом, дождитесь его звонка через 90 минут. Иначе вернитесь к Механику через 6–12 часов.");
        break;
    case "blue-fire":
        insert("68e79075869625375c90c382", "start", "Read the EMERCOM leaflet on Woods or Interchange, or the note by Item 1156 in the Labyrinth",
            "Прочитать листовку МЧС в Лесу или на Развязке. Другой вариант: записка возле изделия 1156 в Лабиринте.", ["Woods", "Interchange", "The Labyrinth"]);
        edit("67dbffc1b68b82b75762d7f9", "Retrieve a fragment from the marked room at 13 Chekannaya or the locked LexOs section",
            "Забрать обломок в меченой комнате на Чеканной, 13 или в закрытой части автосалона LexOs", { maps: ["Streets of Tarkov"] });
        insert("67dc00dfbb13159031c752a6", "report", "Speak to Mechanic after installing the hacking device", "После установки устройства взлома поговорить с Механиком");
        for (const id of ["67dc00dfbb13159031c752a6", "690014682dda730f8911daf0"]) set(id, { altGroup: "fragment-1156", conditional: true });
        edit("68e8d7b563fa6ade0f6327e5", "Check office 4 on Ground Zero, the blue chalet on Lighthouse or O22 in The Lab for a lead on Item 1156",
            "Найти сведения об изделии 1156 в кабинете №4 на Эпицентре, синем шале на Маяке или кабинете O22 в Лаборатории");
        break;
    case "they-are-already-here":
        insert("68bc6cee5d6a14b608a68e4e", "eye", "Read the Eye of the World note in a marked room on Customs or Reserve, at the Woods circle or on the Shoreline island",
            "Прочитать записку о Глазе Мира в меченой комнате на Таможне или Резерве, у круга в Лесу или на острове на Берегу", ["Customs", "Reserve", "Woods", "Shoreline"]);
        edit("68bc6cee5d6a14b608a68e4e", "Investigate the hooded figures and their symbols", "Узнать, кто оставляет странные знаки и как с ними связаны люди в капюшонах");
        edit("68e2f12bed4961f3b619381d", "Listen to the victim’s second tape in the torture house on Lighthouse",
            "В пыточной на Маяке найти и прослушать вторую кассету жертвы сектантов", { maps: ["Lighthouse"] });
        edit("68e3b6156e7f1964549c75d4", "Read the priest’s note in a marked room in Customs dorms, the abandoned factory on Streets or RB-BK, RB-VO or RB-PKPM on Reserve",
            "Прочитать записку жреца в меченой комнате общежития на Таможне, заброшенного завода на Улицах или в РБ-БК, РБ-ВО либо РБ-ПКПМ на Резерве",
            { maps: ["Customs", "Streets of Tarkov", "Reserve"] });
        move("690413d50750895a590a3bc0", "690413d50750895a590a3bbf");
        move("690b27c818894cbda1b19399", "68e57f11020d1274f717efaf");
        break;
    case "accidental-witness":
        insert("68f0f7d9a3fa68269236e047", "car", "Inspect the white car covered in writing in the Customs dorms courtyard",
            "Осмотреть белый автомобиль с надписями во дворе общежитий на Таможне", ["Customs"]);
        move("68f1003a16005381985a06e5", "68f0ff6bb0c5f1c1e59ee772");
        insert("68f3c5983d4d0d0bb462815c", "clipping", "Look for the newspaper clipping showing Anastasia in Kozlov’s hideout",
            "В убежище Козлова на Берегу найти газетную вырезку с фотографией Анастасии", ["Shoreline"], true);
        break;
    case "the-labyrinth":
        insert("68e3aa759490da153915d7bb", "transit", "Find the Labyrinth transit in the west wing basement of the Shoreline resort. Bring the Knossos LLC key.",
            "Найти переход в Лабиринт в подвале западного крыла санатория на Берегу. Возьмите ключ от помещения «ООО КНОССОС».", ["Shoreline"]);
        edit("68e4cf9b9faf030025469bef", "After 12 to 24 hours, ask Jaeger about the Labyrinth and collect two Labrys cards from your messages",
            "Через 12–24 часа спросить Егеря о Лабиринте и забрать две карты Labrys из сообщения");
        edit("68e4e5235f8c749cfca48679", "Find the squad leader’s body in the torture room", "Найти тело командира в пыточной");
        insert("68e4e546688ec98b13d6350a", "orders", "Check the food container outside spawn chamber 2 for Leshy’s orders",
            "Забрать приказ Лешего из контейнера с едой перед стартовой камерой №2", ["The Labyrinth"], true);
        edit("68e4e546688ec98b13d6350a", "Find Leshy’s diary beside the squad leader", "Найти дневник Лешего рядом с телом командира");
        edit("68ffe508dcb52296aa8a4006", "Inspect the five lab assistants’ bodies", "Осмотреть тела пяти лаборантов");
        edit("68e4e8b45fae2c907a1c4343", "Unlock the observation office with its key", "Открыть ключом комнату наблюдения");
        for (const [key, label] of [["subjects", "TG-Vi-24"], ["groups", "№3 + №10"], ["eight", "№8"], ["three", "№3"], ["office", "№12"]]) {
            const office = key === "office";
            insert(office ? "68e4e97ed2c83e861e65119c" : "68e4e8b45fae2c907a1c4343", key, "Collect the assistant’s note (" + label + ")" + (office ? " in the observation office" : ""),
                "Забрать записку лаборанта (" + label + ")" + (office ? " в комнате наблюдения" : ""), ["The Labyrinth"], true);
        }
        edit("68ffd68b52fa44fe7cb35762", "Pick up the research report by the drain near Shoreline pier", "Забрать отчёт у сливной трубы рядом с пирсом на Берегу");
        move("68ffd68b52fa44fe7cb35762", "68ffd719b3d6b70b0d469760");
        break;

    case "the-ticket":
        edit("the-ticket-opt-8", "Report to Lightkeeper after the Interchange raid", "После рейда на Развязке поговорить со Смотрителем");
        edit("the-ticket-main-10", "Read the instructions inside the armored case", "Прочитать инструкцию в бронированном кейсе");
        insert("sec-the-ticket-1lpq914", "decision", "Decide whether to accept Kerman’s offer to activate the card",
            "Решить, принимать ли предложение Кермана об активации карты");
        edit("the-ticket-main-15", "Activate the RFID card from the case", "Активировать RFID-карту из кейса");
        edit("sec-the-ticket-7ffitg", "After accepting Kerman’s offer: RFID programming", "После согласия на предложение Кермана: программирование RFID-карты");
        edit("the-ticket-main-22", "Pay Prapor ₽300,000,000", "Передать Прапору 300 000 000 ₽");
        edit("wiki-the-ticket-1mnh6r3", "Pay Prapor ₽500,000,000", "Передать Прапору 500 000 000 ₽");
        edit("sec-the-ticket-zbnrky", "Kerman’s offer accepted: gather evidence against TerraGroup", "Предложение Кермана принято: собрать компромат на TerraGroup");
        for (const id of ["wiki-the-ticket-1s27h1l", "wiki-the-ticket-1snh2j9"]) set(id, { mode: "regular" });
        edit("wiki-the-ticket-upus30", "Eliminate 5 PMCs in a single Interchange raid without killing Scavs",
            "За один рейд на Развязке устранить 5 ЧВК, не убивая Диких", { mode: "pve" });
        edit("wiki-the-ticket-2f3qsj", "Eliminate 5 PMCs in a single Shoreline raid without killing Scavs",
            "За один рейд на Берегу устранить 5 ЧВК, не убивая Диких", { mode: "pve" });
        insert("wiki-the-ticket-1u63o0i", "fallen", "Kerman’s offer accepted, evidence search refused: Fallen",
            "Предложение Кермана принято, от поиска компромата отказались: Падший");
        set("guide-the-ticket-fallen", { heading: true });
        edit("wiki-the-ticket-1pxwo1g", "Give Prapor 50 military or advanced electronic items", "Передать Прапору 50 предметов военной или продвинутой электроники");
        for (const id of ["wiki-the-ticket-1qw44qb", "wiki-the-ticket-1fqjefu", "wiki-the-ticket-dp79w"]) set(id, { altGroup: "secure-container" });
        break;
    case "boreas":
        insert("69a05f6893647652e0182471", "start", "Buy or find the Paradigm Shipping poster, or tune in to the distress signal at Intelligence Center level 3",
            "Купить или найти плакат Paradigm Shipping либо принять сигнал бедствия в разведцентре 3-го уровня",
            ["Ground Zero", "Customs", "Lighthouse", "Factory"]);
        edit("69a05f6893647652e0182471", "Poster: ask traders about TerraGroup’s ties to Paradigm Shipping",
            "Если нашли плакат, расспросить торговцев о связи TerraGroup с Paradigm Shipping", { altGroup: "distress", conditional: true });
        set("wiki-boreas-dvgxkz", { altGroup: "distress", conditional: true });
        edit("69e7713495d0cd5e8bea7be6", "Repair the equipment under the Woods cell tower with a toolset",
            "Починить оборудование под вышкой в Лесу с помощью набора инструментов");
        edit("69aaf8f00bd9f1f0803617c6", "Retrieve the Paradigm Shipping records from the northern freight yard warehouse on Lighthouse",
            "Забрать документы Paradigm Shipping на складе северного грузового двора на Маяке", { maps: ["Lighthouse"] });
        // All three routes converge on one handover. Retain the in-game ID.
        move("69b2b139114270cbf48bcff4", "69b04db832f7814b4b7df1f3");
        move("69b2b143b6449f7050b302ed", "69b04db832f7814b4b7df1f3");
        set("69b2b139114270cbf48bcff4", { resetSection: true, optional: true });
        edit("69b2b143b6449f7050b302ed", "Give AMG-10 to Prapor on every route. If he already has the case, no extra tasks are needed.",
            "При любом варианте передать Прапору АМГ-10. Если кейс отдали ему, дополнительных заданий нет.");
        move("69bc1373ceb4678a2e393625", "wiki-boreas-15l6abb");
        set("69bc1373ceb4678a2e393625", { optional: true });
        move("69c159ad1ba493f9f60a66fb", "69c1586cffdda1085a41cded");
        move("wiki-boreas-ueg8zo", "69c159ad1ba493f9f60a66fb");
        edit("69c159ad1ba493f9f60a66fb", "Give the BTR driver respirators (x5)", "Передать мехводу БТР респираторы (×5)");
        edit("69c158cd9e33113cb865839b", "Give the BTR driver class 5 or better armor plates (x2)", "Передать мехводу БТР бронеплиты класса 5 или выше (×2)");
        set("wiki-boreas-1kihn17", { maps: ["Shoreline", "Interchange"] });
        set("wiki-boreas-7w3mam", { maps: ["Shoreline", "Interchange"] });
        set("69ba8d651b499fbada0cd5ae", { resetSection: true });
        for (const id of ["69e7871c5088efad039bac2a", "69e7888de4ffa7159fc3ec35", "69e78b09e728378a9d0f4925"]) edit(id, "Bring ₽700,000 for transport and confirm the current fare at the boat",
            "Взять 700 000 ₽ на дорогу и проверить стоимость посадки у катера", { optional: true });
        set("69e7871c5088efad039bac2a", { resetSection: true });
        for (const id of ["69e7871c5088efad039bac2a", "69e788391986fc5462bc3975", "69e787cf1a8e0d067c803580"]) move(id, "69ba8d651b499fbada0cd5ae");
        move("69c15a0fb61d78c89b5fe307", "wiki-boreas-ueg8zo");
        insert("sec-boreas-xv61im", "driver", "Report back to the BTR driver after Stick to It", "После задания «Назвался груздем...» вернуться к мехводу БТР");
        set("69bbfae89ce356593c0e2f45", { resetSection: true });
        move("69bab56d31d685e0bb03223d", "69bab5811e7544b19ccd5e90");
        move("69ea705f75a115dbfb489516", "69bbfae89ce356593c0e2f45");
        set("69ea705f75a115dbfb489516", { resetSection: true });
        move("69bbfe997ac0792bddc9e8f8", "69bbfeb12980c03df915aa69");
        insert("69bc0b6069651f9af0993d2c", "drives", "Give Mechanic the drives from compartment C-1", "Передать Механику жёсткие диски из отсека C-1");
        edit("69bc1365df7ea56ae5b7ec73", "Find Ultralink satellite modules on the icebreaker (x3)", "Найти модули спутниковой связи Ultralink на Ледоколе (×3)", { maps: ["Icebreaker"], optional: true });
        move("wiki-boreas-1y57skn", "wiki-boreas-7hmtse");
        insert("wiki-boreas-jr501m", "processors", "Find cryptographic processors on the icebreaker (x2)", "Найти криптографические процессоры на Ледоколе (×2)", ["Icebreaker"], true);
        move("69bbfd92150877f45d94dbe1", "69ba8dfa4d29dbfc39cac747");
        set("69bbfd92150877f45d94dbe1", { optional: true });
        move("69c159db45b0d4bd6f227777", "69c1586cffdda1085a41cded");
        move("wiki-boreas-15au0xm", "69c1586cffdda1085a41cded");
        move("69c159ef9fa4c0e8f7d74a8e", "69c158cd9e33113cb865839b");
        break;
    }
}
