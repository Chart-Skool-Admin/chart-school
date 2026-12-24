"""Checks tools/stocks.py with made-up candles (no internet). Run: python3 tests/stocks_test.py"""
import datetime as dt, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "tools"))
import stocks

TODAY = dt.date(2027, 2, 1)      # a Monday, well after stocks-data.js was built
MISSING = dt.date(2027, 1, 29)   # the newest session, left out of the daily list as Yahoo sometimes does


def fake_fetch(ticker, interval, days):
    out, day = [], TODAY - dt.timedelta(days=days)
    while day < TODAY:
        if day.weekday() < 5:
            at = lambda h, m: int(dt.datetime(day.year, day.month, day.day, h, m, tzinfo=stocks.NY).timestamp())
            if interval == "1d":
                if day != MISSING:
                    out.append((at(0, 0), 100, 110, 90, 105, 1000))
            else:
                step = 60 if interval == "60m" else 30
                for i, mins in enumerate(range(570, 960, step)):
                    out.append((at(mins // 60, mins % 60), 100 + i, 102 + i, 99 - i, 101 + i, 10))
        day += dt.timedelta(days=1)
    return out


class Live(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        stocks.fetch, stocks.time.sleep = fake_fetch, lambda s: None
        cls.sets = {(s["s"], s["iv"]): s for s in stocks.build(**stocks.LIVE)}

    def days_back(self, iv):
        first = dt.datetime.fromtimestamp(self.sets["SPY", iv]["t0"] / 1000, dt.timezone.utc).date()
        return (TODAY - first).days

    def test_reaches_far_enough_back(self):
        self.assertGreaterEqual(self.days_back("30"), 55)
        self.assertLess(stocks.LIVE["days_30"], 60, "Yahoo refuses 30-minute candles older than 60 days")
        self.assertGreaterEqual(self.days_back("60"), 170)
        self.assertGreaterEqual(self.days_back("240"), 170)

    def test_missing_day_is_built_from_hourly(self):
        s = self.sets["SPY", "D"]
        last = s["b"][-1]
        self.assertEqual(dt.datetime.fromtimestamp((s["t0"] + last[0] * s["st"]) / 1000, dt.timezone.utc).date(), MISSING)
        self.assertEqual(last[1:], [100, 108, 93, 107, 70])

    def test_yahoos_own_days_are_kept(self):
        s = self.sets["SPY", "D"]
        self.assertTrue(all(b[1:] == [100, 110, 90, 105, 1000] for b in s["b"][:-1]))
        idx = [b[0] for b in s["b"]]
        self.assertEqual(idx, sorted(set(idx)))


if __name__ == "__main__":
    unittest.main()
