import { isEnglish, ui } from "../lib/i18n";
import { advise, DEMAND_RU, rub, useMarket, useTip } from "../lib/market";

/** Подсказка с ценами при наведении на иконку предмета. */
export default function PriceTip() {
    const tip = useTip();
    const { market, intel, traders } = useMarket();
    if (!tip || !market) return null;
    const item = market.byId.get(tip.id);
    if (!item) return null;
    const a = advise(market, item, intel);
    const left = Math.min(window.innerWidth - 290, Math.max(8, tip.rect.left));
    const below = tip.rect.bottom + 230 < window.innerHeight;
    const style = below ? { left, top: tip.rect.bottom + 6 } : { left, bottom: window.innerHeight - tip.rect.top + 6 };
    return (
        <div className="price-tip" style={style}>
            <div className="pt-name">{isEnglish() && item.en ? item.en : item.name}</div>
            {item.noFlea ? (
                <div className="pt-row warn">{ui("Запрещён на барахолке")}</div>
            ) : (
                <>
                    <div className="pt-row">
                        <span>{ui("Барахолка (мин.)")}</span>
                        <b>{rub(item.lastLow)}</b>
                    </div>
                    <div className="pt-row">
                        <span>{ui("Средняя за 24 ч")}</span>
                        <b>{rub(item.avg24)}</b>
                    </div>
                    <div className="pt-row muted">
                        <span>
                            {ui(DEMAND_RU[a.demand])}
                            {item.change48 != null && ui` (${item.change48 > 0 ? "+" : ""}${item.change48.toFixed(1)}% за 48 ч)`}
                        </span>
                        <span>{item.offers != null ? ui`${item.offers} лотов` : ""}</span>
                    </div>
                </>
            )}
            <div className="pt-row">
                <span>{ui("Торговцу")}{item.trader && traders[item.trader] ? ` (${traders[item.trader].name})` : ""}</span>
                <b>{rub(item.traderPrice)}</b>
            </div>
            {a.fleaPrice != null && (
                <div className={"pt-advice is-" + a.best}>
                    {a.best === "flea" ? (
                        <>
                            {ui("Выставить за")} <b>{rub(a.fleaPrice)}</b>
                            <br />
                            {ui("чистыми")} {rub(a.fleaNet)} {ui("(комиссия")} {rub(a.fee)})
                        </>
                    ) : (
                        <>{ui("Выгоднее продать торговцу:")} {rub(a.traderPrice)}</>
                    )}
                </div>
            )}
            <div className="pt-row muted">
                <span>{ui("за клетку")}</span>
                <span>{rub(a.perSlot)}</span>
            </div>
        </div>
    );
}
