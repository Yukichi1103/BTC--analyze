import math
import unittest

from research import walk_forward


class WalkForwardTests(unittest.TestCase):
    def test_future_prices_cannot_change_an_issued_forecast(self):
        closes = [100 * math.exp(i * 0.0003 + 0.07 * math.sin(i / 16)) for i in range(2400)]
        origin = 1900
        original, metrics = walk_forward(closes, 30)
        changed = [*closes[:origin + 1], *[price * 1.4 for price in closes[origin + 1:]]]
        revised, _ = walk_forward(changed, 30)
        for field in ("median", "lower", "upper", "crash", "reference"):
            self.assertEqual(original[origin][field], revised[origin][field])
        self.assertNotEqual(original[origin]["actual"], revised[origin]["actual"])
        self.assertGreater(metrics["samples"], 0)
        self.assertIsNone(original[len(closes) - 1]["actual"])
        self.assertLess(original[origin]["lower"], original[origin]["upper"])


if __name__ == "__main__":
    unittest.main()
