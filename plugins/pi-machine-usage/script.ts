// What runs on a machine: one shell that stays while someone looks and tells its counters every few seconds, as the
// system gives them. The sums are done here (`read.ts`). On Linux only `sleep` starts at each turn: the rest are the
// shell's own `read`s. It ends by itself after its turns, so a connection cut off leaves nothing running.
//
// It runs in dash, in newer bash and in macOS's `sh`, bash 3.2, which ends a `$( )` at the first `)` it finds, that of a
// `case` pattern too: a `case` goes in a function, never inside `$( )`.

const SCRIPT = String.raw`exec 2>/dev/null
LC_ALL=C; PATH=$PATH:/usr/bin:/bin:/usr/sbin:/sbin; export LC_ALL PATH
turns=$1 every=$2 slow=$3 i=0 d= os=$(uname -s) cg=/sys/fs/cgroup
nl='
'
add() { o=$o$nl$1; }
one() { l=; [ -r "$2" ] && { read -r l < "$2"; [ -n "$l" ] && add "$1 $l"; }; }
disk() { df -Pk . | tail -n 1 | { read -r l; printf '%s\n' "disk $l"; }; }
linux_slow() {
	add "cores $(getconf _NPROCESSORS_ONLN)"
	one init /proc/1/stat
	[ -r $cg/cpu.max ] && one cpuset $cg/cpuset.cpus.effective
}
linux() {
	one up /proc/uptime
	one stat /proc/stat
	one load /proc/loadavg
	while read -r k v l; do
		case $k in MemTotal:|MemAvailable:|SwapTotal:) add "$k $v" ;; SwapFree:) add "$k $v"; break ;; esac
	done < /proc/meminfo
	if [ -r $cg/cpu.max ]; then
		one quota $cg/cpu.max
		one spent $cg/cpu.stat
		one limit $cg/memory.max
		one held $cg/memory.current
		one swapmax $cg/memory.swap.max
		one swapheld $cg/memory.swap.current
		stat=$cg/memory.stat
	elif [ -r $cg/memory/memory.limit_in_bytes ]; then
		one quota1 $cg/cpu/cpu.cfs_quota_us
		one period1 $cg/cpu/cpu.cfs_period_us
		one spent1 $cg/cpuacct/cpuacct.usage
		one limit $cg/memory/memory.limit_in_bytes
		one held $cg/memory/memory.usage_in_bytes
		stat=$cg/memory/memory.stat
	else return; fi
	while read -r k v; do
		case $k in active_file|inactive_file|slab_reclaimable|total_active_file|total_inactive_file) add "$k $v" ;; esac
	done < $stat
}
mac_slow() { add "$(sysctl hw.logicalcpu hw.memsize kern.boottime)"; }
pages() {
	vm_stat | while read -r l; do
		case $l in Mach*|"Pages free:"*|"Pages speculative:"*|"Pages inactive:"*) printf '%s\n' "$l" ;; esac
	done
}
mac() {
	l=$(iostat -n 0 -c 2 -w $1 | tail -n 1)
	if [ -n "$l" ]; then add "iostat $l"; else sleep $1; fi
	add "$(sysctl vm.loadavg vm.swapusage kern.memorystatus_vm_pressure_level)"
	add "$(pages)"
}
pause=1
[ $turns -eq 1 ] && pause=$every
while :; do
	o=@turn
	if [ $((i % slow)) -eq 0 ]; then
		add "os $os"
		case $os in Linux) linux_slow ;; Darwin) mac_slow ;; esac
		# One at a time: on a network disk that is gone it never ends.
		if [ -z "$d" ] || ! kill -0 $d; then disk & d=$!; fi
	fi
	case $os in Linux) linux ;; Darwin) mac $pause ;; esac
	printf '%s\n' "$o$nl@end" || exit
	i=$((i + 1))
	[ $i -ge $turns ] && break
	[ "$os" = Darwin ] || sleep $pause
	pause=$every
done
wait`;

/** Tells `turns` times, `every` seconds apart; what hardly changes, once in `slow` turns. */
export const command = ({ turns, every, slow }: { turns: number; every: number; slow: number }): string[] => [
	"sh",
	"-c",
	SCRIPT,
	"machine-usage",
	...[turns, every, slow].map(String),
];
