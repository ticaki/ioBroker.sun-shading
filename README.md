![Logo](admin/sun-shading.png)
# ioBroker.sun-shading

[![NPM version](https://img.shields.io/npm/v/iobroker.sun-shading.svg)](https://www.npmjs.com/package/iobroker.sun-shading)
[![Downloads](https://img.shields.io/npm/dm/iobroker.sun-shading.svg)](https://www.npmjs.com/package/iobroker.sun-shading)
![Number of Installations](https://iobroker.live/badges/sun-shading-installed.svg)
![Current version in stable repository](https://iobroker.live/badges/sun-shading-stable.svg)

[![NPM](https://nodei.co/npm/iobroker.sun-shading.png?downloads=true)](https://nodei.co/npm/iobroker.sun-shading/)

**Tests:** ![Test and Release](https://github.com/ticaki/ioBroker.sun-shading/workflows/Test%20and%20Release/badge.svg)

## Sun shading adapter for ioBroker

**[Deutsche Anleitung](docs/de/README.md)**

This adapter moves a shutter into sun protection exactly while the sun shines through its window onto a place you
care about: a sofa, a desk, a screen, a patch of floor.

It takes the house from the 3D floor plan of the [3D Home](https://github.com/psychoschurik/ioBroker.home3d) adapter
(home3d) and follows the rays of the sun through it. Outer and inner walls with the depth of their window reveals,
floors and ceilings, the roof with its overhangs, roof windows, gable windows that follow the slope, and balconies all
cast their shadow. Doors between rooms count as open unless you say otherwise; doors of glass always let the sun
through, passages without a door are always open. See [Doors and passages](#doors-and-passages).

Without home3d the adapter works with a plan of its own: draw the walls in the settings, put the windows into them
and add slabs (a ceiling, a canopy, a balcony) with their heights.

### How it works

1. In the settings, choose the project and the plan of home3d, or draw a simple plan of your own.
2. Draw **zones** into the plan: boxes with a footprint, a lower and an upper edge. Any number of zones is possible,
   and a zone can count for all windows or only for some.
3. Give each window its shutter: the state the position is written to. For windows that have a blind in home3d, the
   states are taken over with one click. A window without such a state is fine too: the adapter then only shows in its
   own states what it would do, for a script of yours or a window without a motor.
4. From then on the adapter looks at the sun in a fixed interval. Every zone is covered with points; from each point
   that faces the sun a ray is followed to the sun. If enough of a zone lies in the sun through a window, the shutter
   of that window goes to its sun protection position. When the sun is gone, it goes back to where it was.

The settings show the house in 3D with the zones, the sun of now or of any day and time, and the rays that reach a
zone, so you can see what the adapter sees. Type a day and a time above the plan to go there; "Now"
leads back. The time is that of the ioBroker server; if that runs in UTC, that of your browser. **Highlight the light** draws the house dim and grey: this shows best where the sun falls.

![Example: direct sunlight and sunlight by way of a mirror](img/example-mirror.png)

*The living room from above on a winter afternoon. Yellow: where the sun falls into the room. The small zone on the
left lies in the direct sun (yellow rays). The zone on the right gets no direct sun, but the mirror throws it there
(turquoise rays and the pale turquoise patch on floor and wall). The arrows outside show where the sun comes in;
orange ones mark the windows that ask for sun protection.*

### What decides whether a shutter moves

- **The geometry.** Only windows the sun really comes through, onto a zone.
- **Sensors (optional).** Any number of states with a number: illuminance, UV index, radiation, temperature, wind …
  from a sensor of your own or from a weather adapter. Usually one state decides for the whole house; a sensor can
  also be set for some windows only. Each has two limits. It agrees from the first one on and until the value has passed the second; with the first
  below the second it counts the other way round (a value that must stay low). All ordinary sensors must agree.
- **Light sensors (optional).** Light sensors need more than two limits, so each sensor has a kind:
  - *Ordinary sensor (must agree):* the value counts as it is, for temperature, wind and the like.
  - *Light sensor outdoors (angle of light included):* the low evening sun and the shade of the house are allowed for.
    Enter its height and drag its dot in the plan to where it hangs. Bright always counts. Dark only counts while the
    sensor is in the sun by the plan; in the shade, or with a very low sun, what it saw last counts until sunset. So
    clouds that come up in the evening may go unnoticed.
  - *Light sensor indoors (only triggers):* bright, it shows that the sun shines. Dark, it does not count, as the
    shutter in front of it may be closed.

  For sensors in lux the limits are set to fit. Of several light sensors one that sees the sun is enough, and what was
  reported last counts; in the morning one of them has to see the sun first. Ordinary sensors must agree as well.
- **Confirmed values.** Of the states of sensors and shutters only confirmed values count (`ack`), an unconfirmed one
  is a command nobody has carried out yet. States in `0_userdata.0` always count, so scripts need not confirm there.
- **How often.** The sun is followed every 60 seconds; the settings can change that. Sensors and waiting times are
  checked at the same pace, but every 60 seconds at the latest. It is counted from the start of the adapter.
- **Height of the sun.** Below a minimum height nothing is shaded, in the morning as in the evening. The height is the one
  in the state `sun.elevation`.
  - *0* means: as long as the sun can be seen at all, with a free view to a level horizon. The adapter then goes down to
    −0.6°, as the air bends the light of the sun and it is still seen when it is already below the horizon by
    calculation.
  - *Any other value* counts exactly as it stands there: with 3, shading ends when the sun is lower than 3°. Choose it
    if hills, trees or houses hide the low sun: look at `sun.elevation` when the sun disappears at your place, and enter
    that value.
- **Waiting times.** The sun must lie on a zone for some minutes before the shutter moves, and be gone for some
  minutes before it moves back, so a passing cloud does not move it twice.
- **You.** A shutter that is already further down is left alone. If somebody moves a shutter while it shades, the
  adapter keeps its hands off it until the sun was gone. The state `enabled` switches everything off.

The adapter moves a shutter at two moments only: when the sun protection begins and when it ends. Everything else
stays with you or with a shutter control, such as opening in the morning and closing in the evening. It follows
that a shutter which is still closed when the sun protection begins and is opened afterwards is not moved into sun
protection later on. That happens only after the sun was gone and has come back. If you open automatically in the
morning, let that automation open no further than the position of the sun protection while
`windows.<window>.shading` is set.

Which states of other adapters the adapter uses is shown by admin in its objects tab (from admin 8.3.28 with
js-controller 8): the states of the shutters and of the sensors name the window or the sensor under "Usage", and
admin warns before you delete such a state. This also works while the instance is stopped.

### With a shutter control adapter (shuttercontrol)

You do not need this adapter to drive your shutters. If you already use
[shuttercontrol](https://github.com/simatec/ioBroker.shuttercontrol), keep it: it goes on doing everything it does
(times, delays, window contacts, holidays, manual driving). This adapter only tells it **when the sun really shines
through a window onto one of your zones**.

**The idea in one sentence:** for every window this adapter has a state with a number, and shuttercontrol looks at
that number instead of at a thermometer.

| State of this adapter | What it says |
| --- | --- |
| `sun-shading.0.windows.<window>.demand` | `100` = shade now, `0` = do not. Already includes the sensors you set up in this adapter. **Use this one if you are not sure.** |
| `sun-shading.0.windows.<window>.share` | How many percent of a zone lie in the sun through this window (0 … 100). For those who want to choose the limit in shuttercontrol themselves. |

**Step by step**

1. In this adapter: choose the plan, draw your zones. On the tab for the shutters, leave the state of the shutter
   **empty** for every window that shuttercontrol drives. Otherwise two adapters would move the same shutter.
2. Save, and look into the objects: under `sun-shading.0.windows` there is now a folder for each window. Copy the id
   of its state `demand`.
3. In shuttercontrol, open the shutter that hangs in front of this window and go to its sun protection settings:

   | Field in shuttercontrol | What to enter |
   | --- | --- |
   | Type of sun protection control | **Outdoor temperature / light sensor** (the one *without* "direction") |
   | Outdoor temperature object ID | the id from step 2, e.g. `sun-shading.0.windows.living_room_window.demand` |
   | Setpoint outside temperature | `50` |
   | Hysteresis outside temperature | `10` |
   | Object ID of the sun protection light sensor | empty, or your brightness sensor if you want it to decide as well |
   | Roller shutter height when moving down | how far the shutter shall close for sun protection |

4. Repeat step 3 for every shutter, each with the state of **its** window.

**Why does this work, the field says "temperature"?** shuttercontrol does not care what the number means. It shades
as soon as the number is at or above the setpoint, and stops when it has fallen below it. `demand` is 100 or 0, the
setpoint is 50: at 100 shuttercontrol shades, at 0 it stops. Nothing has to be a temperature.

**What you no longer need there:** the direction of the window and the "+/- range of the sun position". They are
the rough guess ("the sun is somewhere in the south") that this adapter replaces by following the rays.

**Things to know**

- This adapter writes nothing into shuttercontrol. shuttercontrol reads the state; you can switch either of them off
  without breaking the other.
- The field for the outdoor temperature is taken by this state, so shuttercontrol cannot also look at a real
  thermometer for this shutter. If the temperature shall count, enter the thermometer as a sensor in this adapter:
  `demand` then only says 100 while it is warm enough.
- `demand` changes at once. The delays before and after shading are those you set in shuttercontrol.
- With `share` instead of `demand`, the setpoint is the percentage from which you want shading: `1` = as soon as any
  sun touches a zone, `20` = from a fifth of the zone on. `share` knows nothing about your sensors.
- This was set up after the documentation of shuttercontrol 3.0; the names of the fields may differ in other versions.

### Doors and passages

What a door does depends on how it is drawn in home3d ("Look" of the door) and on the wall it is in:

| Door in home3d | In an outer wall | Between two rooms |
| --- | --- | --- |
| Glass door | lets the sun in, counts as a window | always lets the sun through |
| Sliding door | lets the sun in, counts as a window | like a door without glass |
| Front door with glass, with one or two sidelights | the sun comes in through the glass only, counts as a window | through the glass; all of it if doors count as open |
| Door without glass | shut, no sun | open or shut, as set under "Doors count as open" |
| Passage without a door | lets the sun in, but is no window | always open |

A door that counts as a window is in the list of the shutters and has its own states, like every window. Through a
passage the sun lies on a zone and is shown, but the zone asks for no shutter: there is none that could keep it out.

### Mirrors

The adapter also follows the sun by way of mirrors: a zone a mirror throws the sun on asks for the shutter of the
window the sun came through.

- Furniture of home3d that is a mirror by its kind or its name ("mirror", "Spiegel") is listed in the settings; tick
  the ones to follow. They are taken as upright, the front is the side home3d shows as the front.
- Mirrors of your own are put into the plan as a flat rectangle: place, width and height, lower edge, turn and lean.

### Obstacles

Where something stands in the way of the sun that the plan does not know – a cupboard, a partition, a large plant, a
tree in front of the house – you put a box into the plan with the tool "Obstacle": drag a rectangle, then set its
lower and upper edge above the floor. The sun stops at an obstacle as it stops at a wall, also the sun a mirror
throws on. The 3D view shows it, and the light of the windows ends on it.

- An obstacle is a solid box. A table is better drawn as its top alone (lower edge 0.7 m, upper edge 0.75 m) than as
  a box down to the floor.
- A zone inside an obstacle lies in the shade. A zone that lies on it, or is exactly as large as it, does not.
- An obstacle can be switched off without deleting it.

### States

| State | Meaning |
| --- | --- |
| `enabled` | Sun protection switched on (writable) |
| `sun.azimuth`, `sun.elevation` | Where the sun stands |
| `zones.<zone>.sunlit` | The sun lies on the zone through a window that counts for it |
| `zones.<zone>.share` | Share of the sunward faces of the zone that lies in the sun |
| `zones.<zone>.windows` | The windows whose shutters this zone asks for |
| `windows.<window>.sunlit` | The sun reaches a zone through this window |
| `windows.<window>.share` | Largest share of a zone that lies in the sun through this window, in percent: the plain geometry, without waiting times and sensors |
| `windows.<window>.demand` | 100 while the sun reaches a zone through this window and the sensors agree, else 0; without the waiting times |
| `windows.<window>.shading` | The shutter of this window is, or would be, in sun protection |
| `windows.<window>.position` | The position the adapter wants the shutter of this window at |

The states of a window exist for every window of the plan, with or without a shutter behind it. `shading` and
`position` follow the waiting times and the sensors, so a script can simply follow them.

The states of a zone you delete and of a window you switch off are deleted. Those you record (history, SQL, InfluxDB)
stay and say that nothing is shaded; delete them yourself if you do not need them any more.

### What it does not know

- Neighbouring houses, trees and the terrain: they are not in the plan. What matters can be put in as an obstacle.
- Stairwells: a floor is closed over the whole area of its rooms.
- Furniture of home3d casts no shadow; it is only drawn. The plan only says how large a piece is, not what shape it
  has. Put an obstacle where a piece keeps the sun off a zone.
- Whether a door stands open: an outer door always counts as shut, a door between two rooms as you set it.
- A mirror throws the sun on once: light from one mirror to another is not followed.
- Whether a shutter is down already does not change the calculation: the adapter asks where the sun would fall.

### Third party

The walls and roofs are computed with the geometry code of home3d itself (`src/lib/home3d`, MIT, Copyright (c) 2026
Mastershort, Denis Haev, psychoschurik), so that the house is the one home3d draws. See `src/lib/home3d/LICENSE-home3d`.

## Changelog
<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
- (ticaki) "Highlight the light" above the plan and the 3D view: the house is drawn dim and grey, so that it is easy to see where the sun falls; in 3D the light behind walls shimmers through
- (ticaki) A minimum height of the sun of 0 now means as long as the sun can be seen: the adapter goes down to −0.6°, as the air bends the light of the sun. Every other value counts as it stands there
- (ticaki) Day and time of the sun can always be typed in above the plan, not only after "Choose time"
- (ticaki) The 3D view shows the day and time the sun is drawn for, with "Live" while it is the current time
- (ticaki) Sensors have a kind: for a light sensor outdoors the low evening sun and the shade of the house are allowed for, by its place in the plan; a light sensor indoors only triggers, as the shutter in front of it may be closed. Ordinary sensors work as before
- (ticaki) Day and time in the settings are those of the ioBroker server; before, a browser that hides its time zone (LibreWolf, for example) showed the sun of another hour
- (ticaki) The browser remembers what is shown: roof, ceilings, furniture, rays, sunlight and "Highlight the light"
- (ticaki) Doors with glass: a glass door or a sliding door in an outer wall counts as a window, a front door with glass or sidelights lets the sun in through its glass. These doors have the states of a window and can have a shutter. A glass door between two rooms lets the sun through when doors count as closed, too
- (ticaki) A door in an outer wall always counts as shut; before, the sun shone through a closed front door if doors counted as open
- (ticaki) The sun that comes in through a passage in an outer wall is shown in the plan and in 3D; shut doors are drawn
- (ticaki) The interval in the settings only says how often the sun is followed; sensors and waiting times are checked every 60 seconds at the latest, also with a longer interval. The settings show both times
- (ticaki) The plan in the settings can be zoomed and moved with two fingers on a phone or tablet
- (ticaki) The windows with their blinds are shown as cards that open on screens the table does not fit on
- (ticaki) The bar with the tabs of the settings leaves room for the buttons of the admin on small screens
- (ticaki) admin 8 is required
- (ticaki) Of the states of other adapters only confirmed values count (`ack`), so a shutter that did not move is noticed; states in `0_userdata.0` always count
- (ticaki) States of removed zones and switched off windows are kept if they have custom settings such as history
- (ticaki) New zones have the ids `zone_1`, `zone_2` … in every language; ids that differ only in capital letters are avoided. Existing ids stay
- (ticaki) A copy of a zone never takes over the id of another zone
- (ticaki) Development: the release script runs the unit tests and those of the admin page first and stops if one fails
- (ticaki) The state `position` of a window has the unit %, errors while the plan is read again are caught

### 0.2.1 (2026-12-28)
- (ticaki) The state `position` of a window has the role `value.blind`: it is read-only, `level.blind` is for states that can be written

### 0.2.0 (2026-12-28)
- (ticaki) Obstacles: boxes you put into the plan that let no sun through (a cupboard, a partition, a tree), shown in the plan and in 3D
- (ticaki) The description names the plan of your own, the German manual is linked for ioBroker, and the state info.connection says what it means
- (ticaki) Development: Oxlint and Oxfmt (`@iobroker/ox-config`) replace ESLint and Prettier, TypeScript 7
- (ticaki) Development: the build directory is cleaned with `clean-dir` of `@iobroker/adapter-dev`, rimraf is gone
- (ticaki) The manuals say that a shutter is moved only when the sun protection begins and when it ends
- (ticaki) The settings say which way the positions count: 100 = open and 0 = closed as ioBroker defines it, the other way round for blinds that count so
- (ticaki) admin 8.3.28 / js-controller 8: the objects tab shows where the adapter uses a state (the states of the blinds and the sensors), also while the instance is stopped

### 0.1.0 (2026-12-27)
- (ticaki) initial release

## License
MIT License

Copyright (c) 2026 ticaki <github@renopoint.de>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
