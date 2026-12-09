# Signal K Simulator Data

> **Status: findings, no code yet.** What the Accurona simulator (`accurona-sim`) puts on a
> stock Signal K Server, read off the live stream, and how it maps onto Reticulyne's NMEA 2000
> catalogue. It is the groundwork for drawing a boat's NMEA 2000 network from Signal K data with
> each device's state live. Measured on 9 December 2026 against `signalk-server` 2.37.0 and the
> simulator's Miami sample (the 20 m motor yacht _Coquina_, MMSI 367555210, seed 1).

## How It Was Measured

The simulator ran as a plugin on a stock server with a fresh run (`resume` off), and a client
subscribed to every `vessels.self` path with `sendMeta=all`, recording each update's `$source`,
paths, values and timestamps. The sources tree (`/signalk/v1/api/sources`) and the full model
(`/signalk/v1/api/vessels`) were read alongside. Each fault was raised through the simulator's
REST surface (`POST /plugins/accurona-sim/faults`), watched for 20 to 45 seconds, then cleared.

```shell
SIM=http://localhost:3000/plugins/accurona-sim
curl -X POST $SIM/faults -H 'Content-Type: application/json' \
  -d '{"kind":"depthSounderSilent","target":"sounder"}'
curl -X DELETE $SIM/faults/depthSounderSilent/sounder
```

The charger only appears while it charges, so its fault was raised alongside at the end of the
passage (`PUT $SIM/run` with `{"minutesIntoRoute":232.4}`), on shore power.

## What the Stream Carries

### The Sources

Nine `$source` values appear, eight on the own boat and one on the AIS targets. Only two come from the boat's instruments, and both
are the simulator:

| `$source`            | `source` object                                         | What it sends                                                                                    |
| -------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `simulator`          | `{"label":"simulator","type":"plugin"}`                 | every instrument and system path except depth (more than 160), every alarm, and every AIS target |
| `simulator.sounder`  | `{"label":"simulator","type":"plugin","src":"sounder"}` | the depth sounder's five `environment.depth.*` paths                                             |
| `defaults`           |                                                         | the boat's identity and size (`mmsi`, `design.length`, `beam`, `draft`, `aisShipType`)           |
| `courseApi`          |                                                         | the active route, next and previous point                                                        |
| `course-provider`    |                                                         | `navigation.course.calcValues.*`, worked out by the server's own plugin                          |
| `autopilotApi`       |                                                         | `steering.autopilot.defaultPilot`                                                                |
| `resources-provider` |                                                         | the route, waypoints, notes and regions                                                          |
| `signalk-server`     |                                                         | the server's own notifications                                                                   |
| `sk-ais-status`      |                                                         | lost and removed marks on AIS targets (other vessels only)                                       |

The last seven are the server and its plugins, not devices on a bus. **The simulator itself
gives one source per kind of sensor only where a boat has two of a kind**: the depth sounder
has its own `src`, and everything else, from the GNSS to the tank senders, arrives as
`simulator`. The AIS targets (329 in this run) also carry `$source: simulator`.

### The Sources Tree

```json
"simulator": {
  "label": "simulator",
  "type": "plugin",
  "timestamp": "2026-12-08T22:57:47.644Z",
  "sounder": {
    "n2k": { "pgns": { "undefined": "2026-12-08T22:57:01.597Z" }, "src": "sounder" }
  }
}
```

The server files any source with a `src` under `n2k`, so the sounder shows as an NMEA 2000
device with one PGN named `undefined`. The label's own `timestamp` moves with every update the
simulator sends, from any device; only the sounder's entry has a timestamp of its own. The
other entries in the tree (`accurona-sim`, `kip`, `courseApi` and the rest) are empty objects.
**No entry carries an address, a NAME, a manufacturer or a product.**

### Timestamps and Cadence

- **Update timestamps are wall-clock time.** The scenario time is in `navigation.datetime`
  (`2024-03-16T14:01:16.000Z` while the update said `2026-12-08T22:53:35Z`).
- **Each path keeps its own cadence on the wall clock**, whatever the time multiplier and
  even while the run is paused (a paused run sends the same moment again each second). Measured
  at x1, x24 and paused:
  - every second: navigation, heading, attitude, rudder, wind, engines and generator state,
    switches, inverter, depth, the alternators;
  - every five seconds: outside, water and inside temperatures and humidity, pressure, tanks,
    the start bank, the generator's AC side, the chargers, the current and the tide;
  - every one to five seconds: the house bank.
- The largest gap seen on a one-second path was 2.1 s (at x24); on a five-second path, 5.007 s.

## The Devices

