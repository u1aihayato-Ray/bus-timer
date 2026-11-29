async function renderBusInfo() {

    const container =
        document.getElementById("busContainer");

    const response = await fetch(
        "https://bus-api-avon.onrender.com/api/bus"
    );

    const data = await response.json();

    let html = `
        <div class="stop-card">
            <div class="stop-name">
                ${data.stop}
            </div>
    `;

    data.buses.forEach(bus => {

        html += `
            <div class="route">
                <b>${bus.route}</b>
                → ${bus.destination}<br>

                あと ${bus.remaining} 分

                （${bus.departureTime}）
            </div>
        `;

    });

    html += "</div>";

    container.innerHTML = html;
}