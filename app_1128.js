// =====================
// お気に入り設定（出発地・目的地・対象系統）
// =====================
const favoriteRoutes = [
    {
        from: "南加瀬交番前",
        to: "川崎駅西口",
        routes: ["川83"]
    },
    {
        from: "新川崎駅",
        to: "川崎駅西口",
        routes: ["川83"]
    }
];

// =====================
// 臨港バスナビからHTMLを取得してパース
// =====================
async function fetchStopBusInfo(fromStop, toStop, targetRoutes) {
    // 検索URLの組み立て
    const params = new URLSearchParams({
        tabName: "searchTab",
        from: fromStop,
        fromType: "1",
        to: toStop,
        toType: "1",
        locale: "ja",
        bsid: "1"
    });

    const url = `https://rinkobus.bus-navigation.jp/wgsys/wgp/bus.htm?${params.toString()}`;

    // credentials: "include" でセッションCookieを維持
    const response = await fetch(url, {
        method: "GET",
        credentials: "include"
    });

    if (!response.ok) {
        throw new Error(`HTTPエラー: ${response.status}`);
    }

    const htmlText = await response.text();
    const doc = new DOMParser().parseFromString(htmlText, "text/html");

    const buses = [];

    // 検索結果の各便ブロック（テーブル行やカード要素）を走査
    // ※臨港バスナビのHTML構造に合わせてテキストから各項目を抽出
    const rows = doc.querySelectorAll("table tr");

    rows.forEach(row => {
        const text = row.innerText || row.textContent;
        if (!text.includes("発車予測") || !text.includes("到着予測")) {
            return;
        }

        // 1. 系統名の抽出と半角正規化（例: "川８３" -> "川83"）
        const routeMatch = text.match(/([川横元杉鶴綱日]+[\s ]*[０-９0-9]+)/);
        if (!routeMatch) return;

        const normalizedRoute = routeMatch[1]
            .replace(/[\s ]/g, "")
            .replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));

        // お気に入り系統フィルタ
        if (targetRoutes.length > 0 && !targetRoutes.includes(normalizedRoute)) {
            return;
        }

        // 2. 発車予測・到着予測の抽出（例: "発車予測 13:23" / "到着予測 14:01"）
        const depMatch = text.match(/発車予測[\s ]*([0-9]{1,2}:[0-9]{2})/);
        const arrMatch = text.match(/到着予測[\s ]*([0-9]{1,2}:[0-9]{2})/);

        if (depMatch) {
            buses.push({
                route: normalizedRoute,
                destination: toStop,
                departureTime: depMatch[1], // 乗車停留所の発車予測
                arrivalTime: arrMatch ? arrMatch[1] : "--:--" // 降車停留所の到着予測
            });
        }
    });

    return {
        stop: fromStop,
        buses: buses
    };
}

// =====================
// ユーティリティ関数
// =====================
function getTimeString() {
    return new Date().toLocaleTimeString("ja-JP", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getColor(minutes) {
    if (minutes <= 3) return "#d32f2f";   // 赤
    if (minutes <= 10) return "#ff9800";  // オレンジ
    return "#1565c0";                     // 青
}

function calcRemainingMinutes(targetTime) {
    if (!targetTime || !targetTime.includes(":")) return 0;

    const now = new Date();
    const [h, m] = targetTime.split(":").map(Number);

    const target = new Date();
    target.setHours(h, m, 0, 0);

    // 日跨ぎ（23時台に0時台のバスを見るケース）の補正
    if (target - now < -12 * 3600 * 1000) {
        target.setDate(target.getDate() + 1);
    }

    return Math.max(0, Math.round((target - now) / 60000));
}

// =====================
// 描画処理
// =====================
async function renderBusInfo() {
    const container = document.getElementById("busContainer");

    try {
        // お気に入り登録した全停留所を並列で取得
        const results = await Promise.all(
            favoriteRoutes.map(item =>
                fetchStopBusInfo(item.from, item.to, item.routes)
            )
        );

        container.innerHTML = "";

        results.forEach(stopData => {
            const card = document.createElement("div");
            card.className = "stop-card";

            let html = `<div class="stop-name">${stopData.stop}</div>`;

            if (stopData.buses.length === 0) {
                html += `<div class="route">現在接近中の対象バスはありません</div>`;
            } else {
                // 発車予測時刻でソート（早い順）
                const sortedBuses = stopData.buses.sort((a, b) => {
                    const timeA = a.departureTime.split(":").map(Number);
                    const timeB = b.departureTime.split(":").map(Number);
                    const minA = timeA[0] * 60 + timeA[1];
                    const minB = timeB[0] * 60 + timeB[1];
                    return minA - minB;
                });

                // 上位2個のみを表示
                sortedBuses.slice(0, 2).forEach(bus => {
                    // バス停に「あと何分で来るか」は乗車停留所の発車予測から計算
                    const remaining = calcRemainingMinutes(bus.departureTime);

                    html += `
                        <div class="route">
                            <div>
                                <strong>${bus.route}</strong> → ${bus.destination}
                            </div>
                            <div class="time" style="color:${getColor(remaining)}">
                                あと ${remaining} 分
                            </div>
                            <div class="arrival">
                                （${bus.departureTime} 発車予測 ）
                            </div>
                        </div>
                    `;
                });
            }

            html += `
                <div style="margin-top:12px; color:gray; font-size:0.9rem;">
                    更新 ${getTimeString()}
                </div>
            `;

            card.innerHTML = html;
            container.appendChild(card);
        });

    } catch (error) {
        console.error("取得エラー:", error);
        container.innerHTML = `
            <div style="color:#d32f2f; padding:12px;">
                データの取得に失敗しました（CORS制限または通信エラー）。<br>
                <small>${error.message}</small>
            </div>
        `;
    }
}

// =====================
// イベントと定期実行
// =====================
document.getElementById("refreshBtn").addEventListener("click", renderBusInfo);

renderBusInfo();
setInterval(renderBusInfo, 30000);