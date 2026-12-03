"""Pitch-class → color mapping.

Every octave of a note shares its color (color encodes pitch-class only).
Middle C = red. Octave is conveyed by vertical position in the renderer, not color.
"""

# Pitch-class index 0..11 starting at C.
NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Natural-note colors (the 7 white keys).
NATURAL_COLORS = {
    "C": "#E53935",  # red
    "D": "#FB8C00",  # orange
    "E": "#FDD835",  # yellow
    "F": "#43A047",  # green
    "G": "#1E88E5",  # blue
    "A": "#8E24AA",  # purple
    "B": "#9E9E9E",  # gray
}

# Accidentals (the black keys) are rendered black. For a beginner we minimize them by
# transposing to an all-white-key home (see quantize.transpose_to_white_key), so the 7
# colors dominate and black appears only for the rare genuinely-chromatic note. The
# block still shows its letter (e.g. "G#"), and the player reads neighbors for context.
ACCIDENTAL_COLOR = "#111111"

# Pitch-class (0..11) → letter name of the natural it derives its color from.
_PITCH_CLASS_TO_NATURALS = {
    0: ("C",),
    1: ("C", "D"),
    2: ("D",),
    3: ("D", "E"),
    4: ("E",),
    5: ("F",),
    6: ("F", "G"),
    7: ("G",),
    8: ("G", "A"),
    9: ("A",),
    10: ("A", "B"),
    11: ("B",),
}


def color_for_pitch_class(pitch_class: int) -> str:
    """Return the hex color for a pitch-class (0..11).

    Naturals get their color; accidentals (black keys) render black.
    """
    naturals = _PITCH_CLASS_TO_NATURALS[pitch_class % 12]
    if len(naturals) == 1:
        return NATURAL_COLORS[naturals[0]]
    return ACCIDENTAL_COLOR


def note_name(midi: int) -> str:
    """Letter name (with sharp) for a MIDI note number, e.g. 60 -> 'C'."""
    return NOTE_NAMES[midi % 12]


def octave(midi: int) -> int:
    """Scientific-pitch octave for a MIDI note number (middle C = C4 = 60)."""
    return midi // 12 - 1
