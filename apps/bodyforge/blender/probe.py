# BodyForge: what this Blender has installed. Prints one line "[bodyforge] probe {json}".
#   blender -b --python probe.py
import glob, importlib, json, os


def mpfb(module):
    for root in ("bl_ext.user_default.mpfb", "bl_ext.blender_org.mpfb", "mpfb"):
        try:
            return importlib.import_module(root + ".services." + module), root
        except ImportError:
            continue
    return None, None


out = {"mpfb": False}
loc, root = mpfb("locationservice")
if loc:
    out["mpfb"] = True
    out["module"] = root
    dirs = [loc.LocationService.get_user_data(), os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(loc.__file__))), "data")]
    try:
        dirs.append(loc.LocationService.get_mpfb_data(""))
    except Exception:
        pass
    dirs = [os.path.normpath(d) for d in dirs if d and os.path.isdir(d)]
    dirs = [d for i, d in enumerate(dirs) if d not in dirs[:i]]
    out["data"] = dirs   # where the add-on keeps its mesh, shapes and asset packs on this machine
    names = lambda pattern, cut="": sorted({os.path.basename(p)[:len(os.path.basename(p)) - len(cut)] for d in dirs for p in glob.glob(os.path.join(d, pattern))})
    out["skins"] = sorted({os.path.basename(os.path.dirname(p)) for d in dirs for p in glob.glob(os.path.join(d, "skins", "*", "*.mhmat"))})
    out["eyes"] = names(os.path.join("eyes", "materials", "*_eye.png"), "_eye.png")
    out["brows"] = sorted({os.path.basename(os.path.dirname(p)) for d in dirs for p in glob.glob(os.path.join(d, "eyebrows", "*", "*.mhclo"))})
    out["lowPolyEyes"] = any(glob.glob(os.path.join(d, "eyes", "low-poly", "*.mhclo")) for d in dirs)
    out["targets"] = sorted({os.path.basename(p).split(".")[0] for d in dirs for p in glob.glob(os.path.join(d, "targets", "*", "*.target*"))})
print("[bodyforge] probe " + json.dumps(out), flush=True)
