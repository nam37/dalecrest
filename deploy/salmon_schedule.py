"""One scheduled window for the 18th Dalecrest Salmon Festival. Times in server logs are local."""
import json
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

START = int(datetime.fromisoformat("2026-12-15T23:50:00-05:00").timestamp())
TITLE = "18th Annual Dalecrest Salmon Festival"
CLOSE = 159600  # 19 November 1312, 20:00. The committed minute that closes the gathering.
STATE = Path("/var/lib/dalecrest-salmon-2026")
HISTORY = Path("/var/lib/dalecrest-admin/clock-changes.ndjson")
HELPER = ["/usr/bin/sudo", "-n", "--", "/usr/local/sbin/dalecrest-set-clock"]


def clock():
    data = json.loads(subprocess.check_output(HELPER + ["status"], timeout=30))["clock"]
    if not isinstance(data["minute"], int) or not data.get("mode"):
        raise RuntimeError("No recognized clock reading yet")
    return data


def operator_change():
    # The panel owns this journal. Never write to it or overwrite a later operator choice.
    latest = None
    for line in HISTORY.read_text().splitlines():
        if line.strip():
            entry = json.loads(line)
            if entry.get("status") == "verified":
                latest = entry["id"]
    return latest


def save(name, phase, minute, operator):
    row = dict(phase=phase, minute=minute, at=int(time.time()), operator=operator)
    path = STATE / (name + ".tmp")
    with path.open("w") as stream:
        json.dump(row, stream)
        stream.flush()
        os.fsync(stream.fileno())
    path.replace(STATE / name)
    print(f"Village minute {minute}: {phase}", flush=True)


def step():
    if (STATE / "complete").exists() or time.time() < START:
        return
    record = STATE / "progress"
    prior = json.loads(record.read_text()) if record.exists() else {}
    phase = prior.get("phase", "scheduled")
    operator = operator_change()
    c = clock()
    minute, mode = c["minute"], c["mode"]
    festival = c.get("festival") or {}
    if prior and operator != prior["operator"]:
        return save("complete", "operator changed the clock", minute, operator)

    if phase == "scheduled" or (phase == "starting" and mode == "day-night"):
        if minute >= CLOSE or festival.get("title") != TITLE:
            return save("complete", "festival closed or absent", minute, operator)
        if mode != "day-night":
            return save("complete", "baseline changed", minute, operator)
        # Record intent before changing pace, so a restart after the helper succeeds is safe.
        save("progress", "starting", minute, operator)
        subprocess.run(HELPER + ["real-time", "day-night"], check=True)
        save("progress", "watching", minute, operator)
        return 0

    if mode != "real-time":
        outcome = "restored" if phase == "restoring" and mode == "day-night" else "pace changed externally"
        return save("complete", outcome, minute, operator)
    if phase == "starting":
        save("progress", "watching", minute, operator)
    if minute >= CLOSE:
        save("progress", "restoring", minute, operator)
        subprocess.run(HELPER + ["day-night", "real-time"], check=True)
        return save("complete", "restored", minute, operator)

    # The local projection tells us when to check, never when to restore.
    end = festival.get("windows", {}).get("real-time", {}).get("end")
    delay = end / 1000 - time.time() if end else (CLOSE - minute - 1) * 60
    return max(1, min(600, delay))


def main():
    if sys.argv[1:] == ["--check"]:
        c = clock()
        operator_change()
        if (c["mode"] != "day-night" or c["minute"] >= CLOSE or
                c.get("festival", {}).get("title") != TITLE or time.time() >= START):
            raise RuntimeError("Unexpected clock, festival, or date")
        print("Read-only preflight", c["mode"], c["minute"], TITLE, "start", START, "close", CLOSE)
        return
    if sys.argv[1:]:
        raise SystemExit("Unexpected arguments")
    while True:
        delay = step()
        if delay is None:
            return
        time.sleep(delay)


if __name__ == "__main__":
    main()
