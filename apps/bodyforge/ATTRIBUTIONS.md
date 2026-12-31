# Attributions

BodyForge is code. The human it builds is made of other people's work: the body, its shapes, skeleton,
skins, eyes, clothes, shoes and hair come from the [MakeHuman](http://www.makehumancommunity.org) project,
read through the [MPFB](https://static.makehumancommunity.org/mpfb.html) add-on for Blender and its asset
packs. **None of that is in this repository.** It is read from your own MPFB install when you build.

## What a build can contain

| What | From | Author | Licence |
|---|---|---|---|
| Base mesh, body and face shapes, skeleton, bone weights | MPFB / MakeHuman | The MakeHuman team | CC0 |
| Skins, eyes, eyebrows, eyelashes, teeth | asset packs "makehuman system assets", "skins" and others | The MakeHuman team and community authors, named per pack | CC0 in the packs checked |
| Clothes and shoes (`wear: [{"asset": ...}]`) | asset pack "makehuman system assets" | The MakeHuman team | CC0 |
| Hair models (`look.hair`) | asset pack "makehuman system assets": afro01, bob01, bob02, braid01, long01, ponytail01, short01 to short04 | The MakeHuman team | CC0 |
| Hair models (`look.hair`) | asset pack "hair02" (`elvs_...`) | Elvaerwyn | CC-BY, one model AGPL |

The table says what was found in the packs when this was written. What counts is what your install says:
BodyForge reads the licence and the author from each asset's own file and from its pack, and takes the
stricter of the two.

```
bodyforge wardrobe --assets      lists installed clothes, shoes and hair with licence and author
```

Garments that BodyForge cuts itself (T-shirt, jeans, pullover, cape ...) and their fabrics are made by
its own code from the body's surface. They carry no licence of their own beyond the body's.

## The rule BodyForge follows

- **CC0**: used. No credit is owed; it is written down anyway.
- **CC-BY**: used, with a warning in the check. A game that ships the file **must name the author**.
- **Anything else** (AGPL, unknown, no licence stated): refused. The check says which CC0 assets exist instead.

## Where the credits go

Every build writes, next to `<name>.glb`:

- `<name>.credits.txt`: one line per asset in the file - what it is, its name, author, licence, source.
  Lines under CC-BY are marked.
- `<name>.report.json`, field `credits`: the same, for tools.

Keep the credits file with the model. If your game ships a CC-BY asset, copy its line into the game's
credits. For CC0 assets a thank-you to the MakeHuman community is not required, and it is the decent thing to do.

## The add-on itself

MPFB's program code is under GPLv3; its output and the MakeHuman assets are CC0, as the project states.
BodyForge starts Blender and asks the installed add-on to do its work; it contains no MPFB code.
