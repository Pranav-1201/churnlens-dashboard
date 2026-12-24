"""load_test.py - can the scoring service carry a small crowd? (roadmap Phase 7)

    python scripts/load_test.py http://127.0.0.1:8000

Start the API with CHURNLENS_ENV=production and CHURNLENS_TRUSTED_PROXIES=1: every request
then claims its own address, as different visitors would, and the request limit (DEC-020)
stays switched on. Only for a server of your own: a real host overwrites that header.
Exits with 1 if a request fails, the slowest 5% are too slow, or the limit does not work.
"""
import json
import sys
import threading
import time
import urllib.error
import urllib.request

VISITORS = 20         # at the same time, each asking again as soon as it is answered
SECONDS = 15
SLOWEST_5_PERCENT = 1.0  # seconds
LIMIT_PROBE = 260     # more than twice the limit, so that a window edge cannot hide it


def score(base: str, address: str) -> tuple[int, float]:
    body = json.dumps({"tenure": 5, "MonthlyCharges": 80.5, "TotalCharges": 402.5}).encode()
    request = urllib.request.Request(
        f"{base}/predict", body, {"Content-Type": "application/json", "X-Forwarded-For": address})
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            json.load(response)
            status = response.status
    except urllib.error.HTTPError as e:
        status = e.code
    except OSError:
        status = 0
    return status, time.perf_counter() - start


def crowd(base: str) -> list[tuple[int, float]]:
    answers: list[tuple[int, float]] = []
    end = time.perf_counter() + SECONDS

    def visitor(n: int):
        i = 0
        while time.perf_counter() < end:
            answers.append(score(base, f"10.{n}.{i // 250}.{i % 250 + 1}"))
            i += 1

    threads = [threading.Thread(target=visitor, args=(n,)) for n in range(VISITORS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return answers


def main(base: str) -> int:
    for _ in range(3):
        score(base, "10.200.0.1")  # the first request loads the model
    answers = crowd(base)
    failed = [status for status, _ in answers if status != 200]
    times = sorted(seconds for _, seconds in answers)
    middle, slow = times[len(times) // 2], times[int(len(times) * 0.95)]
    print(f"{VISITORS} visitors for {SECONDS} s: {len(answers)} answers, {len(answers) / SECONDS:.0f} per second, "
          f"{len(failed)} failed; half within {middle * 1000:.0f} ms, 95% within {slow * 1000:.0f} ms, "
          f"slowest {times[-1] * 1000:.0f} ms")
    limited = sum(score(base, "10.201.0.1")[0] == 429 for _ in range(LIMIT_PROBE))
    print(f"one visitor asking {LIMIT_PROBE} times: refused {limited} times")
    return int(bool(failed) or slow > SLOWEST_5_PERCENT or limited == 0)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1].rstrip("/")))
