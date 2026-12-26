extends SceneTree
## PlayProof runner: one shot per process, started by src/godot.mjs as
##   godot --path <game> --script <this file> -- --playproof-shot=<shot.json> --playproof-out=<folder> [game args]
## It loads the scene, makes the calls, waits, presses the actions, samples frame times, saves <name>.png and
## <name>.result.json, then quits with 0 (nothing went wrong) or 1. Nothing is written into the game.
## Needs a window: a --headless run has no picture.

const ARG := "--playproof-"

var spec := {}
var out_dir := ""
var problems := PackedStringArray()


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var opts := {}
	for a in OS.get_cmdline_user_args():
		if a.begins_with(ARG):
			var kv := a.trim_prefix(ARG).split("=", true, 1)
			opts[kv[0]] = kv[1] if kv.size() > 1 else ""
	out_dir = str(opts.get("out", ""))
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(str(opts.get("shot", ""))))
	if out_dir == "" or typeof(parsed) != TYPE_DICTIONARY:
		printerr("playproof: needs --playproof-shot=<file> and --playproof-out=<folder>")
		quit(2)
		return
	spec = parsed
	DirAccess.make_dir_recursive_absolute(out_dir)
	var started := Time.get_ticks_msec()
	await _shoot()
	var result := {
		"name": str(spec.get("name", "")),
		"ok": problems.is_empty(),
		"problems": Array(problems),
		"seconds": snappedf((Time.get_ticks_msec() - started) / 1000.0, 0.01),
	}
	result.merge(_last_samples)
	var f := FileAccess.open(out_dir.path_join("%s.result.json" % result.name), FileAccess.WRITE)
	if f == null:
		printerr("playproof: cannot write the result into ", out_dir)
		quit(2)
		return
	f.store_string(JSON.stringify(result, "  "))
	f.close()
	quit(0 if problems.is_empty() else 1)


var _last_samples := {}


func _shoot() -> void:
	var scene := str(spec.get("scene", ProjectSettings.get_setting("application/run/main_scene", "")))
	if scene != "":
		if change_scene_to_file(scene) != OK:
			_problem("cannot load scene %s" % scene)
		else:
			for i in 600:
				await process_frame
				if current_scene != null:
					break
	if current_scene == null:
		_problem("no scene is running")
	else:
		for call in spec.get("calls", []):
			_call(call)
	var wait: Dictionary = spec.get("wait", {})
	for i in int(wait.get("frames", 30)):
		await process_frame
	var seconds := float(wait.get("seconds", 0.0))
	if seconds > 0.0:
		await create_timer(seconds).timeout
	var image_name := str(spec.get("name", ""))
	var samples := await _sample(spec.get("input", []), float(spec.get("sample_seconds", 1.0)))
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	if image == null:
		_problem("no picture: run without --headless")
	else:
		image.save_png(out_dir.path_join(image_name + ".png"))
	_last_samples = samples
	_last_samples["image"] = image_name + ".png" if image != null else ""


func _call(call: Dictionary) -> void:
	var node := _node(str(call.get("node", "")))
	var method := str(call.get("method", ""))
	if node == null:
		_problem("call: no node at %s" % call.get("node", ""))
	elif not node.has_method(method):
		_problem("call: %s has no method %s" % [node.get_path(), method])
	else:
		node.callv(method, call.get("args", []))


## "/root/..." is absolute. Anything else is relative to the scene root, and "." or the root's own name is the root.
func _node(path: String) -> Node:
	if path.begins_with("/"):
		return root.get_node_or_null(path)
	if current_scene == null:
		return null
	if path in ["", ".", current_scene.name]:
		return current_scene
	return current_scene.get_node_or_null(path)


## Presses and releases the actions on their timeline while frame times and engine monitors are sampled.
## Runs until the longer of sample_seconds and the last release. Returns the numbers for the result file.
func _sample(input: Array, sample_seconds: float) -> Dictionary:
	var events := []
	var end := sample_seconds
	for e in input:
		var action := str(e.get("action", ""))
		if not InputMap.has_action(action):
			_problem("input: no action %s in the input map" % action)
			continue
		var at := float(e.get("at", 0.0))
		var hold := float(e.get("hold", 0.1))
		events.append([at, action, true])
		events.append([at + hold, action, false])
		end = maxf(end, at + hold)
	events.sort_custom(func(a, b): return a[0] < b[0])
	var frame_ms := []
	var process_ms := []
	var physics_ms := []
	var draw_calls_max := 0.0
	var objects_max := 0.0
	var held := {}
	var t0 := Time.get_ticks_usec()
	var last := t0
	var next := 0
	while true:
		await process_frame
		var now := Time.get_ticks_usec()
		var elapsed := (now - t0) / 1000000.0
		frame_ms.append(snappedf((now - last) / 1000.0, 0.001))
		last = now
		process_ms.append(snappedf(Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0, 0.001))
		physics_ms.append(snappedf(Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS) * 1000.0, 0.001))
		draw_calls_max = maxf(draw_calls_max, Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
		objects_max = maxf(objects_max, Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
		while next < events.size() and events[next][0] <= elapsed:
			var ev: Array = events[next]
			next += 1
			if ev[2]:
				Input.action_press(ev[1])
				held[ev[1]] = true
			else:
				Input.action_release(ev[1])
				held.erase(ev[1])
		if elapsed >= end:
			break
	for action in held:
		Input.action_release(action)
	var static_mb := Performance.get_monitor(Performance.MEMORY_STATIC) / 1048576.0
	return {
		"frames": frame_ms.size(),
		"frame_ms": frame_ms,
		"process_ms": process_ms,
		"physics_ms": physics_ms,
		"draw_calls_max": draw_calls_max,
		"objects_max": objects_max,
		"static_memory_mb": snappedf(static_mb, 0.01),
	}


func _problem(text: String) -> void:
	problems.append(text)
	printerr("playproof: ", text)
