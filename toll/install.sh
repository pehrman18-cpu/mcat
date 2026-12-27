#!/bin/bash
# Run on a Mac. Downloads the Scroll Toll shortcuts, signs them with Apple's `shortcuts` tool and puts them in a Desktop folder.
# It changes nothing else. You add each shortcut yourself by double-clicking it.
set -euo pipefail
main() {
  local base="${1:-https://pehrman18-cpu.github.io/mcat/toll}" out="$HOME/Desktop/Scroll Toll Shortcuts" tmp key name ok=0 bad=0
  if ! command -v shortcuts >/dev/null; then echo "This needs a Mac with macOS 12 or later."; exit 1; fi
  tmp="$(mktemp -d)"; mkdir -p "$out"; curl -fsSL "$base/shortcuts/list.txt" -o "$tmp/list.txt"
  while IFS='|' read -r key name; do
    curl -fsSL "$base/shortcuts/$key.shortcut" -o "$tmp/$name.shortcut" </dev/null
    if shortcuts sign --mode anyone --input "$tmp/$name.shortcut" --output "$out/$name.shortcut" </dev/null 2>"$tmp/err.txt" && [ -s "$out/$name.shortcut" ]; then echo "Ready: $name"; ok=$((ok + 1))
    else echo "Could not sign: $name"; cat "$tmp/err.txt"; bad=$((bad + 1)); fi
  done < "$tmp/list.txt"
  echo; echo "$ok ready, $bad failed."
  if [ "$ok" -gt 0 ]; then echo "Double-click Toll Unlock first, then the apps you want to limit."; open "$out"; else echo "Check that this Mac is signed in to iCloud, then try again."; exit 1; fi
}
main "$@"
