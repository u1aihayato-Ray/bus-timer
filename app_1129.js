const API_URL = "https://bus-api-avon-4dwp.onrender.com/api/bus";
const REFRESH_INTERVAL_MS = 30_000;

const container = document.getElementById("busContainer");
const refreshButton = document.getElementById("refreshBtn");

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

        row.appendChild(
            createTextElement(
                "div",
                isUrgent ? "time urgent" : "time",
                `あと ${bus.wait_minutes} 分`
            )
        );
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
            row.appendChild(
                createTextElement("small", "", "リアルタイム予測なし")
            );
        } else if (bus.delay_minutes !== 0) {
            row.appendChild(
                createTextElement(
                    "small",
                    "",
                    bus.delay_minutes > 0
                        ? `約${bus.delay_minutes}分遅れ`
                        : `約${Math.abs(bus.delay_minutes)}分早着`
                )
            );
        }

        card.appendChild(row);
    });

    return card;
}

async function renderBusInfo() {
    refreshButton.disabled = true;
    container.replaceChildren(
        createTextElement("p", "", "臨港バス公式情報を取得中...")
    );

    try {
        const response = await fetch(API_URL, { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`APIエラー: HTTP ${response.status}`);
        }

        const data = await response.json();
        container.replaceChildren();
        data.journeys.forEach(journey => {
            container.appendChild(renderJourney(journey));
        });
        container.appendChild(
            createTextElement(
                "small",
                "updated-at",
                `公式情報の取得: ${new Date(data.updated_at).toLocaleTimeString("ja-JP")}`
            )
        );
    } catch (error) {
        console.error("バス情報の取得に失敗しました:", error);
        container.replaceChildren(
            createTextElement(
                "p",
                "error",
                `情報を取得できませんでした。${error.message}`
            )
        );
    } finally {
        refreshButton.disabled = false;
    }
}

refreshButton.addEventListener("click", renderBusInfo);
renderBusInfo();
window.setInterval(renderBusInfo, REFRESH_INTERVAL_MS);