The devices below are read from the paths, since the sources do not separate them. Every row
but the depth sounder has `$source: simulator`. The simulator gives **no address, NAME,
manufacturer or product for any of them**. The only installation data it sends is
`sensors.ais.fromBow` (11 m), `sensors.ais.fromCenter` (0), `sensors.ais.class` (`B`) and
`sensors.sounder.fromCenter` (0).

| Device                     | Paths                                                                                                                                                                           | Every     | Sample Values                                 | Catalogue Item                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------------------------------------------- | ------------------------------------------- |
| Depth sounder              | `environment.depth.belowSurface`, `belowTransducer`, `belowKeel`, `surfaceToTransducer`, `transducerToKeel`                                                                     | 1 s       | 1.8 m below the surface, 0.3 m under the keel | `depth-transducer`                          |
| GNSS receiver              | `navigation.position`, `speedOverGround`, `courseOverGroundTrue`, `courseOverGroundMagnetic`, `datetime`, `navigation.gnss.*`                                                   | 1 s       | 12 satellites, `GNSS Fix`, HDOP 0.5           | `gps-receiver`                              |
| Heading sensor             | `navigation.headingTrue`, `headingMagnetic`, `magneticVariation`, `rateOfTurn`                                                                                                  | 1 s       | 288°, variation −7.2°                         | `heading-sensor`                            |
| Attitude sensor            | `navigation.attitude`                                                                                                                                                           | 1 s       | roll 0.25°, pitch −0.36°                      | `attitude-sensor`                           |
| Rudder angle sensor        | `steering.rudderAngle`                                                                                                                                                          | 1 s       | −1.1°                                         | `rudder-sensor`                             |
| Speed log                  | `navigation.speedThroughWater`, `speedThroughWaterLongitudinal`, `speedThroughWaterTransverse`, `leewayAngle`, `log`, `trip.log`, `trip.lastReset`                              | 1 s       | 2.7 kn through the water, log 13,408 nmi      | `speed-log`                                 |
| Wind instrument            | `environment.wind.speedTrue`, `directionTrue`, `angleTrueWater`, `speedApparent`, `angleApparent`                                                                               | 1 s       | 7.6 kn true from 188°                         | `wind-instrument`                           |
| Weather station            | `environment.outside.temperature`, `pressure`, `relativeHumidity`; `environment.water.temperature`                                                                              | 5 s       | 25.3 °C, 1016.2 hPa, water 25.6 °C            | `weather-station`                           |
| Port and starboard engines | `propulsion.<id>.state`, `revolutions`, `engineLoad`, `runTime`, `transmission.gear`, `oilTemperature`, `oilPressure`, `coolantTemperature`, `alternatorVoltage`                | 1 s       | started, 829 rpm, 3 % load, coolant 30.4 °C   | `marine-engine` through an `engine-gateway` |
| Engine exhaust             | `propulsion.<id>.exhaustTemperature`                                                                                                                                            | 1 s       | 120.9 °C                                      | `exhaust-temperature-sensor`                |
| Fuel flow                  | `propulsion.<id>.fuel.rate`                                                                                                                                                     | 1 s       | 3.9 l/h                                       | `fuel-flow-sensor`                          |
| Generator                  | `propulsion.generator1.*`; `electrical.ac.generator1.phase.single.*` (every 5 s)                                                                                                | 1 s       | stopped, 0 V                                  | `marine-generator`                          |
| Bow and stern thrusters    | `propulsion.bowThruster.*`, `propulsion.sternThruster.*` (`state`, `engineLoad`, `runTime`)                                                                                     | 1 s       | stopped                                       | `thruster`                                  |
| House and start banks      | `electrical.batteries.<id>.voltage`, `current`, `temperature`, `capacity.stateOfCharge`, `stateOfHealth`, `timeRemaining` (only while discharging)                              | 1 to 5 s  | house 26.35 V, 122 A, 91 %                    | `battery-monitor`, one per bank             |
| House charger              | `electrical.chargers.house.voltage`, `current`, `chargingMode` (only while charging, or tripped)                                                                                | 5 s       | alongside: 27.1 V, 12.8 A, `float`            | `inverter-charger`                          |
| Inverter                   | `electrical.inverters.inverter.dc.*`, `ac.*`, `inverterMode`                                                                                                                    | 1 s       | `inverting`, 452 W at 120 V                   | `inverter-charger`                          |
| Tank senders (8)           | `tanks.fuel.fuel1..4`, `tanks.freshWater.freshWaterPort`, `freshWaterStarboard`, `tanks.wasteWater.wasteWater`, `tanks.blackWater.blackWater`                                   | 5 s       | fuel1 84.9 % of 615 l                         | `tank-sender`, one per tank                 |
| Switch bank                | `electrical.switches.<id>.state` and `electrical.switches.bank.0.1..9.state`: navLights, anchorLight, deckLights, cabinLights, freshWaterPump, fridge, freezer, windlass, radar | 1 s       | fridge, freezer and radar on                  | `digital-switching-module`                  |
| Chain counter              | `navigation.anchor.rodeCounterLength`                                                                                                                                           | 1 s       | 0 m                                           | `chain-counter`                             |
| Autopilot                  | `steering.autopilot.state`, `mode`, `target`, `engaged`                                                                                                                         | on change | `standby`, `route`                            | `autopilot`                                 |
| AIS                        | the own boat's `sensors.ais.*`; each target in its own `vessels.urn:mrn:imo:mmsi:*` context                                                                                     | AIS rates | class B; 329 targets heard                    | `ais-transponder`                           |
| Inside sensors             | `environment.inside.<zone>.temperature`, `relativeHumidity`: saloon, cabin, engineRoom, fridge, freezer                                                                         | 5 s       | saloon 22.6 °C, 49 %                          | none                                        |

