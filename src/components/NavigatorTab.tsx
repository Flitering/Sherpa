import { ui } from "../lib/i18n";
import { fsSupported } from "../lib/navigator";
import { desktop, type OverlayState } from "../lib/desktop";
import { HotkeysEditor } from "./DesktopPanels";

export interface NavLink {
    status: "off" | "need-permission" | "on" | "error";
    name?: string;
    error?: string;
}

interface Props {
    shots: NavLink;
    logs: NavLink;
    /** Открыть вкладку «Настройки» (папки игры, логи и прочее). */
    openSettings: () => void;
    follow: boolean;
    setFollow: (b: boolean) => void;
    autoMap: boolean;
    setAutoMap: (b: boolean) => void;
    pipOpen: boolean;
    openPip: () => void;
    pipSupported: boolean;
    sessionActive: boolean;
    autoOverlay: boolean;
    setAutoOverlay: (b: boolean) => void;
    overlay: OverlayState;
}

const STATUS = { off: "не найдено", "need-permission": "нужно разрешение", on: "подключено", error: "ошибка" };

export default function NavigatorTab(p: Props) {
    if (!desktop && !fsSupported()) {
        return (
            <div className="tab">
                <p className="empty">{ui("В этом браузере навигатор недоступен. Установи приложение Sherpa для Windows — в нём всё работает без настроек браузера.")}</p>
            </div>
        );
    }
    return (
        <div className="tab">
            <div className="nav-status">
                <span className={"led " + p.shots.status} /> {ui("Скриншоты:")} {ui(STATUS[p.shots.status])}
                <span className={"led " + p.logs.status} /> {ui("Логи:")} {ui(STATUS[p.logs.status])}
                <button className="link" onClick={p.openSettings}>
                    {ui("настроить")}
                </button>
            </div>
            <p className="hint">{ui("Папки игры, логи, цена по наведению и обновление цен — на вкладке «Настройки».")}</p>

            <div className="panel-title">
                <span>{ui("Виджет поверх игры")}</span>
            </div>
            {desktop ? (
                <>
                    <p className="hint">
                        {ui("Прозрачное окно поверх игры с навигатором и миникартой. Двигай за верхнюю полосу, меняй размер за края. Игру запускай в режиме")} <b>{ui("«Оконный без рамки»")}</b>.
                    </p>
                    <div className="row">
                        {/* кнопка активна всегда: виджет мог быть скрыт горячей клавишей, и его нужно уметь показать снова */}
                        <button className="primary" onClick={p.openPip}>
                            {p.overlay.open ? ui("Виджет открыт") : ui("Открыть виджет")}
                        </button>
                        {p.overlay.open && <button onClick={() => desktop!.overlay.close()}>{ui("Скрыть")}</button>}
                    </div>
                    <label className="check">
                        <input type="checkbox" checked={p.autoOverlay} onChange={(e) => p.setAutoOverlay(e.target.checked)} /> {ui("Открывать виджет, когда начинается рейд")}
                    </label>
                    <label className="field">
                        {ui("Прозрачность фона виджета:")} {Math.round((1 - p.overlay.opacity) * 100)}%
                        <input type="range" min={0.15} max={0.95} step={0.05} value={p.overlay.opacity} onChange={(e) => desktop!.overlay.set({ opacity: +e.target.value })} />
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={p.overlay.clickThrough} onChange={(e) => desktop!.overlay.set({ clickThrough: e.target.checked })} /> {ui("Пропускать клики сквозь виджет в игру")}
                    </label>
                    <HotkeysEditor />
                </>
            ) : (
                <>
                    <button className="primary wide" disabled={!p.pipSupported || p.pipOpen || !p.sessionActive} onClick={p.openPip}>
                        {p.pipOpen ? ui("Окно открыто") : ui("Открыть окно навигатора")}
                    </button>
                    {!p.sessionActive && <p className="hint">{ui("Сначала запусти рейд на вкладке «Рейды».")}</p>}
                </>
            )}

            <div className="panel-title">
                <span>{ui("Отображение")}</span>
            </div>
            <label className="check">
                <input type="checkbox" checked={p.follow} onChange={(e) => p.setFollow(e.target.checked)} /> {ui("Карта следует за игроком")}
            </label>
            <label className="check">
                <input type="checkbox" checked={p.autoMap} onChange={(e) => p.setAutoMap(e.target.checked)} /> {ui("Переключать карту и PvP/PvE по логам")}
            </label>

            <div className="panel-title">
                <span>{ui("Безопасность")}</span>
            </div>
            <p className="hint">
                {ui("Приложение читает только файлы, которые игра сама пишет на диск (имена скриншотов и логи), а для цены по наведению смотрит на экран так же, как запись экрана. Оно не трогает процесс игры, её память и ввод и ничего не удаляет.")}
            </p>
        </div>
    );
}
