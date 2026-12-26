# 3D lessons for the Phase 1 Essentials workshop

Workshop content is separate from app development. These notes keep what was learned while making the lessons.

## What the user asked for

Realistic, never cartoon-like 3D scenes for clinicians: IPR, attachments, aligner teen features, expansion, 2x4,
malocclusions, bracket position, round wires, proclination and torque loss, incisor levelling, centre of resistance,
wire material, length and shape. The order: say honestly whether it is possible, validate the visuals together, and
only then work on presentation flow.

## What exists

- `3D lessons/Lower 2x4 torque pilot.html`: nine steps, round against rectangular wire. The user approved it.
- `3D lessons/Lower 2x4 wire length.html`: 21 steps, 224 worked-out combinations (sleeve, open coil, long chain,
  utility arch, intrusion bend, one-sided cases; NiTi, TMA, steel; before and after).
- `3D lessons/Slide pictures - wire length/`: 48 stills of it.
- `3D lessons/How the face grows (current version).zip` and the skull models. Keep the credit in
  `Skull models - credit.txt` (BodyParts3D, CC BY-SA 2.1 JP) whenever they are shared.
- `Showcase course/2x4 showcase course.zip`: a sample course to import into inKD.

Sources are in `pilot source` and `wire length source`. The build scripts take the path of a `node_modules` folder
with the packages they need; read the first lines of `build.mjs`, `build2.mjs` and `prep.mjs`.

## The user's own artifacts to reuse (private, in their Claude account)

- Dentofacial growth model 97f8e1f5-77bb-4b92-b28d-d316b2c51756 (wire engine, slot play, tooth response)
- P1E teaching studio 87346f29-a0da-43a2-9295-83069314d021
- IPR studio 98d6ccb3-a13c-42b5-9663-2ee59b7c79f3
- Attachment lab d1820389-237c-4196-a38a-ea080e4f5a05
- Teen aligner lab 8d2246eb-e515-42a3-b411-97b36768dc9b
- Scenario lab aa26f29e-7784-4ed2-b758-a4a671f0bad8
- How the face grows 2e3b3fef-574d-4412-947f-b45c0d016c05

## Lessons learned

- The teeth are stand-ins from the growth model. Mendeley 97c3pf8h2h (CC BY 4.0) is an adult jaw behind a human
  check: the user must download it by hand. Open-Full-Jaw is non-commercial, so not for a paid workshop.
- Contact with free play needs rounded corners, an energy line search and a tiny centring force. Check that every
  setting settles (`t_conv.mjs`).
- The wire must be stopped by the milk teeth, and every chain link needs its own stretch.
- Look at the pictures as well as the force balance; balanced results were still wrong.
- After every solver change run `t_sets`, `t_mesh` and the stills. No more than three 3D test pages at once.
- inKD keeps an old import beside a new one with the same name; delete the old card.

## Open points

- Molar resistance is multiplied by 4 in the intrusion cases only. That was Claude's setting, to approach
  Janakiraman 2016, and the user has not confirmed it. Degrees shown there are a guide.
- NiTi is probably shown a little too soft (stiffness ratio to steel 4.6).
- Not covered: upper arch, time, friction.
