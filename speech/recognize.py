"""Internal speech recognition. Accept only short, 16 kHz mono PCM clips."""
import json
from http.server import HTTPServer, BaseHTTPRequestHandler
from vosk import Model, KaldiRecognizer, SetLogLevel

SetLogLevel(-1)
model = Model("vosk-model-small-en-us-0.15")


class Transcribe(BaseHTTPRequestHandler):
    def do_POST(self):
        size = int(self.headers.get("Content-Length", "0"))
        if self.path != "/transcribe" or size < 3200 or size > 384000 or size % 2:
            return self.send_error(400)
        self.connection.settimeout(6)
        decoder = KaldiRecognizer(model, 16000)
        decoder.AcceptWaveform(self.rfile.read(size))
        text = json.loads(decoder.FinalResult())["text"]
        data = json.dumps({"text": text[:300]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


HTTPServer(("0.0.0.0", 8080), Transcribe).serve_forever()
