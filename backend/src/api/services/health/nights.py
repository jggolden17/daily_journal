"""The user's own rules for reading a night: one sleep with awake periods in it, and what counts as a nap."""

import datetime as dt
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final
from zoneinfo import ZoneInfo

HOME_ZONE: Final = ZoneInfo("Europe/London")

# Asleep again within this long of the last stretch ending, and before noon on the wake-up day: the same sleep.
MAX_AWAKE_IN_SLEEP: Final = dt.timedelta(hours=4)
_NOON: Final = dt.time(hour=12)
# A shorter spell awake is not worth recording.
MIN_AWAKE: Final = dt.timedelta(minutes=30)
# A shorter stretch of sleep does not count at all (often a mistake while lying awake).
MIN_SLEEP: Final = dt.timedelta(minutes=15)

_AWAKE: Final = "AWAKE"


@dataclass(frozen=True, slots=True)
class Span:
    start: dt.datetime
    end: dt.datetime

    @property
    def length(self) -> dt.timedelta:
        return self.end - self.start


@dataclass(frozen=True, slots=True)
class SleepStage:
    kind: str
    start: dt.datetime
    end: dt.datetime

    @property
    def asleep(self) -> bool:
        return self.kind != _AWAKE


@dataclass(frozen=True, slots=True)
class Sleep:
    """One sleep: asleep from `start` to `end`, except in the awake periods."""

    start: dt.datetime
    end: dt.datetime
    awake: tuple[Span, ...]

    @property
    def asleep_for(self) -> dt.timedelta:
        return self.end - self.start - sum((span.length for span in self.awake), start=dt.timedelta())


def _stretches(asleep: Sequence[Span]) -> list[Span]:
    joined: list[Span] = []
    for span in sorted(asleep, key=lambda s: s.start):
        if joined and span.start - joined[-1].end <= MIN_AWAKE:
            joined[-1] = Span(start=joined[-1].start, end=max(joined[-1].end, span.end))
        else:
            joined.append(span)
    return [span for span in joined if span.length >= MIN_SLEEP]


def split_sleeps(asleep: Sequence[Span], wake_date: dt.date, zone: ZoneInfo) -> list[Sleep]:
    """Group spans of being asleep into separate sleeps, in time order.

    `zone` is where the user was: noon on `wake_date` is read on its clock.
    """
    noon = dt.datetime.combine(date=wake_date, time=_NOON, tzinfo=zone)
    sleeps: list[Sleep] = []
    for stretch in _stretches(asleep=asleep):
        last = sleeps[-1] if sleeps else None
        if last is not None and stretch.start - last.end <= MAX_AWAKE_IN_SLEEP and stretch.start < noon:
            sleeps[-1] = Sleep(
                start=last.start, end=stretch.end, awake=(*last.awake, Span(start=last.end, end=stretch.start))
            )
        else:
            sleeps.append(Sleep(start=stretch.start, end=stretch.end, awake=()))
    return sleeps


def minutes_asleep(stages: Sequence[SleepStage], sleep: Sleep, kinds: Sequence[str] | None = None) -> int:
    """Return the minutes asleep within one sleep, awake periods left out; `kinds` limits it to those stages."""
    total = sum(
        (
            stage.end - stage.start
            for stage in stages
            if stage.asleep
            and (kinds is None or stage.kind in kinds)
            and sleep.start <= stage.start < sleep.end
            and not any(span.start <= stage.start < span.end for span in sleep.awake)
        ),
        start=dt.timedelta(),
    )
    return round(total.total_seconds() / 60)
