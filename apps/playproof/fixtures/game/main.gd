extends Node2D
## Fixture scene: a box that moves right while move_right is held, a label, and two methods the shot files can call.

var x := 20.0
var jumps := 0


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--mode="):
			$Label.text = "mode " + a.trim_prefix("--mode=")


func _process(delta: float) -> void:
	if Input.is_action_pressed("move_right"):
		x = fmod(x + 240.0 * delta, 560.0)
	$Box.position.x = x
	if Input.is_action_just_pressed("jump"):
		jumps += 1
		$Label.text = "jumps %d" % jumps


func set_title(text: String) -> void:
	$Label.text = text


func fail_on_purpose() -> void:
	push_error("fixture: failing on purpose")


func break_on_purpose() -> void:
	var missing: Object = null
	missing.call("no_such_method")