Also on the stream, and not a device: `navigation.state` and `navigation.lights` (the boat's
state, worked out by the simulator), `environment.current` and `environment.tide.*` (the
sample's data), `notifications.*` (the boat's alarm panel, below) and everything from the
server's own sources.

### Matching Them to the Catalogue

- **One device per path group.** With one source for all of them, a device has to be found by
  the prefix of its paths (`propulsion.port.*`, `tanks.fuel.fuel2.*`), and a bank, tank, engine
  or zone id names the instance. The sounder is the only device the stream names itself.
- **Some catalogue items have no NMEA 2000 port**, so their data has to land on something
  that does: `marine-engine` is J1939 and needs an `engine-gateway`; `thruster` and
  `inverter-charger` are CAN; `anchor-windlass` is a dry contact, with the `chain-counter` on
  the bus. Whether a diagram draws the gateway itself or the device behind it is a choice for
  the network layer.
- **The inside temperature and humidity sensors have no catalogue item.**
- **The radar is only a switch channel here.** Nothing on the stream says the radar is on the
  bus, so a `marine-radar` would be drawn from the switch, or not at all.

The editor's starting layout uses this table (`itemForPath` and `catalogueItemFor`), one device
per source. It does not split the simulator's one source into path groups, which would be
working around gap 1 below: on the simulator it draws the sounder as a `depth-transducer` and
everything else as one `signalk-server`, listed as matching no item. What it does with a device
no item matches is in [the API reference](api.md#a-starting-layout).

## Faults on the Stream

Every alarm the simulator raises goes out as `notifications.<path>` with `$source: simulator`,
where `<path>` is the value the alarm is about, so a notification maps to the device that
owns that path. A cleared alarm goes out as `normal` and stays in the tree.

| Fault                       | What Changes on the Stream                                                                                                                                                                                                                                                  | Notification                                                                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `depthSounderSilent`        | Updates from `simulator.sounder` stop. The sources tree keeps the sounder's last timestamp (`pgns.undefined` stayed at 22:57:01.597 while the `simulator` label moved on), and the model keeps each depth path's last value with that timestamp.                            | `notifications.environment.depth.belowTransducer` warn, "No depth: sounder not sending", 1 s after the last update (only when no other sounder is sending) |
| `windInstrumentFrozen`      | All five wind paths go on arriving every second with fresh timestamps, but their values stop changing (2.89 m/s from 3.365 rad, apparent −1.161 rad, the same to the last digit for the whole capture). Before the fault they moved second to second with the seed's gusts. | none                                                                                                                                                       |
| `staleSensor`               | The path goes on arriving every five seconds under `simulator`, but every update carries the **same timestamp**, the moment the value was read (`environment.outside.temperature` 298.46 K stamped 22:58:09.665, four times over 20 s). The model keeps that timestamp too. | none                                                                                                                                                       |
| `alternatorFailure`         | Nothing in the values. `propulsion.port.alternatorVoltage` reads the start bank's voltage before and during the fault, and the starboard alternator still lifts that bank, so both read the same (25.63 V).                                                                 | `notifications.propulsion.port.alternatorVoltage` warn, "Port engine alternator not charging"                                                              |
| `chargerFailure`            | `electrical.chargers.house.current` goes to 0 and `chargingMode` to `other`, still every five seconds; the bank's voltage starts to fall. Under way with no shore power and the generator stopped, the charger sends nothing at all, healthy or not.                        | `notifications.electrical.chargers.house.chargingMode` warn, "House bank charger not charging"                                                             |
| `gnssLost` (for comparison) | Position, speed and course over ground, `navigation.datetime` and the dilutions stop; `navigation.gnss.type`, `methodQuality` (`no GPS`) and `satellites` (2) go on every second.                                                                                           | `notifications.navigation.position` alarm, "GNSS fix lost"                                                                                                 |

### Gone Quiet or Faulting

Those five give four different signatures, and only one of them is a device going quiet:

| Signature                                                        | Example                               | Reads As                   |
| ---------------------------------------------------------------- | ------------------------------------- | -------------------------- |
| Nothing arrives from the device's paths                          | `depthSounderSilent`                  | **gone quiet**             |
| Some paths stop while others go on, and a status path says why   | `gnssLost`                            | **faulting**, on the bus   |
| Updates arrive on time but their timestamps do not move          | `staleSensor`                         | **faulting** (stale value) |
| A notification on one of the device's paths is not `normal`      | `alternatorFailure`, `chargerFailure` | **faulting**               |
| Updates arrive with fresh timestamps but the values never change | `windInstrumentFrozen`                | looks healthy              |

So a device needs two clocks, not one: **when it was last received** (the stream still has it
on the bus) and **how old its newest timestamp is** (the value is current). The stale sensor
is received every five seconds with a timestamp that only gets older; the silent sounder is
neither received nor current. A frozen instrument passes both, and the stream gives nothing
else to catch it with; spotting values that have stopped moving is a heuristic, and is left out
until a real bus shows it is worth the false alarms on a calm day.

### When a Gap Counts as Gone

A source that goes quiet stays in the sources tree and in the model with its last timestamp,
so Reticulyne decides when it is gone. **Recommendation, for decision:**

- **Learn each device's interval** from the gaps between its first updates (one second or five
  here) rather than fixing one number for every device.
