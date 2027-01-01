#!/usr/bin/env bash
# Joue le scénario sur l'émulateur déjà démarré. Arguments : l'APK et le dossier des résultats.
set -uo pipefail
apk=$1
out=$2
mkdir -p "$out/captures"

node tests/android/server.js > "$out/serveur.log" 2>&1 &
server=$!
trap 'kill $server' EXIT
for _ in $(seq 60); do grep -q prêt "$out/serveur.log" && break; sleep 1; done
if ! grep -q prêt "$out/serveur.log"; then echo 'Le faux serveur ne démarre pas :'; cat "$out/serveur.log"; exit 1; fi

adb install -r "$apk"
adb logcat -c
flow=$PWD/tests/android/arbitrage.yaml
(cd "$out" && maestro test --debug-output maestro "$flow")
result=$?

adb exec-out screencap -p > "$out/captures/dernier-ecran.png"
adb logcat -d > "$out/logcat.txt"
echo '--- Plantages :'
adb logcat -d -b crash | tail -60 | tee "$out/plantages.txt"

status=$(curl -s "http://localhost:54399/rest/v1/matches?select=status" -H 'Accept: application/vnd.pgrst.object+json')
echo "Match dans la base : $status"
[[ $status == *'"status":"finished"'* ]] || result=1
exit $result
