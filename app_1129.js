const API_URL = "https://bus-api-avon-4dwp.onrender.com/api/bus";
const REFRESH_INTERVAL_MS = 30_000;
const LOCAL_DATA_KEY = "bus-timer-last-response-v1";

const container = document.getElementById("busContainer");
const refreshButton = document.getElementById("refreshBtn");
let isFetching = false;

function createTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) {
        element.className = className;
    }
    element.textContent = text;
    return element;
}

function renderJourney(journey) {
    const card = document.createElement("section");
    card.className = "stop-card";
    card.appendChild(
        createTextElement(
            "h2",
            "stop-name",
            `${journey.from_stop} → ${journey.to_stop}`
        )
    );

    if (journey.buses.length === 0) {
        card.appendChild(
            createTextElement("p", "route", "60分以内に対象便はありません")
        );
        return card;
    }

    const nextBuses = journey.buses
        .slice()
        .sort((a, b) => a.wait_minutes - b.wait_minutes)
        .slice(0, 2);

    nextBuses.forEach(bus => {
        const row = document.createElement("article");
        row.className = "route";
        const isUrgent = Number.isFinite(bus.wait_seconds)
            ? bus.wait_seconds < 10 * 60
            : bus.wait_minutes < 10;

        const timeRow = document.createElement("div");
        timeRow.className = "time-row";
        timeRow.appendChild(
            createTextElement(
                "span",
                isUrgent ? "time wait-time urgent" : "time wait-time",
                `あと ${bus.wait_minutes} 分`
            )
        );
        if (bus.realtime && bus.delay_minutes > 0) {
            timeRow.appendChild(
                createTextElement(
                    "span",
                    "time delay-time",
                    `（約${bus.delay_minutes}分遅れ）`
                )
            );
        } else if (bus.realtime && bus.delay_minutes < 0) {
            timeRow.appendChild(
                createTextElement(
                    "span",
                    "time delay-time",
                    `（約${Math.abs(bus.delay_minutes)}分早着）`
                )
            );
        }
        row.appendChild(timeRow);
        row.appendChild(
            createTextElement(
                "div",
                "",
                `発車予測 ${bus.predicted_departure}（定刻 ${bus.scheduled_departure}）`
            )
        );

        if (bus.predicted_arrival) {
            const scheduledArrival = bus.scheduled_arrival
                ? `（定刻 ${bus.scheduled_arrival}）`
                : "";
            row.appendChild(
                createTextElement(
                    "div",
                    "",
                    `到着予測 ${bus.predicted_arrival}${scheduledArrival}`
                )
            );
        }

        if (!bus.realtime) {
            row.appendChild(createTextElement("small", "", "リアルタイム予測なし"));
        }

        card.appendChild(row);
    });

    return card;
}

function renderBusData(data, statusText = "") {
    container.replaceChildren();
    data.journeys.forEach((journey, index) => {
        if (index > 0) {
            container.appendChild(
                createTextElement(
                    "div",
                    "journey-separator",
                    "ーーーーーーーーーーーーー"
                )
            );
        }
        container.appendChild(renderJourney(journey));
    });
    container.appendChild(
        createTextElement(
            "small",
            "updated-at",
            `公式情報の取得: ${new Date(data.updated_at).toLocaleTimeString("ja-JP")}`
        )
    );
    if (statusText) {
        container.appendChild(createTextElement("small", "load-status", statusText));
    }
}

function showSavedBusData() {
    try {
        const saved = localStorage.getItem(LOCAL_DATA_KEY);
        if (!saved) {
            return false;
        }

        const data = JSON.parse(saved);
        if (!data || !Array.isArray(data.journeys) || !data.updated_at) {
            throw new Error("保存されたバス情報の形式が不正です");
        }
        renderBusData(data, "保存済み情報を表示中・最新情報を確認しています");
        return true;
    } catch (error) {
        console.warn("保存済みバス情報を読み込めません:", error);
        localStorage.removeItem(LOCAL_DATA_KEY);
        return false;
    }
}

async function renderBusInfo() {
    if (isFetching) {
        return;
    }
    isFetching = true;
    refreshButton.disabled = true;
    const hasDisplayedData = container.querySelector(".stop-card") !== null;
    if (!hasDisplayedData) {
        container.replaceChildren(
            createTextElement("p", "", "臨港バス公式情報を取得中...")
        );
    }

    try {
        const response = await fetch(API_URL, { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`APIエラー: HTTP ${response.status}`);
        }

        const data = await response.json();
        renderBusData(data);
        try {
            localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
        } catch (error) {
            console.warn("バス情報を端末に保存できません:", error);
        }
    } catch (error) {
        console.error("バス情報の取得に失敗しました:", error);
        if (hasDisplayedData) {
            container.appendChild(
                createTextElement(
                    "small",
                    "error",
                    `最新情報を取得できませんでした: ${error.message}`
                )
            );
        } else {
            container.replaceChildren(
                createTextElement(
                    "p",
                    "error",
                    `情報を取得できませんでした。${error.message}`
                )
            );
        }
    } finally {
        isFetching = false;
        refreshButton.disabled = false;
    }
}

refreshButton.addEventListener("click", renderBusInfo);
showSavedBusData();
renderBusInfo();
window.setInterval(renderBusInfo, REFRESH_INTERVAL_MS);
