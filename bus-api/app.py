import html
import re
import unicodedata
from datetime import datetime, timedelta, timezone

import requests
from bs4 import BeautifulSoup
from flask import Flask, jsonify

app = Flask(__name__)
app.json.ensure_ascii = False

JST = timezone(timedelta(hours=9))
TARGET_ROUTE_NUMBER = "83"
OFFICIAL_BUS_URL = "https://rinkobus.bus-navigation.jp/wgsys/wgp/bus.htm"
JOURNEYS = (
    ("南加瀬交番前", "新川崎駅"),
    ("新川崎駅", "江川町"),
)


@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return response


def is_target_route(route_name):
    normalized_name = unicodedata.normalize("NFKC", route_name).strip()
    return re.search(rf"(?<!\d){TARGET_ROUTE_NUMBER}$", normalized_name) is not None


def fetch_journey(from_stop, to_stop):
    params = {
        "tabName": "searchTab",
        "selectedLandmarkCatCd": "",
        "selectfiftySoundCharacter": "",
        "from": from_stop,
        "fromType": "",
        "to": to_stop,
        "toType": "1",
        "locale": "ja",
        "fromlat": "",
        "fromlng": "",
        "tolat": "",
        "tolng": "",
        "fromSignpoleKey": "",
        "routeLayoutCd": "",
        "bsid": "1",
        "fromBusStopCd": "",
        "toBusStopCd": "",
        "mapFlag": "false",
        "existYn": "N",
        "routeKey": "",
        "nextDiagramFlag": "0",
        "diaRevisedDate": "",
        "searchDate": "",
        "searchTime": "",
        "fromBusStopKey": "",
        "toBusStopKey": "",
        "tramSearchFlg": "",
    }
    response = requests.get(
        OFFICIAL_BUS_URL,
        params=params,
        headers={"Cache-Control": "no-cache", "Pragma": "no-cache"},
        timeout=30,
    )
    response.raise_for_status()
    response.encoding = "utf-8"

    now = datetime.now(JST)
    buses = []
    soup = BeautifulSoup(response.text, "html.parser")
    for card in soup.select("div.route_box"):
        route_link = card.find(
            onclick=re.compile(
                re.escape(
                    f"checkRollsignName('N','{from_stop}','{to_stop}'"
                )
            )
        )
        if route_link is None:
            continue

        route_element = route_link.find("font")
        if route_element is None:
            continue
        route_name = html.unescape(route_element.get_text(" ", strip=True))
        if not is_target_route(route_name):
            continue

        text = re.sub(r"\s+", " ", card.get_text(" ", strip=True))
        scheduled_times = re.findall(
            r"予定時刻\s*([0-9]{2}:[0-9]{2})", text
        )
        predicted_departures = re.findall(
            r"発車予測\s*([0-9]{2}:[0-9]{2})", text
        )
        predicted_arrivals = re.findall(
            r"到着予測\s*([0-9]{2}:[0-9]{2})", text
        )
        if not scheduled_times:
            continue

        scheduled_departure = scheduled_times[0]
        predicted_departure = (
            predicted_departures[0]
            if predicted_departures
            else scheduled_departure
        )
        hour, minute = map(int, predicted_departure.split(":"))
        departure_datetime = now.replace(
            hour=hour, minute=minute, second=0, microsecond=0
        )
        if departure_datetime < now - timedelta(minutes=1):
            departure_datetime += timedelta(days=1)
        wait_seconds = int((departure_datetime - now).total_seconds())
        if wait_seconds < 0:
            continue

        destination_match = re.search(r"([^\s]+)\s+行き", text)
        delay_minutes = (
            (
                datetime.strptime(predicted_departure, "%H:%M")
                - datetime.strptime(scheduled_departure, "%H:%M")
            ).total_seconds()
            / 60
        )
        if delay_minutes > 720:
            delay_minutes -= 1440
        elif delay_minutes < -720:
            delay_minutes += 1440

        buses.append(
            {
                "route": route_name,
                "destination": (
                    destination_match.group(1)
                    if destination_match
                    else to_stop
                ),
                "scheduled_departure": scheduled_departure,
                "predicted_departure": predicted_departure,
                "scheduled_arrival": (
                    scheduled_times[1] if len(scheduled_times) > 1 else None
                ),
                "predicted_arrival": (
                    predicted_arrivals[0] if predicted_arrivals else None
                ),
                "wait_seconds": wait_seconds,
                "wait_minutes": round(wait_seconds / 60),
                "delay_minutes": round(delay_minutes),
                "realtime": bool(predicted_departures),
            }
        )

    buses.sort(key=lambda bus: bus["wait_minutes"])
    return {"from_stop": from_stop, "to_stop": to_stop, "buses": buses}


@app.get("/")
def home():
    return jsonify({"service": "Bus API", "status": "ok"})


@app.get("/healthz")
def health():
    return jsonify({"status": "ok"})


@app.get("/api/bus")
def bus():
    journeys = [
        fetch_journey(from_stop, to_stop)
        for from_stop, to_stop in JOURNEYS
    ]
    response = jsonify(
        {
            "provider": "Rinko Bus NAVI",
            "updated_at": datetime.now(JST).isoformat(timespec="seconds"),
            "journeys": journeys,
        }
    )
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response


@app.errorhandler(requests.RequestException)
def handle_upstream_error(error):
    response = jsonify(
        {"error": "公式バス情報を取得できませんでした", "detail": str(error)}
    )
    response.status_code = 502
    response.headers["Cache-Control"] = "no-store"
    return response
