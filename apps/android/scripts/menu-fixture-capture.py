#!/usr/bin/env python3
"""Capture the Android Chat actions menu for PR 220992 (head 2d3f3a4).

Runs the debug build in the screenshot-fixture Chat scene, opens the Chat
actions menu, and captures the menu at the requested locale/font arms.
Every frame writes the raw PNG plus the UIAutomator tree so the reviewer can
read the rendered label text next to the pixels.

Usage:
  menu-fixture-capture.py <adb> <serial> <dest-dir> <expected-label> <other-label> "<arm ...>"
  arm format: locale:fontscale  (e.g. en-US:1.0)
"""

import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

adb, serial, destination, expected_label, other_label, arms_raw = sys.argv[1:7]
out = pathlib.Path(destination)
out.mkdir(parents=True, exist_ok=True)
package = "ai.openclaw.app.debug"
activity = f"{package}/ai.openclaw.app.MainActivity"


def run(*args, check=True):
    return subprocess.run(
        [adb, "-s", serial, *args], capture_output=True, text=True, check=check
    )


def sh(*args):
    return run("shell", *args).stdout


def dump_tree(path):
    raw = run("exec-out", "uiautomator", "dump", "/dev/tty", check=False).stdout
    path.write_text(raw)
    if "<?xml" not in raw or "</hierarchy>" not in raw:
        return None
    xml = raw[raw.index("<?xml"): raw.rindex("</hierarchy>") + len("</hierarchy>")]
    try:
        return ET.fromstring(xml)
    except ET.ParseError:
        return None


def find(root, label):
    for node in root.iter("node"):
        if label in (node.get("text"), node.get("content-desc")):
            return node
    return None


def wait_for(label, timeout=90):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        root = dump_tree(out / "last-ui-dump.xml")
        node = find(root, label) if root is not None else None
        if node is not None:
            return node
        time.sleep(0.5)
    raise RuntimeError(f"timed out waiting for {label!r}")


def tap(node):
    left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
    sh("input", "tap", str((left + right) // 2), str((top + bottom) // 2))


def set_app_locale(tag):
    """Set the app-level locale (not the system locale)."""
    run("shell", "cmd", "locale", "set-app-locales", package, "--user", "0", tag, check=False)
    time.sleep(2)
    shown = run("shell", "cmd", "locale", "get-app-locales", package, "--user", "0", check=False).stdout.strip()
    print(f"{tag}: get-app-locales -> {shown}")


def set_font_scale(scale):
    sh("settings", "put", "system", "font_scale", str(scale))
    # The broadcast can race the framework restart; the setting is already
    # persisted, so a non-zero exit here is not fatal.
    run("shell", "am", "broadcast", "-a", "android.intent.action.CONFIGURATION_CHANGED", check=False)
    time.sleep(3)


def open_menu():
    sh("am", "force-stop", package)
    sh("input", "keyevent", "224")
    sh("wm", "dismiss-keyguard")
    run(
        "shell", "am", "start", "-W", "-n", activity,
        "--ez", "openclaw.screenshotMode", "true",
        "--es", "openclaw.screenshotScene", "chat",
    )
    wait_for("Mermaid diagram")
    time.sleep(1.5)
    tap(wait_for("Chat actions"))
    time.sleep(1.5)


def capture(name):
    raw = out / f"{name}.png"
    with open(raw, "wb") as handle:
        subprocess.run(
            [adb, "-s", serial, "exec-out", "screencap", "-p"],
            stdout=handle, check=True,
        )
    dump_tree(out / f"{name}.xml")
    print(f"captured {raw}")


def rendered_labels(name):
    """Return the exact text/content-desc values rendered in this frame."""
    tree = out / f"{name}.xml"
    text = tree.read_text() if tree.exists() else ""
    return {v for v in re.findall(r'(?:text|content-desc)="([^"]*)"', text)}


def assert_row(name):
    labels = rendered_labels(name)
    if expected_label not in labels:
        raise RuntimeError(f"{name}: expected label {expected_label!r} missing; saw {sorted(l for l in labels if 'Chat' in l or 'hat' in l)}")
    if other_label in labels:
        raise RuntimeError(f"{name}: retired label {other_label!r} still rendered")
    print(f"{name}: expected present, retired absent")


arms = [arm.split(":") for arm in arms_raw.split() if arm]
for locale, font in arms:
    name = f"{locale.replace('-', '_').lower()}-{font.replace('.', '_')}"
    print(f"--- arm {name} (locale={locale} font={font}) ---")
    if locale.lower().startswith("en"):
        # English is the base resources; clearing the app override keeps the
        # arm on the default locale instead of a stale override.
        run("shell", "cmd", "locale", "set-app-locales", package, "--user", "0", "--reset", check=False)
        time.sleep(2)
        shown = run("shell", "cmd", "locale", "get-app-locales", package, "--user", "0", check=False).stdout.strip()
        print(f"{locale}: get-app-locales -> {shown} (base resources)")
    else:
        set_app_locale(locale)
    set_font_scale(font)
    open_menu()
    capture(f"{name}-chat")
    capture(f"{name}-menu")
    assert_row(f"{name}-menu")

print("ALL ARMS PASSED")
