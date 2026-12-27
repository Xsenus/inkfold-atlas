"""Shared local Inkfold browser-matrix evidence contract (no browser dependency)."""
MOUNT = "/exhibit/inkfold/"
BROWSER_CHANNEL = "msedge"
ASSERTION = "isolated real browser, local synthetic actions only"
WIDTHS = ((320, 700), (390, 844), (768, 1024), (1024, 768), (1440, 900))
JOURNEYS = (
    "keyboard shortcuts",
    "paired print comparison",
    "final-page series navigation",
    "valid/invalid series input",
    "high-contrast selection / text zoom",
    "sound and pattern persistence",
    "keyboard recipe / accepted print",
    "hint, turn and undo",
    "stale-tab write isolation",
    "cancel unfinished switch",
)
RUN_COUNT = len(WIDTHS) * len(JOURNEYS)


def scenario_fields(number: int) -> dict:
    if type(number) is not int or not 1 <= number <= RUN_COUNT:
        raise ValueError("browser scenario number out of range")
    row, col = divmod(number - 1, len(JOURNEYS))
    return {
        "pass": number,
        "journey": JOURNEYS[col],
        "viewport": list(WIDTHS[row]),
        "route": MOUNT if (row + col) % 2 else "/",
    }
