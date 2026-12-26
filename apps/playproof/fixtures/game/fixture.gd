extends Node
## Autoload of the fixture. Registers the input actions the shot files press and says so in the log,
## which proves that autoloads run under the PlayProof runner.

func _ready() -> void:
	for action in ["move_right", "jump"]:
		if not InputMap.has_action(action):
			InputMap.add_action(action)
	print("fixture autoload ready")
	print(PlayHelper.greeting())
