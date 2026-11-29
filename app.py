from flask import Flask, jsonify
from flask_cors import CORS

app = Flask(__name__)
app.json.ensure_ascii = False
CORS(app)

@app.route("/")
def home():
    return "Bus API Running"

@app.route("/api/bus")
def bus():

    return jsonify({
        "stop": "南加瀬交番前",
        "buses": [
            {
                "route": "川83",
                "destination": "新川崎駅",
                "remaining": 5,
                "departureTime": "11:35"
            },
            {
                "route": "川83",
                "destination": "新川崎駅",
                "remaining": 24,
                "departureTime": "11:54"
            }
        ]
    })