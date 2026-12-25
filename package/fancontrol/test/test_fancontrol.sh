#!/bin/bash
# Functional test harness for fancontrol (pwm_off / pwm_enable / write retries).
# Runs the daemon against a fake sysfs + fake uci, no hardware required.
# Usage: bash package/fancontrol/test/test_fancontrol.sh   (needs python3)
set -u
SCRIPT="$(cd "$(dirname "$0")/.." && pwd)/files/fancontrol"
ROOT=/tmp/fantest2
rm -rf "$ROOT"
mkdir -p "$ROOT/bin" "$ROOT/sys/class/hwmon/hwmon0" \
	"$ROOT/sys/class/thermal/thermal_zone0" "$ROOT/sys/class/thermal/thermal_zone1" "$ROOT/run"
HWM="$ROOT/sys/class/hwmon/hwmon0"
Z0="$ROOT/sys/class/thermal/thermal_zone0"
Z1="$ROOT/sys/class/thermal/thermal_zone1"
PWM="$HWM/pwm1"
EN="$HWM/pwm1_enable"
STATUS="$ROOT/run/status.json"

echo pwmfan > "$HWM/name"
echo 255 > "$PWM"
echo 1 > "$EN"
echo littlecore-thermal > "$Z0/type"
echo bigcore-thermal > "$Z1/type"
echo 35000 > "$Z0/temp"
echo 32000 > "$Z1/temp"

cat > "$ROOT/bin/uci" <<'EOF'
#!/bin/sh
[ "${1:-}" = "-q" ] && shift
[ "${1:-}" = "show" ] || exit 1
cat "$FANTEST_CFG"
EOF
chmod +x "$ROOT/bin/uci"

export PATH="$ROOT/bin:$PATH"
export FANTEST_CFG="$ROOT/cfg"
export FANCONTROL_HWMON_ROOT="$ROOT/sys/class/hwmon"
export FANCONTROL_THERMAL_ROOT="$ROOT/sys/class/thermal"
export FANCONTROL_STATUS_FILE="$STATUS"

PASS=0; FAIL=0
ok() { PASS=$((PASS+1)); echo "PASS: $1"; }
bad() { FAIL=$((FAIL+1)); echo "FAIL: $1"; }
check_eq() { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else bad "$1 (got '$2', expected '$3')"; fi; }
check_contains() { case "$2" in *"$3"*) ok "$1";; *) bad "$1 (got '$2', expected to contain '$3')";; esac; }

ENABLED=1; MODE=auto; MANUAL=off; ZONE=auto
TL=45; TM=52; TH=60; HYST=3; PL=100; PM=170; PH=255
POFF=1; PEN=2; RETRIES=3; INV=0; INT=2
write_cfg() {
	cat > "$FANTEST_CFG" <<EOF
fancontrol.main='fancontrol'
fancontrol.main.enabled='$ENABLED'
fancontrol.main.mode='$MODE'
fancontrol.main.manual_level='$MANUAL'
fancontrol.main.zone='$ZONE'
fancontrol.main.temp_low='$TL'
fancontrol.main.temp_med='$TM'
fancontrol.main.temp_high='$TH'
fancontrol.main.hysteresis='$HYST'
fancontrol.main.pwm_low='$PL'
fancontrol.main.pwm_med='$PM'
fancontrol.main.pwm_high='$PH'
fancontrol.main.pwm_off='$POFF'
fancontrol.main.pwm_enable='$PEN'
fancontrol.main.write_retries='$RETRIES'
fancontrol.main.invert='$INV'
fancontrol.main.interval='$INT'
EOF
}
reset_cfg() {
	ENABLED=1; MODE=auto; MANUAL=off; ZONE=auto
	TL=45; TM=52; TH=60; HYST=3; PL=100; PM=170; PH=255
	POFF=1; PEN=2; RETRIES=3; INV=0; INT=2
	write_cfg
}
reset_cfg

status_field() {
	python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); v=d.get(sys.argv[2]); print("" if v is None else v)' "$STATUS" "$1" 2>/dev/null
}
wait_field() {
	local f="$1" e="$2" n="${3:-60}" i=0
	while [ "$i" -lt "$n" ]; do
		if [ -f "$STATUS" ] && [ "$(status_field "$f")" = "$e" ]; then return 0; fi
		sleep 0.1; i=$((i+1))
	done
	return 1
}
run_once() { "$SCRIPT" once >/dev/null 2>&1; }

echo "=== 1. default off state uses pwm_off and keeps channel enabled ==="
run_once
check_eq "pwm1 written" "$(cat "$PWM")" "1"
check_eq "pwm1_enable written" "$(cat "$EN")" "2"
check_eq "state" "$(status_field state_name)" "off"
check_eq "ok" "$(status_field ok)" "True"
check_eq "status pwm_off" "$(status_field pwm_off)" "1"
check_eq "status pwm_enable" "$(status_field pwm_enable)" "2"
check_eq "status pwm_enable_cur" "$(status_field pwm_enable_cur)" "2"
check_eq "status pwm" "$(status_field pwm)" "1"
check_eq "status pwm_raw" "$(status_field pwm_raw)" "1"

echo "=== 2. automatic tiers ==="
echo 46000 > "$Z0/temp"; run_once
check_eq "low state" "$(status_field state_name)" "low"
check_eq "low pwm" "$(cat "$PWM")" "100"
echo 53000 > "$Z0/temp"; run_once
check_eq "medium state" "$(status_field state_name)" "medium"
check_eq "medium pwm" "$(cat "$PWM")" "170"
echo 61000 > "$Z0/temp"; run_once
check_eq "high state" "$(status_field state_name)" "high"
check_eq "high pwm" "$(cat "$PWM")" "255"

