#!/usr/bin/env python3
"""Capture the Android Chat actions menu from the app's own screenshot fixture.

Runs the debug build in the Chat screenshot scene, which renders a local fixture
agent instead of contacting a Gateway, opens the Chat actions menu, and captures
it per locale and font scale. Each frame keeps the raw PNG plus the UIAutomator
tree so the rendered label text can be read next to the pixels.
"""

import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

adb, serial, destination, expected_label, other_label = sys.argv[1:6]
arms = sys.argv[6].split() if len(sys.argv) > 6 else ["en-US:1.0"]
output = pathlib.Path(destination)
output.mkdir(parents=True, exist_ok=True)
package = "ai.openclaw.app.debug"
activity = f"{package}/ai.openclaw.app.MainActivity"


def run(*args, check=True):
    return subprocess.run(
        [adb, "-s", serial, *args], capture_output=True, text=True, check=check
    )


def tree():
    raw = run("exec-out", "uiautomator", "dump", "/dev/tty", check=False).stdout
    start = raw.find("<?xml")
    end = raw.rfind("</hierarchy>")
    if start < 0 or end < start:
        return None, raw
    try:
        return ET.fromstring(raw[start:end + len("</hierarchy>")]), raw
    except ET.ParseError:
        return None, raw


def find(root, label):
    return next(
        (n for n in root.iter("node")
         if label in (n.get("text"), n.get("content-desc"))),
        None,
    )


def wait_for(label, timeout=120):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        root, raw = tree()
        if root is not None and find(root, label) is not None:
            return root
        time.sleep(1)
    raise RuntimeError(f"UI did not reach {label!r}")


def tap(label):
    root = wait_for(label)
    node = find(root, label)
    left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
    run("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))


def capture(name):
    _, raw = tree()
    (output / f"{name}.xml").write_text(raw)
    png = subprocess.run(
        [adb, "-s", serial, "exec-out", "screencap", "-p"], capture_output=True
    ).stdout
    (output / f"{name}.png").write_bytes(png)
    print(f"captured {name} ({len(png)} bytes)", flush=True)


for arm in arms:
    locale, font = arm.split(":")
    case = f"{locale}-{font}".replace(".", "_")
    applied = run("shell", "cmd", "locale", "set-app-locales", package,
                  "--user", "0", "--locales", locale, check=False)
    print(f"{case}: set-app-locales -> {(applied.stdout + applied.stderr).strip()}", flush=True)
    readback = run("shell", "cmd", "locale", "get-app-locales", package,
                   "--user", "0", check=False)
    print(f"{case}: get-app-locales -> {(readback.stdout + readback.stderr).strip()}", flush=True)
    run("shell", "settings", "put", "system", "font_scale", font)
    time.sleep(2)
    run("shell", "am", "force-stop", package)
    run("shell", "am", "start", "-W", "-n", activity,
        "--ez", "openclaw.screenshotMode", "true",
        "--es", "openclaw.screenshotScene", "chat")
    # The Chat scene settles on the rendered Mermaid diagram.
    wait_for("Mermaid diagram")
    time.sleep(2)
    capture(f"{case}-chat")
    tap("Chat actions")
    # The opened menu replaces the header control in the accessibility tree, so wait
    # for a row instead of the control that opened it.
    root = wait_for(expected_label)
    if find(root, expected_label) is None:
        raise RuntimeError(f"{case}: expected row {expected_label!r} missing")
    if find(root, other_label) is not None:
        raise RuntimeError(f"{case}: retired row {other_label!r} still visible")
    capture(f"{case}-menu")
    print(f"{case}: expected present, retired absent", flush=True)
