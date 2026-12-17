import json
import unittest

from backend.api.handler import handler


class HealthTest(unittest.TestCase):
    def test_health(self):
        response = handler({"version": "2.0", "routeKey": "GET /health"}, None)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(response["headers"]["Content-Type"], "application/json")
        self.assertEqual(json.loads(response["body"]), {"status": "ok"})