echo "=== 3. specific zone selection ==="
ZONE="$Z1"; write_cfg
echo 61000 > "$Z0/temp"; echo 30000 > "$Z1/temp"; run_once
check_eq "zone bigcore -> off" "$(status_field state_name)" "off"
check_eq "zone_used" "$(status_field zone_used)" "$Z1"
reset_cfg

echo "=== 4. manual levels ==="
MODE=manual; MANUAL=off; write_cfg; run_once
check_eq "manual off pwm" "$(cat "$PWM")" "1"
MANUAL=low; write_cfg; run_once
check_eq "manual low pwm" "$(cat "$PWM")" "100"
MANUAL=medium; write_cfg; run_once
check_eq "manual medium pwm" "$(cat "$PWM")" "170"
MANUAL=high; write_cfg; run_once
check_eq "manual high pwm" "$(cat "$PWM")" "255"
reset_cfg

echo "=== 5. invert ==="
echo 35000 > "$Z0/temp"; echo 32000 > "$Z1/temp"
INV=1; write_cfg; run_once
check_eq "invert off raw" "$(cat "$PWM")" "254"
check_eq "invert flag in status" "$(status_field invert)" "True"
check_eq "invert keeps enable mode" "$(cat "$EN")" "2"
reset_cfg

echo "=== 6. disabled -> full speed ==="
ENABLED=0; write_cfg; run_once
check_eq "disabled state" "$(status_field state_name)" "disabled"
check_eq "disabled pwm" "$(cat "$PWM")" "255"
reset_cfg

echo "=== 7. sensor failure fail-safe ==="
mv "$Z0/temp" "$Z0/temp.bak"; mv "$Z1/temp" "$Z1/temp.bak"
run_once
check_eq "failsafe state" "$(status_field state_name)" "failsafe"
check_eq "failsafe pwm" "$(cat "$PWM")" "255"
check_eq "failsafe ok" "$(status_field ok)" "False"
mv "$Z0/temp.bak" "$Z0/temp"; mv "$Z1/temp.bak" "$Z1/temp"
echo 35000 > "$Z0/temp"; echo 32000 > "$Z1/temp"
reset_cfg

echo "=== 8. misconfiguration warning (pwm_off=0 with pwm_enable=1) ==="
POFF=0; PEN=1; write_cfg; run_once
check_eq "misconfig ok" "$(status_field ok)" "False"
check_contains "misconfig error" "$(status_field error)" "misconfiguration"
check_eq "misconfig pwm written" "$(cat "$PWM")" "0"
reset_cfg

echo "=== 9. pwm_off clamped to pwm_low ==="
POFF=200; write_cfg; run_once
check_eq "clamped pwm_off in status" "$(status_field pwm_off)" "100"
check_eq "clamped off duty written" "$(cat "$PWM")" "100"
reset_cfg

echo "=== 10. zones json ==="
ZJSON=$("$SCRIPT" zones 2>/dev/null)
python3 -c 'import json,sys; d=json.loads(sys.argv[1]); assert len(d)==2; print("ok")' "$ZJSON" >/dev/null 2>&1 \
	&& ok "zones json has 2 entries" || bad "zones json invalid: $ZJSON"

echo "=== 11. raw command ==="
OUT=$("$SCRIPT" raw 128 2>/dev/null)
check_eq "raw pwm1" "$(cat "$PWM")" "128"
check_eq "raw enable mode" "$(cat "$EN")" "2"
check_contains "raw output" "$OUT" "pwm1=128"
OUT0=$("$SCRIPT" raw 0 2>&1 >/dev/null)
check_contains "raw 0 warning" "$OUT0" "switch the PWM channel off"

echo "=== 12. status json without daemon ==="
rm -f "$STATUS"
SJ=$("$SCRIPT" status 2>/dev/null)
python3 -c 'import json,sys; d=json.loads(sys.argv[1]); assert d["ok"] is False and "pwm_off" in d' "$SJ" >/dev/null 2>&1 \
	&& ok "fallback status json" || bad "fallback status json: $SJ"

echo "=== 13. write failure path (pwm1 not writable) ==="
mv "$HWM" "$ROOT/sys/class/hwmon/hwmon9"
mkdir -p "$HWM"
echo pwmfan > "$HWM/name"
mkdir -p "$HWM/pwm1"
echo 1 > "$HWM/pwm1_enable"
reset_cfg
run_once
check_eq "failure ok" "$(status_field ok)" "False"
check_contains "failure error" "$(status_field error)" "failed to write PWM"
rm -rf "$HWM"
mv "$ROOT/sys/class/hwmon/hwmon9" "$HWM"

echo "=== 14. daemon hysteresis and cleanup ==="
echo 46000 > "$Z0/temp"
"$SCRIPT" run >/dev/null 2>&1 &
DPID=$!
wait_field state_name low 60 && ok "daemon reached low" || bad "daemon did not reach low (got $(status_field state_name))"
echo 44000 > "$Z0/temp"
sleep 3
check_eq "hysteresis keeps low" "$(status_field state_name)" "low"
echo 41000 > "$Z0/temp"
wait_field state_name off 80 && ok "daemon stepped down to off" || bad "daemon did not step down (got $(status_field state_name))"
kill $DPID 2>/dev/null
wait $DPID 2>/dev/null
sleep 1
[ -f "$STATUS" ] && bad "status file not removed on exit" || ok "status file removed on exit"

echo
echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = 0 ]
