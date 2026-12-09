# d3-transition

<a href="https://d3js.org"><img src="https://github.com/d3/d3/raw/main/docs/public/logo.svg" width="256" height="256"></a>

A transition is a [selection](https://github.com/d3/d3-selection)-like interface for animating changes to the DOM. Instead of applying changes instantaneously, transitions smoothly interpolate the DOM from its current state to the desired target state over a given duration.

## Pausing

The transition clock can be paused and resumed globally, freezing every active and scheduled transition in place: `pauseTransitions()` stops the clock (positions hold, no events are dispatched, and pending delays stop counting down), and `resumeTransitions()` shifts every live schedule forward by the paused duration so that transitions continue exactly where they left off, with no jump in position and exactly one end event per transition. `transitionsPaused()` reports the current state. Interrupting a paused transition still dispatches interrupt or cancel as usual.

## Resources

- [Documentation](https://d3js.org/d3-transition)
- [Examples](https://observablehq.com/@d3/-/collection/d3-transition)
- [Releases](https://github.com/d3/d3-transition/releases)
- [Getting help](https://d3js.org/community)