- **Late after three intervals** (3 s or 15 s), shown but not alarmed: the worst jitter
  measured was 2.1 s on a one-second path.
- **Gone after ten intervals, at least 10 s** (10 s or 50 s). At x24 the shortest sounder
  silence (5 minutes of scenario time) lasts 12.5 s of wall time, so 10 s still catches it; a
  higher multiplier can hide a short silence entirely, and that is the simulator's time, not
  a gap in the diagram.
- **Measure "now" from the stream, not the viewer's clock**: the newest timestamp seen from any
  source. The server stamps in its own clock, which need not agree with the browser's, and
  a paused run keeps sending, so the stream's own clock never stops.

On a real bus the same rule applies to each source address; NMEA 2000 devices also send a
heartbeat (PGN 126993, every 60 s by default), which would let a quiet device be told from one
with nothing new to say. The simulator sends none (below).

## Gaps for the Simulator

What a real NMEA 2000 bus behind a Signal K server gives, and the simulator does not. These
are for `accurona-sim` to grow; nothing here works around them.

1. **One source for every device but the depth sounder.** On a real bus each device has its
   own source (`<label>.<address>`, or `<label>.<canName>` once the address claim is seen).
   Here more than 160 paths from twenty-odd devices share `simulator`, so a device can be found only by
   its paths, and a device dropping off the bus cannot be told apart from its paths going
   quiet.
2. **No identity.** No source address, no NAME (ISO address claim, PGN 60928: manufacturer
   code, device function and class, unique number, instance), no product information (PGN
   126996: model, software and hardware version, serial number, LEN), no configuration
   information (PGN 126998). The sources tree has nothing to show beyond the label.
3. **No PGNs.** Updates carry none, and the sounder's tree entry lists a PGN named
   `undefined`.
4. **No heartbeat and no address claim.** Nothing says a device is still on the bus when it
   has no new value, and a device coming back does not claim its address again.
5. **Devices that exist only while they are busy.** The charger sends only while it charges
   (or has tripped), the bilge switches only while the bilge has water or a fault, the
   autopilot only on a change, `timeRemaining` only while a bank discharges. A real charger or
   switch bank reports its status all the time, so absence would mean gone.
6. **Alarms come from the boat's panel, not the device.** Every notification is from
   `simulator`; nothing models a device raising its own alert (the NMEA 2000 alert PGNs,
   126983 onwards) under its own source.
7. **AIS targets carry the simulator's source**, not the AIS receiver's, so the targets cannot
   be tied to the transponder on the diagram.
8. **Faults that drop a whole device off the bus are only the sounder's.** The stale sensor
   and the frozen wind instrument keep their device talking, and the GNSS keeps its status
   paths; a device losing power, its drop cable or its address (every path from one source
   stopping at once) can be simulated only for the sounder.
